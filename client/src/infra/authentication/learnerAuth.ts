/**
 * client/src/infra/authentication/learnerAuth.ts
 * Responsibility: Isolated client-side LEARNER JWT storage and authenticated fetch wrapper.
 * Intentionally separated from educator/admin `tokenStorage` and `apiFetch` so the two
 * token types never mix on a shared device.
 */
import type { Student } from '@shared/models/student.model.js';
import type { ApiErrorBody } from '@shared/types/api.types.js';
import { clientConfig } from '../configuration/index.js';
import { ApiClientError } from '../error_handling/index.js';
import { dedupeRead } from './requestDeduplication.js';
import { bumpSessionGeneration, getSessionGeneration } from './sessionGeneration.js';

const LEARNER_ACCESS_TOKEN_KEY = 'ppdk_learner_access_token';
const LEARNER_REFRESH_TOKEN_KEY = 'ppdk_learner_refresh_token';
const LEARNER_PROFILE_KEY = 'ppdk_learner_profile';

export const LEARNER_AUTH_EXPIRED_EVENT = 'ppdk:learner-auth-expired';

const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Restricted storage / private mode fallback
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Restricted storage fallback
  }
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  try {
    if (typeof globalThis.localStorage?.removeItem === 'function') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage clear errors
  }
  memoryFallback.delete(key);
}

export const learnerTokenStorage = {
  getAccessToken(): string | null {
    return readStorage(LEARNER_ACCESS_TOKEN_KEY);
  },
  getRefreshToken(): string | null {
    return readStorage(LEARNER_REFRESH_TOKEN_KEY);
  },
  getLearner(): Student | null {
    const raw = readStorage(LEARNER_PROFILE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Student;
    } catch {
      return null;
    }
  },
  setSession(token: string, refreshToken: string, student: Student): void {
    bumpSessionGeneration();
    writeStorage(LEARNER_ACCESS_TOKEN_KEY, token);
    writeStorage(LEARNER_REFRESH_TOKEN_KEY, refreshToken);
    writeStorage(LEARNER_PROFILE_KEY, JSON.stringify(student));
  },
  updateLearner(student: Student): void {
    writeStorage(LEARNER_PROFILE_KEY, JSON.stringify(student));
  },
  clear(): void {
    bumpSessionGeneration();
    removeStorage(LEARNER_ACCESS_TOKEN_KEY);
    removeStorage(LEARNER_REFRESH_TOKEN_KEY);
    removeStorage(LEARNER_PROFILE_KEY);
  },
};

