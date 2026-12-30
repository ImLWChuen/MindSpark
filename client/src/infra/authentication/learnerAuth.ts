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
    writeStorage(LEARNER_ACCESS_TOKEN_KEY, token);
    writeStorage(LEARNER_REFRESH_TOKEN_KEY, refreshToken);
    writeStorage(LEARNER_PROFILE_KEY, JSON.stringify(student));
  },
  updateLearner(student: Student): void {
    writeStorage(LEARNER_PROFILE_KEY, JSON.stringify(student));
  },
  clear(): void {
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
  const controller = new AbortController();
  let timedOut = false;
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
  }
}

let learnerRefreshPromise: Promise<string | null> | null = null;

async function tryRefreshLearnerToken(): Promise<string | null> {
  const refreshToken = learnerTokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  if (!learnerRefreshPromise) {
    learnerRefreshPromise = (async () => {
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
        if (!res.ok) {
          learnerTokenStorage.clear();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(LEARNER_AUTH_EXPIRED_EVENT));
          }
          return null;
        }
        const data = (await res.json()) as { token: string; student: Student };
        learnerTokenStorage.setSession(data.token, refreshToken, data.student);
        return data.token;
      } catch {
        return null;
      } finally {
        learnerRefreshPromise = null;
      }
    })();
  }

  return learnerRefreshPromise;
}

async function buildApiError(response: Response): Promise<ApiClientError> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    // Non-JSON error body
  }
  return new ApiClientError(response.status, body, {
    requestId: response.headers.get('X-Request-Id') ?? undefined,
  });
}

export async function learnerApiFetch<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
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
    learnerTokenStorage.getRefreshToken()
  ) {
    const newToken = await tryRefreshLearnerToken();
    if (newToken) {
      response = await fetchWithTimeout(
        `${clientConfig.apiBaseUrl}${path}`,
        { ...fetchInit, headers: buildHeaders(newToken) },
        timeoutMs,
      );
    }
  }

  if (!response.ok) {
    throw await buildApiError(response);
  }

  return (await response.json()) as T;
}
