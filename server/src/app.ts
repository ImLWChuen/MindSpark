import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config, getVercelAllowedOrigins } from '@infra/configuration/index.js';
import {
  registerLearnerAccessChecker,
  registerUserAccessChecker,
  requireAuth,
} from '@infra/authentication/index.js';
import { errorHandler } from '@infra/error_handling/index.js';
import {
  registerAuditWriter,
  requestCorrelationMiddleware,
  requestLogger,
} from '@infra/logging_audit/index.js';
import { registerStudentAccessChecker, requireRole } from '@infra/authorization/index.js';
import { buildHealthPayload, getRouteMetrics, metricsMiddleware } from '@infra/monitoring/index.js';
import { withTimeout } from '@infra/resilience/index.js';
import { prisma } from '@data/database_adapter/index.js';
import type { ApprovalStatus } from '@shared/models/user.model.js';
import {
  PrismaAuditLogRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { authRouter } from '@api/auth.routes.js';
import { learnerAuthRouter } from '@api/learnerAuth.routes.js';
import { studentsRouter } from '@api/students.routes.js';
import { adminRouter } from '@api/admin.routes.js';
import { activitiesRouter } from '@api/activities.routes.js';
import { assignmentsRouter } from '@api/assignments.routes.js';
import { dashboardRouter } from '@api/dashboard.routes.js';
import { sessionsRouter } from '@api/sessions.routes.js';
import { attemptsRouter } from '@api/attempts.routes.js';
import { rewardsRouter } from '@api/rewards.routes.js';
import { progressRouter } from '@api/progress.routes.js';
import { notificationsRouter } from '@api/notifications.routes.js';
import { searchRouter } from '@api/search.routes.js';
import { telemetryRouter } from '@api/telemetry.routes.js';
import { classroomRouter } from '@api/classroom.routes.js';
import { curriculumRouter } from '@api/curriculum.routes.js';
import { analyticsRouter } from '@api/analytics.routes.js';
import { cbrRouter } from '@api/cbr.routes.js';

const auditRepo = new PrismaAuditLogRepository();
const studentRepo = new PrismaStudentRepository();

registerAuditWriter(async (entry) => {
  await auditRepo.record(entry);
});

registerUserAccessChecker(async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isActive: true, approvalStatus: true },
  });
  return user
    ? {
        isActive: user.isActive,
        approvalStatus: (user.approvalStatus as ApprovalStatus) ?? 'APPROVED',
      }
    : null;
});

registerLearnerAccessChecker(async (studentId) => {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { isActive: true, consentHomePractice: true },
  });
  return student
    ? {
        isActive: student.isActive,
        consentHomePractice: student.consentHomePractice,
      }
    : null;
});

registerStudentAccessChecker(async (educatorId, studentId) => {
  return studentRepo.isEducatorAssigned(educatorId, studentId);
});

function parseAllowedOrigins(raw: string): Set<string> {
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );
}

const allowedOrigins = parseAllowedOrigins(config.CORS_ORIGIN);

function resolveTrustProxy(): boolean | number | string {
  const raw = config.TRUST_PROXY.trim();
  if (raw) {
    if (raw === 'true') return true;
    if (raw === 'false' || raw === '0') return false;
    if (/^\d+$/.test(raw)) return Number(raw);
    return raw;
  }
  return process.env.VERCEL === '1' ? 1 : false;
}

export const app = express();

// Only trust reverse-proxy X-Forwarded-* headers on verified proxy topologies (e.g. Vercel or explicit TRUST_PROXY).
app.set('trust proxy', resolveTrustProxy());

app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://accounts.google.com', 'https://appleid.cdn-apple.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: [
          "'self'",
          'https://accounts.google.com',
          'https://appleid.apple.com',
          ...(config.SUPABASE_URL
            ? [config.SUPABASE_URL, config.SUPABASE_URL.replace(/^http/, 'ws')]
            : []),
        ],
        frameAncestors: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
  }),
);
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin/non-browser requests (health checks, server-to-server, Apple form_post)
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has('*') || allowedOrigins.has(normalized)) {
        callback(null, true);
        return;
      }
      if (getVercelAllowedOrigins().includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  }),
);
app.use(requestCorrelationMiddleware);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(requestLogger);
app.use(metricsMiddleware);

app.get('/api/health', async (_req, res) => {
  let dbConnected = true;
  try {
    await withTimeout(
      prisma.$queryRaw`SELECT 1`,
      config.HEALTH_CHECK_TIMEOUT_MS,
      'health_db_check',
    );
  } catch {
    dbConnected = false;
  }
  const payload = buildHealthPayload(dbConnected);
  res.status(dbConnected ? 200 : 503).json(payload);
});

app.get('/api/metrics', requireAuth, requireRole('ADMIN'), (_req, res) => {
  res.json({ routes: getRouteMetrics() });
});

app.use('/api/auth', authRouter);
app.use('/api/learner-auth', learnerAuthRouter);
app.use('/api/students', studentsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/activities', activitiesRouter);
app.use('/api/assignments', assignmentsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/attempts', attemptsRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/progress', progressRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/search', searchRouter);
app.use('/api/telemetry', telemetryRouter);
app.use('/api/classroom', classroomRouter);
app.use('/api/curriculum', curriculumRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/cbr', cbrRouter);

app.use(errorHandler);

export default app;
