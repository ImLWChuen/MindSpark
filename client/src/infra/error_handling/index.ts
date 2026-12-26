/**
 * client/src/infra/error_handling
 * Responsibility: Client-side API error normalization, chunk-load error detection,
 * and tiered React error boundaries.
 */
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

export { GlobalErrorBoundary } from './GlobalErrorBoundary.js';
export { SectionErrorBoundary } from './SectionErrorBoundary.js';
