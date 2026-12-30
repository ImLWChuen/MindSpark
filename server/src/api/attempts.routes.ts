import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import {
  PrismaActivityRepository,
  PrismaAssignmentRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import {
  PrismaAttemptRepository,
  PrismaSessionRepository,
} from '@data/repositories/learning.repositories.js';
import { LearningEngineService } from '@service/learning_engine/index.js';

const learningEngineService = new LearningEngineService(
  new PrismaSessionRepository(),
  new PrismaAttemptRepository(),
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
  new PrismaAssignmentRepository(),
);

const responseSchema = z
  .object({
    id: z.string().optional(),
    questionId: z.string().min(1),
    selectedOptionId: z.string().min(1),
    isCorrect: z.boolean(),
    retryCount: z.number().int().min(0),
    responseTimeMs: z.number().int().min(0),
    assistanceType: z.enum(['INDEPENDENT', 'HINT_ASSISTED', 'GUIDED']).optional(),
    hintUsed: z.boolean().optional(),
    answeredAt: z.string().datetime(),
  })
  .strict();

const submitAttemptSchema = z
  .object({
    clientId: z.string().min(1, 'clientId is required.'),
    sessionId: z.string().min(1).optional(),
    assignmentId: z.string().min(1).optional(),
    studentId: z.string().min(1, 'studentId is required.'),
    activityId: z.string().min(1, 'activityId is required.'),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
    status: z.enum(['COMPLETED', 'INCOMPLETE']),
    responses: z.array(responseSchema),
    startedAt: z.string().datetime(),
    completedAt: z.string().datetime(),
    source: z.enum(['CLASSROOM', 'HOME']).optional(),
  })
  .strict();

export const attemptsRouter = Router();

attemptsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

attemptsRouter.post('/', async (req, res, next) => {
  try {
    const input = submitAttemptSchema.parse(req.body);
    // Always force CLASSROOM server-side on educator/admin routes
    const result = await learningEngineService.submitAttempt(req.user!.sub, req.user!.role, {
      ...input,
      source: 'CLASSROOM',
    });
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

attemptsRouter.get(
  '/student/:studentId',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const attempts = await learningEngineService.listStudentAttempts(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
      );
      res.json({ attempts });
    } catch (err) {
      next(err);
    }
  },
);
