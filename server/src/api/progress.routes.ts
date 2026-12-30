import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@data/database_adapter/index.js';
import { pdfRateLimiter, requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { config } from '@infra/configuration/index.js';
import { ForbiddenError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import {
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import {
  PrismaCatalogRepository,
  PrismaCurriculumRepository,
} from '@data/repositories/classroom.repositories.js';
import { PrismaProgressRepository } from '@data/repositories/progress.repositories.js';
import { ProgressReportService } from '@service/progress_service/index.js';
import { generateCanonicalStudentPdf } from '@service/progress_service/studentReportPdf.js';
import {
  ASSISTANCE_LEVELS,
  EDUCATOR_NOTE_MAX_LENGTH,
  OBSERVATION_CATEGORIES,
} from '@shared/models/index.js';
import { REPORT_RANGES } from '@shared/types/index.js';
import { resolveReportWindow, slugifyLearnerName } from '@shared/utils/reportWindow.js';

async function loadScopedSourceBreakdown(
  studentId: string,
  opts: {
    range: (typeof REPORT_RANGES)[number];
    week?: string;
    startDate?: string;
    endDate?: string;
    timeZone: string;
  },
) {
  const window = resolveReportWindow({
    range: opts.range,
    week: opts.week,
    startDate: opts.startDate,
    endDate: opts.endDate,
    timeZone: opts.timeZone,
  });
  const startedAtFilter =
    window.start || window.end
      ? {
          ...(window.start ? { gte: window.start } : {}),
          ...(window.end ? { lt: window.end } : {}),
        }
      : undefined;

  const sourceAttempts = await prisma.attempt.findMany({
    where: {
      studentId,
      status: 'COMPLETED',
      ...(startedAtFilter ? { startedAt: startedAtFilter } : {}),
    },
    select: { source: true, accuracy: true },
  });
  const classroom = sourceAttempts.filter((a) => a.source === 'CLASSROOM');
  const home = sourceAttempts.filter((a) => a.source === 'HOME');
  const avg = (rows: typeof sourceAttempts) =>
    rows.length
      ? Math.round((rows.reduce((sum, r) => sum + r.accuracy, 0) / rows.length) * 100) / 100
      : 0;
  return {
    classroom: { attempts: classroom.length, accuracy: avg(classroom) },
    home: { attempts: home.length, accuracy: avg(home) },
  };
}

const userRepo = new PrismaUserRepository();
const progressReportService = new ProgressReportService(
  new PrismaStudentRepository(),
  new PrismaProgressRepository(),
  new PrismaCurriculumRepository(),
  new PrismaCatalogRepository(),
);

const rangeSchema = z
  .enum(REPORT_RANGES as unknown as [string, ...string[]])
  .optional()
  .default('30d')
  .transform((value) => value as (typeof REPORT_RANGES)[number]);

const rangeQuerySchema = z.object({
  range: rangeSchema,
  week: z
    .string()
    .regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/, 'Invalid week format. Expected YYYY-Www.')
    .optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid startDate format. Expected YYYY-MM-DD.')
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid endDate format. Expected YYYY-MM-DD.')
    .optional(),
  tz: z.string().max(64).optional(),
});

const comparisonQuerySchema = z.object({
  activityId: z.string().min(1, 'activityId is required.'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
});

const categorySchema = z
  .enum(OBSERVATION_CATEGORIES as unknown as [string, ...string[]])
  .optional()
  .transform((value) => value as (typeof OBSERVATION_CATEGORIES)[number] | undefined);

const addNoteSchema = z
  .object({
    clientId: z.string().trim().min(1).max(120).optional(),
    assistanceLevel: z.enum(ASSISTANCE_LEVELS as unknown as [string, ...string[]], {
      errorMap: () => ({ message: 'Choose the level of assistance given.' }),
    }),
    category: categorySchema,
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

const updateNoteSchema = z
  .object({
    assistanceLevel: z.enum(ASSISTANCE_LEVELS as unknown as [string, ...string[]]).optional(),
    category: categorySchema,
    text: z
      .string()
      .max(
        EDUCATOR_NOTE_MAX_LENGTH,
        `Observation must be ${EDUCATOR_NOTE_MAX_LENGTH} characters or fewer.`,
      )
      .optional(),
  })
  .strict();

const teacherCommentsSchema = z
  .object({
    comments: z.string().max(2000, 'Comments must be 2000 characters or fewer.').default(''),
    nextTeachingSteps: z
      .string()
      .max(2000, 'Next teaching steps must be 2000 characters or fewer.')
      .default(''),
  })
  .strict();

const thresholdsSchema = z
  .object({
    consistentMinPct: z.coerce.number().int().min(1).max(100),
    developingMinPct: z.coerce.number().int().min(0).max(99),
    minValidResponses: z.coerce.number().int().min(1).max(50),
    minDistinctSessions: z.coerce.number().int().min(1).max(20),
    applyToAll: z.boolean().optional().default(false),
  })
  .refine((v) => v.developingMinPct <= v.consistentMinPct, {
    message: 'Developing threshold cannot exceed Consistent threshold.',
    path: ['developingMinPct'],
  });

export const progressRouter = Router();

progressRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

progressRouter.get('/overview', async (req, res, next) => {
  try {
    const { range, week, startDate, endDate, tz } = rangeQuerySchema.parse(req.query);
    const overview = await progressReportService.getOverview(req.user!.sub, req.user!.role, range, {
      week,
      startDate,
      endDate,
      timeZone: tz || config.APP_TIMEZONE,
    });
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
      const { range, week, startDate, endDate, tz } = rangeQuerySchema.parse(req.query);
      const actor = await userRepo.findById(req.user!.sub);
      const timeZone = tz || config.APP_TIMEZONE;
      const report = await progressReportService.getStudentReport(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        range,
        {
          week,
          startDate,
          endDate,
          timeZone,
          assignedEducatorName: actor?.fullName ?? req.user!.username,
        },
      );
      const sourceBreakdown = await loadScopedSourceBreakdown(String(req.params.studentId), {
        range,
        week,
        startDate,
        endDate,
        timeZone,
      });
      res.json({
        ...report,
        sourceBreakdown,
      });
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.get(
  '/students/:studentId/pdf',
  pdfRateLimiter(),
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { range, week, startDate, endDate, tz } = rangeQuerySchema.parse(req.query);
      const timeZone = tz || config.APP_TIMEZONE;
      const studentId = String(req.params.studentId);
      const actor = await userRepo.findById(req.user!.sub);
      const educatorName = actor?.fullName ?? req.user!.username;

      const consent = await prisma.student.findUnique({
        where: { id: studentId },
        select: { consentDataSharing: true },
      });
      if (!consent?.consentDataSharing) {
        throw new ForbiddenError(
          'Guardian data-sharing consent is required to export this report.',
        );
      }

      const report = await progressReportService.getStudentReport(
        req.user!.sub,
        req.user!.role,
        studentId,
        range,
        {
          week,
          startDate,
          endDate,
          timeZone,
          assignedEducatorName: educatorName,
        },
      );

      report.sourceBreakdown = await loadScopedSourceBreakdown(studentId, {
        range,
        week,
        startDate,
        endDate,
        timeZone,
      });

      const pdfBytes = await generateCanonicalStudentPdf(report);
      const slug = slugifyLearnerName(report.student.displayName);
      const suffix = week ?? (startDate && endDate ? `${startDate}_to_${endDate}` : range);
      const filename = `mindspark-progress-report-${slug}-${suffix}.pdf`;

      await recordAudit({
        userId: req.user!.sub,
        action: 'EXPORT_STUDENT_PROGRESS_PDF',
        resource: `student:${report.student.id}`,
        details: `Exported Student Progress Report PDF (${suffix})`,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.patch(
  '/students/:studentId/comments',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = teacherCommentsSchema.parse(req.body);
      const actor = await userRepo.findById(req.user!.sub);
      const teacherComments = await progressReportService.updateTeacherComments(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        actor?.fullName ?? req.user!.username,
        input,
      );
      res.json({ teacherComments });
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.patch(
  '/students/:studentId/thresholds',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = thresholdsSchema.parse(req.body);
      const thresholds = await progressReportService.updateThresholds(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        input,
      );
      res.json({ thresholds });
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
    const { note, duplicate } = await progressReportService.addNote(
      req.user!.sub,
      req.user!.role,
      String(req.params.attemptId),
      {
        clientId: input.clientId,
        assistanceLevel: input.assistanceLevel as (typeof ASSISTANCE_LEVELS)[number],
        category: input.category,
        text: input.text,
      },
    );
    res.status(duplicate ? 200 : 201).json({ note, duplicate });
  } catch (err) {
    next(err);
  }
});

progressRouter.patch('/notes/:noteId', async (req, res, next) => {
  try {
    const input = updateNoteSchema.parse(req.body);
    const note = await progressReportService.updateNote(
      req.user!.sub,
      req.user!.role,
      String(req.params.noteId),
      {
        assistanceLevel: input.assistanceLevel as (typeof ASSISTANCE_LEVELS)[number] | undefined,
        category: input.category,
        text: input.text,
      },
    );
    res.json({ note });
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
