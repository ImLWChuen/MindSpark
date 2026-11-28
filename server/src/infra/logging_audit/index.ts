/**
 * server/src/infra/logging_audit
 * Responsibility: Structured request logging and database audit trail recording.
 */
import type { NextFunction, Request, Response } from 'express';

export interface AuditEntryInput {
  userId?: string;
  action: string;
  resource: string;
  details?: string;
}

type AuditWriter = (entry: AuditEntryInput) => Promise<void>;

let auditWriter: AuditWriter | null = null;

export function registerAuditWriter(writer: AuditWriter): void {
  auditWriter = writer;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        JSON.stringify({ level: 'info', message, ...meta, ts: new Date().toISOString() }),
      );
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(
        JSON.stringify({ level: 'warn', message, ...meta, ts: new Date().toISOString() }),
      );
    }
  },
  error(message: string, meta?: Record<string, unknown>): void {
    console.error(
      JSON.stringify({ level: 'error', message, ...meta, ts: new Date().toISOString() }),
    );
  },
};

export async function recordAudit(entry: AuditEntryInput): Promise<void> {
  logger.info('audit_event', { ...entry });
  if (auditWriter) {
    await auditWriter(entry);
  }
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('http_request', {
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}
