/**
 * client/src/infra/error_handling
 * Responsibility: Client-side API error normalization, chunk-load error detection,
 * stale-deployment cache recovery, and tiered React error boundaries.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { ApiErrorBody } from '@shared/types/api.types.js';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly requestId?: string;
  public readonly retryable: boolean;
  public readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    body: Partial<ApiErrorBody>,
    meta?: { requestId?: string; retryAfterSeconds?: number },
  ) {
    super(body.message ?? `Request failed with status ${status}`);
    this.status = status;
    this.code = body.code ?? 'API_ERROR';
    this.details = body.details;
    this.requestId = body.requestId ?? meta?.requestId;
    this.retryAfterSeconds = meta?.retryAfterSeconds;
    this.retryable =
      body.retryable ??
      (status === 0 ||
        status === 408 ||
        status === 429 ||
        status === 502 ||
        status === 503 ||
        status === 504);
  }
}

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const message = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return (
    /ChunkLoadError/i.test(message) ||
    /Loading chunk [\d\w-]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message)
  );
}

const CHUNK_RELOAD_KEY = 'ms_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

/**
 * Clears stale PWA/browser caches and reloads the page to fetch the latest deployment manifest.
 * Guards automatic retries with a short cooldown so genuine offline states never loop.
 */
export async function forceRefreshForNewBuild(forceManual = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  if (!forceManual) {
    try {
      const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0');
      if (Number.isFinite(last) && Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) {
        return false;
      }
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    } catch {
      // Ignore storage access failures in private contexts.
    }
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
    }
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // Non-blocking cache cleanup.
  }

  window.location.reload();
  return true;
}

/**
 * Wraps React.lazy() so dynamic chunk 404s after a new Vercel deployment automatically refresh
 * the active tab once instead of showing an "Update available" crash card.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRecovery<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isChunkLoadError(err) && typeof window !== 'undefined' && !isOffline) {
        const triggered = await forceRefreshForNewBuild(false);
        if (triggered) {
          return new Promise<{ default: T }>(() => {
            // Keep Suspense fallback visible while the browser reloads to the new build.
          });
        }
      }
      throw err;
    }
  });
}

export { GlobalErrorBoundary } from './GlobalErrorBoundary.js';
export { SectionErrorBoundary } from './SectionErrorBoundary.js';
