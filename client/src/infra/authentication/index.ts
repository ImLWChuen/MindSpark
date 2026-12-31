/**
 * client/src/infra/authentication
 * Responsibility: Resilient client-side JWT token storage and fault-tolerant authenticated
 * fetch wrappers (bounded timeouts, jittered GET retries, single-flight token refresh,
 * 429 Retry-After parsing, and PDF Content-Type verification).
 */
import type { User } from '@shared/models/user.model.js';
import type { ApiErrorBody } from '@shared/types/api.types.js';
import { clientConfig } from '../configuration/index.js';
import { ApiClientError } from '../error_handling/index.js';
import { learnerTokenStorage } from './learnerAuth.js';
import { dedupeRead } from './requestDeduplication.js';
import { bumpSessionGeneration, getSessionGeneration } from './sessionGeneration.js';

export * from './learnerAuth.js';

const ACCESS_TOKEN_KEY = 'ppdk_access_token';
const REFRESH_TOKEN_KEY = 'ppdk_refresh_token';
const USER_KEY = 'ppdk_user';

const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Safari private mode / restricted storage: fall back to in-memory map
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
    // QuotaExceededError or private mode: keep session working in memory
  }
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  try {
    if (typeof globalThis.localStorage?.removeItem === 'function') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors on clear
  }
  memoryFallback.delete(key);
}

const MAX_SCOPED_READ_CACHE_ENTRIES = 60;
const scopedReadCache = new Map<string, { gen: number; expiresAt: number; value: unknown }>();
let scopedReadCacheEpoch = 0;

export function clearScopedReadCache(): void {
  scopedReadCacheEpoch += 1;
  scopedReadCache.clear();
}

function getCachedRead<T>(key: string, expectedGen: number): T | undefined {
  const entry = scopedReadCache.get(key);
  if (!entry) return undefined;
  if (entry.gen !== expectedGen || entry.expiresAt <= Date.now()) {
    scopedReadCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setCachedRead<T>(
  key: string,
  gen: number,
  expectedEpoch: number,
  ttlMs: number,
  value: T,
): void {
  if (ttlMs <= 0 || gen !== getSessionGeneration() || expectedEpoch !== scopedReadCacheEpoch) {
    return;
  }
  if (scopedReadCache.size >= MAX_SCOPED_READ_CACHE_ENTRIES) {
    const oldestKey = scopedReadCache.keys().next().value;
    if (oldestKey !== undefined) {
      scopedReadCache.delete(oldestKey);
    }
  }
  scopedReadCache.set(key, {
    gen,
    expiresAt: Date.now() + ttlMs,
    value,
  });
}

export const tokenStorage = {
  getAccessToken(): string | null {
    return readStorage(ACCESS_TOKEN_KEY);
  },
  getRefreshToken(): string | null {
    return readStorage(REFRESH_TOKEN_KEY);
  },
  getUser(): User | null {
    const raw = readStorage(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  },
  setSession(token: string, refreshToken: string, user: User): void {
    // Mutual exclusion: never allow an educator session and a learner session to coexist
    learnerTokenStorage.clear();
    bumpSessionGeneration();
    clearScopedReadCache();
    writeStorage(ACCESS_TOKEN_KEY, token);
    writeStorage(REFRESH_TOKEN_KEY, refreshToken);
    writeStorage(USER_KEY, JSON.stringify(user));
  },
  clear(): void {
    bumpSessionGeneration();
    clearScopedReadCache();
    removeStorage(ACCESS_TOKEN_KEY);
    removeStorage(REFRESH_TOKEN_KEY);
    removeStorage(USER_KEY);
  },
};

export const AUTH_EXPIRED_EVENT = 'ppdk:auth-expired';
const RETRYABLE_GET_STATUSES = new Set([429, 502, 503, 504]);

function isIdempotentRead(method?: string): boolean {
  const normalized = (method ?? 'GET').toUpperCase();
  return normalized === 'GET' || normalized === 'HEAD';
}

function parseRetryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(1, Math.ceil((parsedDate - Date.now()) / 1000));
  }
  return undefined;
}

function waitMs(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      globalThis.clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiClientError(408, {
        code: 'REQUEST_TIMEOUT',
        message: 'The server took too long to respond. Please try again.',
        retryable: true,
      });
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchResilient(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const canRetry = isIdempotentRead(init.method);
  const maxAttempts = canRetry ? 1 + clientConfig.getRetryAttempts : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, init, timeoutMs);
      if (canRetry && RETRYABLE_GET_STATUSES.has(response.status) && attempt < maxAttempts) {
        if (response.status === 429) {
          const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('Retry-After'));
          if (retryAfterSeconds !== undefined) {
            const retryAfterMs = retryAfterSeconds * 1000;
            // Honor bounded Retry-After headers; fail fast on long rate-limit windows so UI can show wait time.
            if (retryAfterMs > clientConfig.getRetryMaxDelayMs) {
              return response;
            }
            await waitMs(Math.max(50, retryAfterMs), init.signal);
            continue;
          }
        }
        const delay = Math.min(
          clientConfig.getRetryMaxDelayMs,
          clientConfig.getRetryBaseDelayMs * 2 ** (attempt - 1),
        );
        const jitter = Math.max(50, Math.floor(Math.random() * delay));
        await waitMs(jitter, init.signal);
        continue;
      }
      return response;
    } catch (err) {
      // Do not retry explicit caller aborts
      if (init.signal?.aborted) {
        throw err;
      }
      const isTimeout = err instanceof ApiClientError && err.status === 408;
      const isNetworkFailure = !(err instanceof ApiClientError);
      if (canRetry && (isTimeout || isNetworkFailure) && attempt < maxAttempts) {
        const delay = Math.min(
          clientConfig.getRetryMaxDelayMs,
          clientConfig.getRetryBaseDelayMs * 2 ** (attempt - 1),
        );
        const jitter = Math.max(50, Math.floor(Math.random() * delay));
        await waitMs(jitter, init.signal);
        continue;
      }
      if (isNetworkFailure) {
        throw new ApiClientError(0, {
          code: 'NETWORK_ERROR',
          message:
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'You appear to be offline. Please check your connection and try again.'
              : 'Unable to reach MindSpark right now. Please check your connection and try again.',
          retryable: true,
        });
      }
      throw err;
    }
  }

  throw new ApiClientError(0, {
    code: 'NETWORK_ERROR',
    message: 'Unable to reach MindSpark right now.',
    retryable: true,
  });
}

