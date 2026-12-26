/**
 * server/src/infra/error_handling
 * Responsibility: Typed application errors, Prisma error normalization, safe production
 * error sanitization, and centralized Express error-handling middleware.
 */
import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@shared/types/api.types.js';
import { logger } from '@infra/logging_audit/index.js';

export interface AppErrorOptions {
  details?: unknown;
  retryable?: boolean;
  retryAfterSeconds?: number;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly retryable: boolean;
  public readonly retryAfterSeconds?: number;

  constructor(statusCode: number, code: string, message: string, detailsOrOptions?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    if (
      detailsOrOptions &&
      typeof detailsOrOptions === 'object' &&
      ('retryable' in detailsOrOptions ||
        'retryAfterSeconds' in detailsOrOptions ||
        'details' in detailsOrOptions)
    ) {
      const opts = detailsOrOptions as AppErrorOptions;
      this.details = opts.details;
      this.retryable = Boolean(opts.retryable);
      this.retryAfterSeconds = opts.retryAfterSeconds;
    } else {
      this.details = detailsOrOptions;
      this.retryable =
        statusCode === 429 || statusCode === 502 || statusCode === 503 || statusCode === 504;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, { details, retryable: false });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', code = 'CONFLICT') {
    super(409, code, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later', retryAfterSeconds?: number) {
    super(429, 'TOO_MANY_REQUESTS', message, {
      retryable: true,
      retryAfterSeconds,
    });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable. Please try again in a moment.',
    retryAfterSeconds = 5,
  ) {
    super(503, 'SERVICE_UNAVAILABLE', message, {
      retryable: true,
      retryAfterSeconds,
    });
  }
}

export class GatewayTimeoutError extends AppError {
  constructor(message = 'The request timed out while waiting for an upstream service.') {
    super(504, 'GATEWAY_TIMEOUT', message, { retryable: true });
  }
}

/**
 * Translates common Prisma errors into clean domain HTTP errors without exposing
 * SQL, schema names, or database host details to API callers.
 */
export function mapPrismaError(err: unknown): AppError | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002':
        return new ConflictError(
          'A record with the same unique identifier already exists.',
          'UNIQUE_CONSTRAINT_VIOLATION',
        );
      case 'P2025':
        return new NotFoundError('The requested record could not be found.');
      case 'P2003':
        return new ValidationError('Referenced record does not exist.');
      case 'P2024':
      case 'P2034':
        return new ServiceUnavailableError(
          'The database is currently busy. Please try again shortly.',
          5,
        );
      default:
        return null;
    }
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return new ServiceUnavailableError(
      'Unable to reach the database right now. Please try again shortly.',
      5,
    );
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return new ValidationError('Invalid data provided for database operation.');
  }

  // Fallback for duck-typed Prisma errors (e.g., mocked or serialized across module boundaries)
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (code === 'P2002') {
      return new ConflictError(
        'A record with the same unique identifier already exists.',
        'UNIQUE_CONSTRAINT_VIOLATION',
      );
    }
    if (code === 'P2025') {
      return new NotFoundError('The requested record could not be found.');
    }
    if (code === 'P2024' || code === 'P1001' || code === 'P1002' || code === 'P1008') {
      return new ServiceUnavailableError(
        'The database is temporarily unavailable. Please try again shortly.',
        5,
      );
    }
  }

  return null;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  void _next;
  const requestId = req.requestId ?? req.header('x-request-id') ?? undefined;

  const resolved = err instanceof AppError ? err : mapPrismaError(err);

  if (resolved) {
    if (resolved.retryAfterSeconds !== undefined) {
      res.setHeader('Retry-After', String(resolved.retryAfterSeconds));
    }
    const body: ApiErrorBody = {
      code: resolved.code,
      message: resolved.message,
      details: resolved.details,
      requestId,
      retryable: resolved.retryable,
    };
    res.status(resolved.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ApiErrorBody = {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.flatten(),
      requestId,
      retryable: false,
    };
    res.status(400).json(body);
    return;
  }

  // Unexpected 500: log safely server-side, never expose internal error messages in production.
  logger.error('unhandled_server_error', {
    requestId,
    method: req.method,
    path: req.path,
    errorName: err instanceof Error ? err.name : typeof err,
    errorMessage: err instanceof Error ? err.message : String(err),
  });

  const isProd = process.env.NODE_ENV === 'production';
  const safeMessage = isProd
    ? 'An unexpected internal error occurred. Please try again later.'
    : err instanceof Error
      ? err.message
      : 'Internal server error';

  const body: ApiErrorBody = {
    code: 'INTERNAL_SERVER_ERROR',
    message: safeMessage,
    requestId,
    retryable: true,
  };
  res.status(500).json(body);
}
