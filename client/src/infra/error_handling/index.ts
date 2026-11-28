/**
 * client/src/infra/error_handling
 * Responsibility: Client-side API error normalization and React error boundaries.
 */
import type { ApiErrorBody } from '@shared/types/api.types.js';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, body: Partial<ApiErrorBody>) {
    super(body.message ?? `Request failed with status ${status}`);
    this.status = status;
    this.code = body.code ?? 'API_ERROR';
    this.details = body.details;
  }
}

export { GlobalErrorBoundary } from './GlobalErrorBoundary.js';
