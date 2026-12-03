import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { PrismaActivityRepository } from '@data/repositories/prisma.repositories.js';
import { ActivityCatalogService } from '@service/activity_catalog/index.js';

const activityService = new ActivityCatalogService(new PrismaActivityRepository());

const filterQuerySchema = z.object({
  type: z.enum(['LITERACY', 'NUMERACY', 'VISUAL_MATCHING']).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
});

export const activitiesRouter = Router();

activitiesRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

activitiesRouter.get('/', async (req, res, next) => {
  try {
    const filter = filterQuerySchema.parse(req.query);
    const activities = await activityService.listActivities(filter);
    res.json({ activities });
  } catch (err) {
    next(err);
  }
});
