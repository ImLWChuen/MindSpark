/**
 * client/src/infra/configuration
 * Responsibility: Client runtime configuration (API base URL, feature flags).
 */
export const clientConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '/api',
};

export * from './accessibility.js';