let refreshPromise: { gen: number; promise: Promise<string | null> } | null = null;

async function tryRefreshAccessToken(expectedGen: number): Promise<string | null> {
  if (getSessionGeneration() !== expectedGen) return null;
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  if (!refreshPromise || refreshPromise.gen !== expectedGen) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${clientConfig.apiBaseUrl}/auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          },
          clientConfig.requestTimeoutMs,
        );
        if (getSessionGeneration() !== expectedGen) {
          return null;
        }
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            tokenStorage.clear();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
            }
          }
          return null;
        }
        const data = (await res.json()) as { token: string; user: User };
        if (getSessionGeneration() !== expectedGen) {
          return null;
        }
        // Update tokens in place without bumping generation so concurrent requests from the same session remain valid
        writeStorage(ACCESS_TOKEN_KEY, data.token);
        writeStorage(REFRESH_TOKEN_KEY, refreshToken);
        writeStorage(USER_KEY, JSON.stringify(data.user));
        return data.token;
      } catch {
        return null;
      } finally {
        if (refreshPromise?.gen === expectedGen) {
          refreshPromise = null;
        }
      }
    })();
    refreshPromise = { gen: expectedGen, promise };
  }

  return refreshPromise.promise;
}

async function buildApiErrorFromResponse(response: Response): Promise<ApiClientError> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    // ignore non-JSON error bodies
  }
  const requestId = response.headers.get('X-Request-Id') ?? undefined;
  const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('Retry-After'));

  if (response.status === 429 && !body.message) {
    body.message = retryAfterSeconds
      ? `Too many requests. Please wait ${retryAfterSeconds} seconds and try again.`
      : 'Too many requests. Please wait a moment and try again.';
  }

  return new ApiClientError(response.status, body, { requestId, retryAfterSeconds });
}

