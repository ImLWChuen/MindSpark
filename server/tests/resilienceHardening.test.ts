import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/data/database_adapter/index.js';
import { loadConfig } from '../src/infra/configuration/index.js';
import { signAccessToken, verifyAccessToken } from '../src/infra/authentication/index.js';
import {
  errorHandler,
  GatewayTimeoutError,
  mapPrismaError,
  ServiceUnavailableError,
  ValidationError,
} from '../src/infra/error_handling/index.js';
import {
  requestCorrelationMiddleware,
  sanitizeLogMeta,
  sanitizeRequestPath,
} from '../src/infra/logging_audit/index.js';
import {
  CircuitBreaker,
  mapWithConcurrency,
  withRetry,
  withTimeout,
} from '../src/infra/resilience/index.js';

describe('Backend configuration, security & fault tolerance', () => {
  describe('loadConfig production fail-fast validation', () => {
    const validProdEnv: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:6543/postgres?sslmode=require',
      JWT_SECRET: 'a'.repeat(48),
      JWT_REFRESH_SECRET: 'b'.repeat(48),
      VERCEL_ENV: 'preview',
      VERCEL_BRANCH_URL: 'mindspark-preview.vercel.app',
    };

    it('accepts valid production config and derives normalized Vercel preview origin', () => {
      const parsed = loadConfig(validProdEnv);
      expect(parsed.CLIENT_ORIGIN).toBe('https://mindspark-preview.vercel.app');
      expect(parsed.CORS_ORIGIN).toBe('https://mindspark-preview.vercel.app');
      expect(parsed.APPLE_REDIRECT_URI).toBe(
        'https://mindspark-preview.vercel.app/api/auth/apple/callback',
      );
    });

    it('rejects non-Postgres URLs, weak secrets, and identical access/refresh secrets in production', () => {
      expect(() =>
        loadConfig({
          ...validProdEnv,
          DATABASE_URL: 'file:./dev.db',
        }),
      ).toThrow(/PostgreSQL/i);

      expect(() =>
        loadConfig({
          ...validProdEnv,
          JWT_SECRET: 'short-secret',
        }),
      ).toThrow(/JWT_SECRET/i);

      expect(() =>
        loadConfig({
          ...validProdEnv,
          JWT_REFRESH_SECRET: validProdEnv.JWT_SECRET,
        }),
      ).toThrow(/distinct/i);
    });
  });

  describe('resilience primitives', () => {
    it('withTimeout resolves fast work and rejects slow work with GatewayTimeoutError', async () => {
      await expect(withTimeout(Promise.resolve('ok'), 200, 'fast')).resolves.toBe('ok');
      await expect(withTimeout(new Promise(() => undefined), 30, 'slow_db')).rejects.toBeInstanceOf(
        GatewayTimeoutError,
      );
    });

    it('withRetry retries transient errors and never retries non-transient 4xx errors', async () => {
      let attempts = 0;
      const result = await withRetry(
        async () => {
          attempts += 1;
          if (attempts < 3) {
            throw new ServiceUnavailableError('busy');
          }
          return 'recovered';
        },
        { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 20, sleep: async () => undefined },
      );
      expect(result).toBe('recovered');
      expect(attempts).toBe(3);

      let validationAttempts = 0;
      await expect(
        withRetry(
          async () => {
            validationAttempts += 1;
            throw new ValidationError('bad input');
          },
          { maxAttempts: 3, sleep: async () => undefined },
        ),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(validationAttempts).toBe(1);
    });

    it('CircuitBreaker opens at threshold, cools down to HALF_OPEN, and closes on recovery', () => {
      let now = 1000;
      const breaker = new CircuitBreaker({
        failureThreshold: 2,
        cooldownMs: 5000,
        now: () => now,
      });

      expect(breaker.getState()).toBe('CLOSED');
      expect(breaker.canExecute()).toBe(true);

      breaker.recordFailure();
      expect(breaker.getState()).toBe('CLOSED');

      breaker.recordFailure();
      expect(breaker.getState()).toBe('OPEN');
      expect(breaker.canExecute()).toBe(false);

      now += 5000;
      expect(breaker.getState()).toBe('HALF_OPEN');
      expect(breaker.canExecute()).toBe(true);

      breaker.recordSuccess();
      expect(breaker.getState()).toBe('CLOSED');
    });

    it('mapWithConcurrency bounds concurrent workers and preserves output order', async () => {
      let active = 0;
      let peak = 0;
      const items = [1, 2, 3, 4, 5, 6, 7];
      const out = await mapWithConcurrency(items, 2, async (n) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active -= 1;
        return n * 10;
      });
      expect(peak).toBeLessThanOrEqual(2);
      expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
    });
  });

  describe('error normalization & log redaction', () => {
    it('maps Prisma error codes to safe HTTP errors', () => {
      const unique = mapPrismaError({ code: 'P2002' });
      expect(unique?.statusCode).toBe(409);

      const missing = mapPrismaError({ code: 'P2025' });
      expect(missing?.statusCode).toBe(404);

      const poolBusy = mapPrismaError({ code: 'P2024' });
      expect(poolBusy?.statusCode).toBe(503);
      expect(poolBusy?.retryable).toBe(true);
      expect(poolBusy?.retryAfterSeconds).toBe(5);
    });

    it('redacts sensitive log metadata and strips query parameters from request paths', () => {
      const sanitized = sanitizeLogMeta({
        userId: 'u-1',
        password: 'super-secret-password',
        nested: {
          accessToken: 'jwt-value',
          cookie: 'ms_oauth_handoff=abc',
          safeField: 'hello',
        },
      });
      expect(sanitized.userId).toBe('u-1');
      expect(sanitized.password).toBe('[REDACTED]');
      expect((sanitized.nested as Record<string, unknown>).accessToken).toBe('[REDACTED]');
      expect((sanitized.nested as Record<string, unknown>).cookie).toBe('[REDACTED]');
      expect((sanitized.nested as Record<string, unknown>).safeField).toBe('hello');
      expect(sanitizeRequestPath('/api/auth/reset-password?token=secret123')).toBe(
        '/api/auth/reset-password',
      );
    });

    it('sanitizes unexpected 500 error details in production and attaches X-Request-Id', async () => {
      const miniApp = express();
      miniApp.use(requestCorrelationMiddleware);
      miniApp.get('/boom', () => {
        throw new Error('SELECT * FROM "User" failed at db.internal:5432');
      });
      miniApp.use(errorHandler);

      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const res = await request(miniApp).get('/boom');
        expect(res.status).toBe(500);
        expect(res.headers['x-request-id']).toBeTruthy();
        expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');
        expect(res.body.retryable).toBe(true);
        expect(res.body.requestId).toBe(res.headers['x-request-id']);
        expect(res.body.message).not.toContain('SELECT');
        expect(res.body.message).not.toContain('db.internal');
      } finally {
        errSpy.mockRestore();
        process.env.NODE_ENV = prevEnv;
      }
    });
  });

  describe('HTTP RBAC, headers & JWT pinning', () => {
    it('restricts GET /api/metrics and GET /api/admin/audit-logs to ADMIN and sets Cache-Control: no-store', async () => {
      const educatorToken = signAccessToken({
        sub: 'edu-test-1',
        username: 'edu-test',
        role: 'EDUCATOR',
      });
      const adminToken = signAccessToken({
        sub: 'admin-test-1',
        username: 'admin-test',
        role: 'ADMIN',
      });

      expect(verifyAccessToken(educatorToken).role).toBe('EDUCATOR');

      const userAccessSpy = vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        isActive: true,
        approvalStatus: 'APPROVED',
      } as never);
      try {
        const unauthMetrics = await request(app).get('/api/metrics');
        expect(unauthMetrics.status).toBe(401);
        expect(unauthMetrics.headers['cache-control']).toBe('no-store');
        expect(unauthMetrics.headers['x-request-id']).toBeTruthy();

        const eduMetrics = await request(app)
          .get('/api/metrics')
          .set('Authorization', `Bearer ${educatorToken}`);
        expect(eduMetrics.status).toBe(403);

        const adminMetrics = await request(app)
          .get('/api/metrics')
          .set('Authorization', `Bearer ${adminToken}`);
        expect(adminMetrics.status).toBe(200);
        expect(Array.isArray(adminMetrics.body.routes)).toBe(true);

        const eduAudit = await request(app)
          .get('/api/admin/audit-logs')
          .set('Authorization', `Bearer ${educatorToken}`);
        expect(eduAudit.status).toBe(403);
      } finally {
        userAccessSpy.mockRestore();
      }
    });
  });
});
