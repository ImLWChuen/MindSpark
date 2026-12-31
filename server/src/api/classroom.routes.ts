import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { PrismaStudentRepository } from '@data/repositories/prisma.repositories.js';
import { ClassroomService } from '@service/classroom_service/index.js';

const classroomService = new ClassroomService(new PrismaStudentRepository());

const issueCommandSchema = z
  .object({
    commandType: z.enum(['GLOBAL_PAUSE', 'RESUME', 'SEND_HINT', 'UNLOCK_MODULE']),
    targetScope: z.enum(['STUDENT', 'CLASSROOM', 'ALL_ASSIGNED']),
    targetStudentId: z.string().min(1).max(120).optional(),
    classroomGroup: z.string().trim().min(1).max(80).optional(),
    payload: z.record(z.unknown()).optional(),
    ttlSeconds: z.number().int().min(15).max(3600).optional(),
  })
  .strict();

const ackCommandSchema = z
  .object({
    studentId: z.string().min(1).max(120),
    deviceId: z.string().min(1).max(120).default('web-client'),
    latencyMs: z.number().int().min(0).max(60_000).optional(),
  })
  .strict();

export const classroomRouter = Router();

classroomRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// View A — Live Classroom Monitor
classroomRouter.get('/monitor', async (req, res, next) => {
  try {
    const monitor = await classroomService.getLiveClassroomMonitor(req.user!.sub, req.user!.role);
    res.json(monitor);
  } catch (err) {
    next(err);
  }
});

// Persist and broadcast a classroom live command ("Eyes on Teacher" pause, hint, unlock)
classroomRouter.post('/commands', async (req, res, next) => {
  try {
    const input = issueCommandSchema.parse(req.body);
    const result = await classroomService.issueCommand(req.user!.sub, req.user!.role, input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Active unexpired commands for a specific learner (also serves as polling fallback)
classroomRouter.get(
  '/students/:studentId/commands',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const activityId =
        typeof req.query.activityId === 'string' && req.query.activityId.trim()
          ? req.query.activityId.trim().slice(0, 120)
          : undefined;
      const cardId =
        typeof req.query.cardId === 'string' && req.query.cardId.trim()
          ? req.query.cardId.trim().slice(0, 120)
          : undefined;
      const commands = await classroomService.getActiveCommandsForStudent(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        { activityId, cardId },
      );
      res.json({ commands });
    } catch (err) {
      next(err);
    }
  },
);

// Learner device acknowledgement of a classroom command
classroomRouter.post('/commands/:commandId/ack', async (req, res, next) => {
  try {
    const body = ackCommandSchema.parse(req.body);
    const ack = await classroomService.acknowledgeCommand(req.user!.sub, req.user!.role, {
      commandId: String(req.params.commandId),
      studentId: body.studentId,
      deviceId: body.deviceId,
      latencyMs: body.latencyMs,
    });
    res.json({ ack });
  } catch (err) {
    next(err);
  }
});
