import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { PrismaStudentRepository } from '@data/repositories/prisma.repositories.js';
import { PrismaProgressRepository } from '@data/repositories/progress.repositories.js';
import { ProgressReportService } from '@service/progress_service/index.js';
import { ASSISTANCE_LEVELS, EDUCATOR_NOTE_MAX_LENGTH } from '@shared/models/index.js';
import { REPORT_RANGES } from '@shared/types/index.js';

const progressReportService = new ProgressReportService(
  new PrismaStudentRepository(),
  new PrismaProgressRepository(),
);

const rangeSchema = z
  .enum(REPORT_RANGES as unknown as [string, ...string[]])
  .optional()
  .default('30d')
  .transform((value) => value as (typeof REPORT_RANGES)[number]);

const rangeQuerySchema = z.object({ range: rangeSchema });

const comparisonQuerySchema = z.object({
  activityId: z.string().min(1, 'activityId is required.'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
});

const addNoteSchema = z
  .object({
    assistanceLevel: z.enum(ASSISTANCE_LEVELS as unknown as [string, ...string[]], {
      errorMap: () => ({ message: 'Choose the level of assistance given.' }),
    }),
    text: z
      .string()
      .max(
        EDUCATOR_NOTE_MAX_LENGTH,
        `Observation must be ${EDUCATOR_NOTE_MAX_LENGTH} characters or fewer.`,
      )
      .optional()
      .default(''),
  })
  .strict();

export const progressRouter = Router();

progressRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

progressRouter.get('/overview', async (req, res, next) => {
  try {
    const { range } = rangeQuerySchema.parse(req.query);
    const overview = await progressReportService.getOverview(req.user!.sub, req.user!.role, range);
    res.json(overview);
  } catch (err) {
    next(err);
  }
});

progressRouter.get(
  '/students/:studentId',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { range } = rangeQuerySchema.parse(req.query);
      const report = await progressReportService.getStudentReport(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        range,
      );
      res.json(report);
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.get(
  '/students/:studentId/comparison',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { activityId, difficulty } = comparisonQuerySchema.parse(req.query);
      const comparison = await progressReportService.getSessionComparison(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        activityId,
        difficulty,
      );
      res.json(comparison);
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.post('/attempts/:attemptId/notes', async (req, res, next) => {
  try {
    const input = addNoteSchema.parse(req.body);
    const note = await progressReportService.addNote(
      req.user!.sub,
      req.user!.role,
      String(req.params.attemptId),
      {
        assistanceLevel: input.assistanceLevel as (typeof ASSISTANCE_LEVELS)[number],
        text: input.text,
      },
    );
    res.status(201).json({ note });
  } catch (err) {
    next(err);
  }
});

progressRouter.delete('/notes/:noteId', async (req, res, next) => {
  try {
    await progressReportService.deleteNote(
      req.user!.sub,
      req.user!.role,
      String(req.params.noteId),
    );
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