async function apiFetchOnce<T>(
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
    const token = tokenOverride ?? tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let response = await fetchResilient(
    `${clientConfig.apiBaseUrl}${path}`,
    {
      ...fetchInit,
      headers: buildHeaders(),
    },
    timeoutMs,
  );

  if (
    response.status === 401 &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh') &&
    getSessionGeneration() === requestGen &&
    tokenStorage.getRefreshToken()
  ) {
    const newToken = await tryRefreshAccessToken(requestGen);
    if (fetchInit.signal?.aborted)
      throw fetchInit.signal.reason ?? new DOMException('Request aborted', 'AbortError');
    if (newToken && getSessionGeneration() === requestGen) {
      response = await fetchResilient(
        `${clientConfig.apiBaseUrl}${path}`,
        {
          ...fetchInit,
          headers: buildHeaders(newToken),
        },
        timeoutMs,
      );
    }
  }

  if (!response.ok) {
    throw await buildApiErrorFromResponse(response);
  }

  return (await response.json()) as T;
}

export function apiFetch<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number; cacheTtlMs?: number } = {},
): Promise<T> {
  const { cacheTtlMs = 0, ...requestInit } = init;
  const method = (requestInit.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    // Invalidate short-lived client read caches whenever a mutation is dispatched
    clearScopedReadCache();
    return apiFetchOnce<T>(path, requestInit).finally(() => {
      clearScopedReadCache();
    });
  }
  const gen = getSessionGeneration();
  const user = tokenStorage.getUser();
  const scope = user ? `${user.id}:${user.role}` : 'anonymous';
  const key = `${gen}:${scope}:${method}:${clientConfig.apiBaseUrl}${path}`;
  if (cacheTtlMs > 0) {
    const cached = getCachedRead<T>(key, gen);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }
  }
  const cacheEpoch = scopedReadCacheEpoch;
  return dedupeRead(key, requestInit.signal, async (signal) => {
    const data = await apiFetchOnce<T>(path, { ...requestInit, signal });
    if (cacheTtlMs > 0) {
      setCachedRead(key, gen, cacheEpoch, cacheTtlMs, data);
    }
    return data;
  });
}

/**
 * Fetches a binary response (e.g. application/pdf) with bounded timeout, silent token refresh,
 * and Content-Type validation so an HTML proxy/error page is never saved as a corrupt file.
 */
export async function apiFetchBlob(
  path: string,
  init: RequestInit & { timeoutMs?: number; expectedContentType?: string } = {},
): Promise<{ blob: Blob; contentDisposition: string | null }> {
  const requestGen = getSessionGeneration();
  const { timeoutMs = clientConfig.pdfRequestTimeoutMs, expectedContentType, ...fetchInit } = init;
  const buildHeaders = (tokenOverride?: string | null): Headers => {
    const headers = new Headers(fetchInit.headers);
    const token = tokenOverride ?? tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  let response = await fetchResilient(
    `${clientConfig.apiBaseUrl}${path}`,
    {
      ...fetchInit,
      headers: buildHeaders(),
    },
    timeoutMs,
  );

  if (
    response.status === 401 &&
    getSessionGeneration() === requestGen &&
    tokenStorage.getRefreshToken()
  ) {
    const newToken = await tryRefreshAccessToken(requestGen);
    if (newToken && getSessionGeneration() === requestGen) {
      response = await fetchResilient(
        `${clientConfig.apiBaseUrl}${path}`,
        {
          ...fetchInit,
          headers: buildHeaders(newToken),
        },
        timeoutMs,
      );
    }
  }

  if (!response.ok) {
    throw await buildApiErrorFromResponse(response);
  }

  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();
  if (expectedContentType && !contentType.includes(expectedContentType.toLowerCase())) {
    throw new ApiClientError(
      response.status,
      {
        code: 'INVALID_BINARY_RESPONSE',
        message: 'The server returned an unexpected response instead of the requested document.',
        retryable: true,
      },
      { requestId: response.headers.get('X-Request-Id') ?? undefined },
    );
  }

  const blob = await response.blob();
  if (expectedContentType && blob.size === 0) {
    throw new ApiClientError(
      response.status,
      {
        code: 'EMPTY_BINARY_RESPONSE',
        message: 'The generated document was empty. Please try exporting again.',
        retryable: true,
      },
      { requestId: response.headers.get('X-Request-Id') ?? undefined },
    );
  }

  return {
    blob,
    contentDisposition: response.headers.get('Content-Disposition'),
  };
}
