/**
 * server/src/infra/logging_audit
 * Responsibility: Request correlation (X-Request-Id), redacted structured JSON logging,
 * and fault-tolerant database audit trail recording.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}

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

const SENSITIVE_KEY_PATTERN =
  /(pass(word|phrase)?|secret|token|authorization|cookie|privatekey|apikey|hash|credential)/i;

const MAX_LOG_STRING_LEN = 500;

export function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > MAX_LOG_STRING_LEN
      ? `${value.slice(0, MAX_LOG_STRING_LEN)}…[truncated]`
      : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeLogValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function sanitizeLogMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  return sanitizeLogValue(meta, 0) as Record<string, unknown>;
}

/**
 * Strips query parameters from URLs before logging so reset tokens, OAuth codes, or
 * search terms never appear in plain server logs.
 */
export function sanitizeRequestPath(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,64}$/;

export function requestCorrelationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('x-request-id')?.trim();
  const requestId =
    incoming && SAFE_REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        JSON.stringify({
          level: 'info',
          message,
          ...sanitizeLogMeta(meta),
          ts: new Date().toISOString(),
        }),
      );
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message,
          ...sanitizeLogMeta(meta),
          ts: new Date().toISOString(),
        }),
      );
    }
  },
  error(message: string, meta?: Record<string, unknown>): void {
    console.error(
      JSON.stringify({
        level: 'error',
        message,
        ...sanitizeLogMeta(meta),
        ts: new Date().toISOString(),
      }),
    );
  },
};

export async function recordAudit(entry: AuditEntryInput): Promise<void> {
  logger.info('audit_event', {
    userId: entry.userId,
    action: entry.action,
    resource: entry.resource,
  });
  if (auditWriter) {
    try {
      await auditWriter(entry);
    } catch (err) {
      // Fault-tolerant audit: never crash the primary user mutation if audit persistence transiently fails.
      logger.warn('audit_write_failed', {
        action: entry.action,
        resource: entry.resource,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('http_request', {
      requestId: req.requestId,
      method: req.method,
      path: sanitizeRequestPath(req.originalUrl),
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}
