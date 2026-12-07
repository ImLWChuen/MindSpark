import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import {
  PrismaSessionRepository,
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProfileService } from '@service/profile_service/index.js';

const profileService = new ProfileService(
  new PrismaUserRepository(),
  new PrismaStudentRepository(),
  new PrismaSessionRepository(),
);

const startSessionSchema = z
  .object({
    studentId: z.string().trim().min(1),
    deviceId: z.string().trim().min(1).max(120),
  })
  .strict();

export const sessionsRouter = Router();

sessionsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// UC-04: Get currently bound learner session on this tablet/device
sessionsRouter.get('/active', async (req, res, next) => {
  try {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    if (!deviceId) {
      res.json({ activeSession: null });
      return;
    }
    const activeSession = await profileService.getActiveLearningSession(req.user!.sub, deviceId);
    res.json({ activeSession });
  } catch (err) {
    next(err);
  }
});

// UC-04: Bind tablet/device session to an assigned learner before activity launch
sessionsRouter.post(
  '/',
  (req, res, next) => {
    try {
      const parsed = startSessionSchema.parse(req.body);
      req.body = parsed;
      next();
    } catch (err) {
      next(err);
    }
  },
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { studentId, deviceId } = req.body as z.infer<typeof startSessionSchema>;
      const activeSession = await profileService.startLearningSession(
        req.user!.sub,
        studentId,
        deviceId,
      );
      res.status(201).json({
        session: activeSession.session,
        student: activeSession.student,
      });
    } catch (err) {
      next(err);
    }
  },
);

// UC-04: End an active learning session
sessionsRouter.post('/:sessionId/end', async (req, res, next) => {
  try {
    const session = await profileService.endLearningSession(
      req.user!.sub,
      req.user!.role,
      String(req.params.sessionId),
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});