export function isLearnerSessionActive(): boolean {
  return Boolean(learnerTokenStorage.getAccessToken() && learnerTokenStorage.getLearner());
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const externalSignal = init.signal;
  if (externalSignal?.aborted) {
    throw externalSignal.reason ?? new DOMException('Request aborted', 'AbortError');
  }
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new ApiClientError(408, {
        code: 'REQUEST_TIMEOUT',
        message: 'Taking a bit too long. Please try again.',
        retryable: true,
      });
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

type LearnerRefreshResult =
  | { kind: 'ok'; token: string }
  | { kind: 'stale' }
  | { kind: 'auth_rejected' }
  | { kind: 'transient_error'; error: ApiClientError };

let learnerRefreshPromise: { gen: number; promise: Promise<LearnerRefreshResult> } | null = null;

async function tryRefreshLearnerToken(expectedGen: number): Promise<LearnerRefreshResult> {
  if (getSessionGeneration() !== expectedGen) return { kind: 'stale' };
  const refreshToken = learnerTokenStorage.getRefreshToken();
  if (!refreshToken) return { kind: 'auth_rejected' };

  if (!learnerRefreshPromise || learnerRefreshPromise.gen !== expectedGen) {
    const promise: Promise<LearnerRefreshResult> = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${clientConfig.apiBaseUrl}/learner-auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          },
          clientConfig.requestTimeoutMs,
        );
        if (getSessionGeneration() !== expectedGen) {
          return { kind: 'stale' as const };
        }
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            learnerTokenStorage.clear();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent(LEARNER_AUTH_EXPIRED_EVENT));
            }
            return { kind: 'auth_rejected' as const };
          }
          // Preserve session on temporary failures (429 / 5xx) and propagate retryable error
          const err = await buildApiError(res);
          return { kind: 'transient_error' as const, error: err };
        }
        const data = (await res.json()) as { token: string; student: Student };
        if (getSessionGeneration() !== expectedGen) {
          return { kind: 'stale' as const };
        }
        // Update tokens in place without bumping generation so concurrent requests from the same session stay valid
        writeStorage(LEARNER_ACCESS_TOKEN_KEY, data.token);
        writeStorage(LEARNER_REFRESH_TOKEN_KEY, refreshToken);
        writeStorage(LEARNER_PROFILE_KEY, JSON.stringify(data.student));
        return { kind: 'ok' as const, token: data.token };
      } catch (err) {
        if (getSessionGeneration() !== expectedGen) {
          return { kind: 'stale' as const };
        }
        const apiErr =
          err instanceof ApiClientError
            ? err
            : new ApiClientError(0, {
                code: 'NETWORK_ERROR',
                message: 'Unable to reach MindSpark right now. Please check your connection.',
                retryable: true,
              });
        return { kind: 'transient_error' as const, error: apiErr };
      } finally {
        if (learnerRefreshPromise?.gen === expectedGen) {
          learnerRefreshPromise = null;
        }
      }
    })();
    learnerRefreshPromise = { gen: expectedGen, promise };
  }

  return learnerRefreshPromise.promise;
}

async function buildApiError(response: Response): Promise<ApiClientError> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    // Non-JSON error body
  }
  if (response.status === 429 || response.status >= 500) {
    body.retryable = body.retryable ?? true;
  }
  return new ApiClientError(response.status, body, {
    requestId: response.headers.get('X-Request-Id') ?? undefined,
  });
}

async function learnerApiFetchOnce<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const requestGen = getSessionGeneration();
  const { timeoutMs = clientConfig.requestTimeoutMs, ...fetchInit } = init;
  const buildHeaders = (tokenOverride?: string | null): Headers => {
    const headers = new Headers(fetchInit.headers);
    if (!headers.has('Content-Type') && fetchInit.body) {
      headers.set('Content-Type', 'application/json');
    }
    const token = tokenOverride ?? learnerTokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${clientConfig.apiBaseUrl}${path}`,
      { ...fetchInit, headers: buildHeaders() },
      timeoutMs,
    );
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    throw new ApiClientError(0, {
      code: 'NETWORK_ERROR',
      message: 'Unable to reach MindSpark right now. Please check your connection.',
      retryable: true,
    });
  }

  if (
    response.status === 401 &&
    !path.startsWith('/learner-auth/login') &&
    !path.startsWith('/learner-auth/refresh') &&
    getSessionGeneration() === requestGen &&
    learnerTokenStorage.getRefreshToken()
  ) {
    const refreshResult = await tryRefreshLearnerToken(requestGen);
    if (refreshResult.kind === 'transient_error') {
      throw refreshResult.error;
    }
    if (refreshResult.kind === 'ok' && getSessionGeneration() === requestGen) {
      response = await fetchWithTimeout(
        `${clientConfig.apiBaseUrl}${path}`,
        { ...fetchInit, headers: buildHeaders(refreshResult.token) },
        timeoutMs,
      );
    }
  }

  if (!response.ok) {
    throw await buildApiError(response);
  }

  return (await response.json()) as T;
}

export function learnerApiFetch<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return learnerApiFetchOnce<T>(path, init);
  const learner = learnerTokenStorage.getLearner();
  const scope = learner ? `${learner.id}:LEARNER` : 'learner:anonymous';
  const key = `${scope}:${method}:${clientConfig.apiBaseUrl}${path}`;
  return dedupeRead(key, init.signal, (signal) =>
    learnerApiFetchOnce<T>(path, { ...init, signal }),
  );
}
