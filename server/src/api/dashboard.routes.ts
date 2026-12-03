import { Router } from 'express';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import {
  PrismaActivityRepository,
  PrismaDashboardRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProgressService } from '@service/progress_service/index.js';

const progressService = new ProgressService(
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
  new PrismaDashboardRepository(),
);

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

dashboardRouter.get('/', async (req, res, next) => {
  try {
    const summary = await progressService.getDashboardSummary(req.user!.sub, req.user!.role);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});
