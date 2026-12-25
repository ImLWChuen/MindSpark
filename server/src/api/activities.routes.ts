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

const optionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  visualSymbol: z.string().optional(),
  colorHex: z.string().optional(),
  audioText: z.string().optional(),
});

const questionSchema = z.object({
  id: z.string().min(1),
  promptText: z.string().min(1),
  promptAudioText: z.string().optional(),
  promptVisual: z.string().optional(),
  options: z.array(optionSchema).min(2),
  correctOptionId: z.string().min(1),
  hintText: z.string().optional(),
  maxRetries: z.number().int().min(1).max(5).default(2),
});

const createActivitySchema = z
  .object({
    code: z.string().min(2).max(20),
    title: z.string().min(2).max(100),
    description: z.string().min(2).max(300),
    type: z.enum(['LITERACY', 'NUMERACY', 'VISUAL_MATCHING']),
    supportedDifficulties: z.array(z.enum(['EASY', 'MEDIUM', 'HARD'])).min(1),
    estimatedMinutes: z.number().int().min(1).max(60).default(5),
    questionsByDifficulty: z.object({
      EASY: z.array(questionSchema).default([]),
      MEDIUM: z.array(questionSchema).default([]),
      HARD: z.array(questionSchema).default([]),
    }),
  })
  .strict();

const updateActivitySchema = z
  .object({
    title: z.string().min(2).max(100).optional(),
    description: z.string().min(2).max(300).optional(),
    type: z.enum(['LITERACY', 'NUMERACY', 'VISUAL_MATCHING']).optional(),
    supportedDifficulties: z
      .array(z.enum(['EASY', 'MEDIUM', 'HARD']))
      .min(1)
      .optional(),
    estimatedMinutes: z.number().int().min(1).max(60).optional(),
    questionsByDifficulty: z
      .object({
        EASY: z.array(questionSchema).default([]),
        MEDIUM: z.array(questionSchema).default([]),
        HARD: z.array(questionSchema).default([]),
      })
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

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

activitiesRouter.get('/:activityId', async (req, res, next) => {
  try {
    const activity = await activityService.getActivityById(String(req.params.activityId));
    res.json({ activity });
  } catch (err) {
    next(err);
  }
});

activitiesRouter.post('/', async (req, res, next) => {
  try {
    const input = createActivitySchema.parse(req.body);
    const activity = await activityService.createActivity(req.user!.sub, input);
    res.status(201).json({ activity });
  } catch (err) {
    next(err);
  }
});

activitiesRouter.patch('/:activityId', async (req, res, next) => {
  try {
    const input = updateActivitySchema.parse(req.body);
    const activity = await activityService.updateActivity(
      req.user!.sub,
      String(req.params.activityId),
      input,
    );
    res.json({ activity });
  } catch (err) {
    next(err);
  }
});

activitiesRouter.delete('/:activityId', async (req, res, next) => {
  try {
    await activityService.archiveActivity(req.user!.sub, String(req.params.activityId));
    res.json({ archived: true });
  } catch (err) {
    next(err);
  }
});
