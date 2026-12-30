import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import {
  PrismaActivityRepository,
  PrismaAssignmentRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { AssignmentService } from '@service/assignment_service/index.js';

import { PROGRESSION_LEVELS, type ProgressionLevel } from '@shared/models/index.js';

const assignmentService = new AssignmentService(
  new PrismaAssignmentRepository(),
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
);

const createAssignmentSchema = z
  .object({
    studentId: z.string().min(1, 'Learner is required.'),
    activityId: z.string().min(1, 'Activity is required.'),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
    progressionLevel: z
      .enum(PROGRESSION_LEVELS as unknown as [ProgressionLevel, ...ProgressionLevel[]])
      .optional(),
    showTutorial: z.boolean().optional(),
  })
  .strict();

const reorderQueueSchema = z
  .object({
    orderedAssignmentIds: z.array(z.string().min(1)).min(1),
  })
  .strict();

export const assignmentsRouter = Router();

assignmentsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

assignmentsRouter.get('/student/:studentId', async (req, res, next) => {
  try {
    const assignments = await assignmentService.listStudentQueue(
      req.user!.sub,
      req.user!.role,
      String(req.params.studentId),
    );
    res.json({ assignments });
  } catch (err) {
    next(err);
  }
});

assignmentsRouter.post('/', async (req, res, next) => {
  try {
    const input = createAssignmentSchema.parse(req.body);
    const assignment = await assignmentService.assignActivity(req.user!.sub, req.user!.role, input);
    res.status(201).json({ assignment });
  } catch (err) {
    next(err);
  }
});

assignmentsRouter.patch('/student/:studentId/reorder', async (req, res, next) => {
  try {
    const { orderedAssignmentIds } = reorderQueueSchema.parse(req.body);
    const assignments = await assignmentService.reorderStudentQueue(
      req.user!.sub,
      req.user!.role,
      String(req.params.studentId),
      orderedAssignmentIds,
    );
    res.json({ assignments });
  } catch (err) {
    next(err);
  }
});

assignmentsRouter.delete('/:id', async (req, res, next) => {
  try {
    await assignmentService.removeAssignment(req.user!.sub, req.user!.role, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
