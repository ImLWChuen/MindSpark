import { Router } from 'express';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import {
  PrismaActivityRepository,
  PrismaDashboardRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProgressService } from '@service/progress_service/index.js';
import { setServerTiming } from '@infra/monitoring/serverTiming.js';

const progressService = new ProgressService(
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
  new PrismaDashboardRepository(),
);

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

dashboardRouter.get('/', async (req, res, next) => {
  const started = performance.now();
  const details: Record<string, number> = {};
  try {
    const summary = await progressService.getDashboardSummary(
      req.user!.sub,
      req.user!.role,
      new Date(),
      (phase, durationMs) => {
        details[phase] = durationMs;
      },
    );
    const queryDone = performance.now();
    setServerTiming(res, {
      authMs: 0,
      queryMs: queryDone - started,
      serializeMs: performance.now() - queryDone,
      details,
    });
    res.json(summary);
  } catch (err) {
    next(err);
  }
});
