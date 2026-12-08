import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from '@infra/configuration/index.js';
import { errorHandler } from '@infra/error_handling/index.js';
import { registerAuditWriter, requestLogger } from '@infra/logging_audit/index.js';
import { registerStudentAccessChecker } from '@infra/authorization/index.js';
import { buildHealthPayload, getRouteMetrics, metricsMiddleware } from '@infra/monitoring/index.js';
import { prisma } from '@data/database_adapter/index.js';
import { ensureDemoAccounts } from '@data/database_adapter/seedDemoUsers.js';
import {
  PrismaAuditLogRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { authRouter } from '@api/auth.routes.js';
import { studentsRouter } from '@api/students.routes.js';
import { adminRouter } from '@api/admin.routes.js';
import { activitiesRouter } from '@api/activities.routes.js';
import { assignmentsRouter } from '@api/assignments.routes.js';
import { dashboardRouter } from '@api/dashboard.routes.js';
import { sessionsRouter } from '@api/sessions.routes.js';
import { attemptsRouter } from '@api/attempts.routes.js';
import { rewardsRouter } from '@api/rewards.routes.js';
import { progressRouter } from '@api/progress.routes.js';

const auditRepo = new PrismaAuditLogRepository();
const studentRepo = new PrismaStudentRepository();

registerAuditWriter(async (entry) => {
  await auditRepo.record(entry);
});

registerStudentAccessChecker(async (educatorId, studentId) => {
  return studentRepo.isEducatorAssigned(educatorId, studentId);
});

export const app = express();

app.use(helmet());
app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));
app.use(express.json());
app.use(requestLogger);
app.use(metricsMiddleware);
app.use('/api/rewards', rewardsRouter);

app.get('/api/health', async (_req, res) => {
  let dbConnected = true;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbConnected = false;
  }
  res.json(buildHealthPayload(dbConnected));
});

app.get('/api/metrics', (_req, res) => {
  res.json({ routes: getRouteMetrics() });
});

app.use('/api/auth', authRouter);
app.use('/api/students', studentsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/activities', activitiesRouter);
app.use('/api/assignments', assignmentsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/attempts', attemptsRouter);
app.use('/api/progress', progressRouter);

app.use(errorHandler);

if (config.NODE_ENV !== 'test') {
  const startServer = async () => {
    if (config.NODE_ENV === 'development') {
      try {
        await ensureDemoAccounts(prisma);
      } catch (err) {
        console.warn('[server] Failed to ensure demo accounts on startup:', err);
      }
    }
    app.listen(config.PORT, () => {
      console.log(
        `[server] PPDK Digital Learning Platform API listening on http://localhost:${config.PORT}`,
      );
    });
  };
  void startServer();
}
