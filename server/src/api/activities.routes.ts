import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { PrismaActivityRepository } from '@data/repositories/prisma.repositories.js';
import { ActivityCatalogService } from '@service/activity_catalog/index.js';

import {
  LEARNING_STAGES,
  PROGRESSION_LEVELS,
  type LearningStage,
  type ProgressionLevel,
} from '@shared/models/index.js';

const activityService = new ActivityCatalogService(new PrismaActivityRepository());

const learningStageEnum = z.enum(LEARNING_STAGES as unknown as [LearningStage, ...LearningStage[]]);
const progressionEnum = z.enum(
  PROGRESSION_LEVELS as unknown as [ProgressionLevel, ...ProgressionLevel[]],
);

const filterQuerySchema = z.object({
  type: z.enum(['LITERACY', 'NUMERACY', 'VISUAL_MATCHING']).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  learningStage: learningStageEnum.optional(),
  subject: z.string().max(60).optional(),
  skillCategory: z.string().max(80).optional(),
  progressionLevel: progressionEnum.optional(),
  summary: z.enum(['true', 'false', '1', '0']).optional(),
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
  simplifiedPromptText: z.string().optional(),
  promptAudioText: z.string().optional(),
  promptVisual: z.string().optional(),
  options: z.array(optionSchema).min(2),
  correctOptionId: z.string().min(1),
  hintText: z.string().optional(),
  maxRetries: z.number().int().min(1).max(5).default(2),
  interactionHint: z.enum(['TAP', 'DRAG_OR_TAP', 'SEQUENCE', 'FILL_BLANK']).optional(),
});

const progressionQuestionsSchema = z
  .object({
    STARTING: z.array(questionSchema).optional(),
    DEVELOPING: z.array(questionSchema).optional(),
    APPLYING: z.array(questionSchema).optional(),
    EXTENDING: z.array(questionSchema).optional(),
  })
  .optional();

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
    recommendedTier: z.enum(['KINDERGARTEN', 'PRIMARY', 'TEEN']).optional(),
    learningStage: learningStageEnum.optional(),
    ageRange: z.string().max(30).optional(),
    subject: z.string().max(60).optional(),
    skillCategory: z.string().max(80).optional(),
    learningObjectives: z.array(z.string().min(1).max(200)).max(6).optional(),
    coverImageUrl: z.string().max(500).optional(),
    progressionLevels: z.array(progressionEnum).optional(),
    questionsByProgression: progressionQuestionsSchema,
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
    recommendedTier: z.enum(['KINDERGARTEN', 'PRIMARY', 'TEEN']).optional(),
    learningStage: learningStageEnum.optional(),
    ageRange: z.string().max(30).optional(),
    subject: z.string().max(60).optional(),
    skillCategory: z.string().max(80).optional(),
    learningObjectives: z.array(z.string().min(1).max(200)).max(6).optional(),
    coverImageUrl: z.string().max(500).optional(),
    progressionLevels: z.array(progressionEnum).optional(),
    questionsByProgression: progressionQuestionsSchema,
    isActive: z.boolean().optional(),
  })
  .strict();

export const activitiesRouter = Router();

activitiesRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

activitiesRouter.get('/', async (req, res, next) => {
  try {
    const parsed = filterQuerySchema.parse(req.query);
    const { summary, ...rest } = parsed;
    const activities = await activityService.listActivities({
      ...rest,
      ...(summary === 'true' || summary === '1' ? { summary: true } : {}),
    });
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
