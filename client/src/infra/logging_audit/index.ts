/**
 * client/src/infra/logging_audit
 * Responsibility: Client-side structured diagnostics and non-intrusive error logging.
 */
export const clientLogger = {
  info(message: string, meta?: Record<string, unknown>): void {
    if (import.meta.env.MODE !== 'test') {
      console.info('[PPDK]', message, meta ?? '');
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    console.warn('[PPDK]', message, meta ?? '');
  },
  error(message: string, meta?: Record<string, unknown>): void {
    console.error('[PPDK]', message, meta ?? '');
  },
};
