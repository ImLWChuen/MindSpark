/**
 * client/src/infra/configuration
 * Responsibility: Centralized client runtime configuration (API base URL, network timeouts,
 * retry/backoff bounds, and UI debounce/toast timings).
 * Defaults to same-origin `/api` for Vercel production deployments and Vite dev proxy.
 */
export const clientConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  requestTimeoutMs: 15_000,
  pdfRequestTimeoutMs: 45_000,
  getRetryAttempts: 2,
  getRetryBaseDelayMs: 350,
  getRetryMaxDelayMs: 2_000,
  searchDebounceMs: 220,
  defaultToastMs: 4_000,
} as const;
