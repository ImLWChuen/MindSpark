/**
 * client/src/infra/configuration
 * Responsibility: Client runtime configuration (API base URL, feature flags).
 * Defaults to same-origin `/api` for Vercel production deployments and Vite dev proxy.
 */
export const clientConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
};
