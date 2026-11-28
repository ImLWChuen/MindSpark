/**
 * client/src/infra/authentication
 * Responsibility: Client-side JWT token storage and authenticated fetch wrapper.
 */
import type { User } from '@shared/models/user.model.js';
import type { ApiErrorBody } from '@shared/types/api.types.js';
import { clientConfig } from '../configuration/index.js';
import { ApiClientError } from '../error_handling/index.js';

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

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = tokenStorage.getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${clientConfig.apiBaseUrl}${path}`, {
    ...init,
    headers,
  });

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
