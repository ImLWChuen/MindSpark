import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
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

const startSessionSchema = z
  .object({
    studentId: z.string().min(1, 'Learner is required.'),
    deviceId: z.string().min(1).max(120).optional().default('web-client'),
    source: z.enum(['CLASSROOM', 'HOME']).optional(),
  })
  .strict();

export const sessionsRouter = Router();

sessionsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

sessionsRouter.post('/', async (req, res, next) => {
  try {
    const input = startSessionSchema.parse(req.body);
    // Force CLASSROOM source server-side on educator/admin routes
    const session = await learningEngineService.startSession(req.user!.sub, req.user!.role, {
      ...input,
      deviceId: input.deviceId.replace(/^home:/i, ''),
    });
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

sessionsRouter.patch('/:sessionId/end', async (req, res, next) => {
  try {
    const session = await learningEngineService.endSession(
      req.user!.sub,
      req.user!.role,
      String(req.params.sessionId),
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});
