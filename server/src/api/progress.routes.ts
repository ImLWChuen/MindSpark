import { Router } from 'express';
import { z } from 'zod';
import { pdfRateLimiter, requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { config } from '@infra/configuration/index.js';
import { mapWithConcurrency } from '@infra/resilience/index.js';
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
import {
  generateEducatorWeeklySummaryPdf,
  generateParentSummaryPdf,
  generateStudentWeeklyPdf,
} from '@service/progress_service/weeklyPdfGenerator.js';
import { ASSISTANCE_LEVELS, EDUCATOR_NOTE_MAX_LENGTH } from '@shared/models/index.js';
import { REPORT_RANGES } from '@shared/types/index.js';
import { formatIsoWeek, slugifyLearnerName } from '@shared/utils/reportWindow.js';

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

const addNoteSchema = z
  .object({
    clientId: z.string().trim().min(1).max(120).optional(),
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

const updateNoteSchema = z
  .object({
    assistanceLevel: z.enum(ASSISTANCE_LEVELS as unknown as [string, ...string[]]).optional(),
    text: z
      .string()
      .max(
        EDUCATOR_NOTE_MAX_LENGTH,
        `Observation must be ${EDUCATOR_NOTE_MAX_LENGTH} characters or fewer.`,
      )
      .optional(),
  })
  .strict();

const reportSharingSchema = z
  .object({
    approvedHomePracticeCodes: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    homePracticeApprovedForParents: z.boolean().optional(),
    customNarrative: z
      .object({
        strengths: z.string().trim().max(800).optional(),
        emergingSkills: z.string().trim().max(800).optional(),
        continuedPractice: z.string().trim().max(800).optional(),
        nextTeachingFocus: z.string().trim().max(800).optional(),
      })
      .nullable()
      .optional(),
  })
  .strict();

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

const weeklyPdfQuerySchema = z.object({
  week: z
    .string()
    .regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/, 'Invalid week format. Expected YYYY-Www.')
    .optional(),
  tz: z.string().max(64).optional(),
});

progressRouter.get('/weekly-summary-pdf', pdfRateLimiter(), async (req, res, next) => {
  try {
    const { week: rawWeek, tz } = weeklyPdfQuerySchema.parse(req.query);
    const timeZone = tz || config.APP_TIMEZONE;
    const week = rawWeek ?? formatIsoWeek(new Date(), timeZone);
    const [overview, actor] = await Promise.all([
      progressReportService.getOverview(req.user!.sub, req.user!.role, '7d', { week, timeZone }),
      userRepo.findById(req.user!.sub),
    ]);

    const reports = await mapWithConcurrency(
      overview.learners,
      config.PDF_SUMMARY_CONCURRENCY,
      (l) =>
        progressReportService.getStudentReport(req.user!.sub, req.user!.role, l.studentId, '7d', {
          week,
          timeZone,
        }),
    );

    const pdfBytes = await generateEducatorWeeklySummaryPdf(overview, reports, {
      educatorName: actor?.fullName ?? req.user!.username,
    });
    const filename = `mindspark-weekly-summary-${week}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    next(err);
  }
});

progressRouter.get(
  '/students/:studentId/weekly-pdf',
  pdfRateLimiter(),
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { week: rawWeek, tz } = weeklyPdfQuerySchema.parse(req.query);
      const timeZone = tz || config.APP_TIMEZONE;
      const week = rawWeek ?? formatIsoWeek(new Date(), timeZone);

      const [report, actor] = await Promise.all([
        progressReportService.getStudentReport(
          req.user!.sub,
          req.user!.role,
          String(req.params.studentId),
          '7d',
          { week, timeZone },
        ),
        userRepo.findById(req.user!.sub),
      ]);

      const pdfBytes = await generateStudentWeeklyPdf(report, {
        educatorName: actor?.fullName ?? req.user!.username,
      });
      const slug = slugifyLearnerName(report.student.displayName);
      const filename = `mindspark-weekly-report-${slug}-${week}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      next(err);
    }
  },
);

progressRouter.get(
  '/students/:studentId',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { range, week, startDate, endDate, tz } = rangeQuerySchema.parse(req.query);
      const report = await progressReportService.getStudentReport(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        range,
        { week, startDate, endDate, timeZone: tz || config.APP_TIMEZONE },
      );
      res.json(report);
    } catch (err) {
      next(err);
    }
  },
);

const parentPdfQuerySchema = rangeQuerySchema.extend({
  lang: z.enum(['en', 'ms']).optional().default('en'),
});

progressRouter.get(
  '/students/:studentId/parent-pdf',
  pdfRateLimiter(),
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { range, week, startDate, endDate, tz, lang } = parentPdfQuerySchema.parse(req.query);
      const timeZone = tz || config.APP_TIMEZONE;
      const [report, actor] = await Promise.all([
        progressReportService.getStudentReport(
          req.user!.sub,
          req.user!.role,
          String(req.params.studentId),
          range,
          { week, startDate, endDate, timeZone },
        ),
        userRepo.findById(req.user!.sub),
      ]);
      const pdfBytes = await generateParentSummaryPdf(report, {
        educatorName: actor?.fullName ?? req.user!.username,
        lang,
      });
      const slug = slugifyLearnerName(report.student.displayName);
      const suffix = week ?? (startDate && endDate ? `${startDate}_to_${endDate}` : range);
      const filename = `mindspark-family-summary-${slug}-${suffix}-${lang}.pdf`;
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
  '/students/:studentId/report-settings',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = reportSharingSchema.parse(req.body);
      const actor = await userRepo.findById(req.user!.sub);
      await progressReportService.updateReportSharingPreferences(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        actor?.fullName ?? req.user!.username,
        input,
      );
      res.json({ updated: true });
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
