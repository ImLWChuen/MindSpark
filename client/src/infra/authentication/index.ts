/**
 * client/src/infra/authentication
 * Responsibility: Client-side JWT token storage and authenticated fetch wrapper.
 */
import type { User } from '@shared/models/user.model.js';
import type { ApiErrorBody } from '@shared/types/api.types.js';
import { clientConfig } from '../configuration/index.js';
import { ApiClientError } from '../error_handling/index.js';
import { clientMonitor, SERVER_REQUEST_SLA_MS } from '../monitoring/index.js';

const ACCESS_TOKEN_KEY = 'ppdk_access_token';
const REFRESH_TOKEN_KEY = 'ppdk_refresh_token';
const USER_KEY = 'ppdk_user';

const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  if (typeof globalThis.localStorage?.getItem === 'function') {
    return globalThis.localStorage.getItem(key);
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  if (typeof globalThis.localStorage?.setItem === 'function') {
    globalThis.localStorage.setItem(key, value);
    return;
  }
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  if (typeof globalThis.localStorage?.removeItem === 'function') {
    globalThis.localStorage.removeItem(key);
    return;
  }
  memoryFallback.delete(key);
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
    writeStorage(ACCESS_TOKEN_KEY, token);
    writeStorage(REFRESH_TOKEN_KEY, refreshToken);
    writeStorage(USER_KEY, JSON.stringify(user));
  },
  clear(): void {
    removeStorage(ACCESS_TOKEN_KEY);
    removeStorage(REFRESH_TOKEN_KEY);
    removeStorage(USER_KEY);
  },
};

export const AUTH_EXPIRED_EVENT = 'ppdk:auth-expired';

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${clientConfig.apiBaseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          tokenStorage.clear();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
          }
          return null;
        }
        const data = (await res.json()) as { token: string; user: User };
        tokenStorage.setSession(data.token, refreshToken, data.user);
        return data.token;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  if (init.signal || typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const start =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const buildHeaders = (tokenOverride?: string | null): Headers => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    const token = tokenOverride ?? tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  };

  const url = `${clientConfig.apiBaseUrl}${path}`;
  let response: Response;
  try {
    response = await fetchWithTimeout(url, {
      ...init,
      headers: buildHeaders(),
    });
    if (method === 'GET' && RETRYABLE_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, 120));
      response = await fetchWithTimeout(url, {
        ...init,
        headers: buildHeaders(),
      });
    }
  } catch (err) {
    if (method === 'GET') {
      await new Promise((resolve) => setTimeout(resolve, 120));
      response = await fetchWithTimeout(url, {
        ...init,
        headers: buildHeaders(),
      });
    } else {
      throw err;
    }
  }

  if (
    response.status === 401 &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh') &&
    tokenStorage.getRefreshToken()
  ) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      response = await fetchWithTimeout(url, {
        ...init,
        headers: buildHeaders(newToken),
      });
    }
  }

  const end =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  clientMonitor.recordLatency(
    `api:${method}:${path.split('?')[0]}`,
    end - start,
    SERVER_REQUEST_SLA_MS,
  );

  if (!response.ok) {
    let body: Partial<ApiErrorBody> = {};
    try {
      body = (await response.json()) as Partial<ApiErrorBody>;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiClientError(response.status, body);
  }

  return (await response.json()) as T;
}
