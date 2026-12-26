import { Router } from 'express';
import { z } from 'zod';
import { pdfRateLimiter, requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { config } from '@infra/configuration/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import {
  PrismaActivityRepository,
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { AnalyticsService } from '@service/analytics_service/index.js';
import {
  generateCohortTeachingPdf,
  generateIndividualTwoPagePdf,
} from '@service/progress_service/productionPdfGenerator.js';
import { REPORT_RANGES } from '@shared/types/index.js';
import { formatIsoWeek, slugifyLearnerName } from '@shared/utils/reportWindow.js';

const analyticsService = new AnalyticsService(
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
);
const userRepo = new PrismaUserRepository();

const analyticsQuerySchema = z.object({
  range: z
    .enum(REPORT_RANGES as unknown as [string, ...string[]])
    .optional()
    .default('30d')
    .transform((v) => v as (typeof REPORT_RANGES)[number]),
  week: z
    .string()
    .regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/)
    .optional(),
  tz: z.string().max(64).optional(),
});

const cohortPdfQuerySchema = analyticsQuerySchema.extend({
  groupAMin: z.coerce.number().int().min(70).max(100).optional(),
  groupBMin: z.coerce.number().int().min(30).max(85).optional(),
});

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// View B — Curriculum & Progress Analytics (Skill Mastery Heatmap + Pacing + Top 3 Bottlenecks)
analyticsRouter.get('/curriculum', async (req, res, next) => {
  try {
    const { range, week, tz } = analyticsQuerySchema.parse(req.query);
    const data = await analyticsService.getCurriculumAnalytics(req.user!.sub, req.user!.role, {
      range,
      week,
      timeZone: tz || config.APP_TIMEZONE,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// View C — Behavioral & Sensory Telemetry
analyticsRouter.get('/behavioral', async (req, res, next) => {
  try {
    const { range, week, tz } = analyticsQuerySchema.parse(req.query);
    const data = await analyticsService.getBehavioralTelemetry(req.user!.sub, req.user!.role, {
      range,
      week,
      timeZone: tz || config.APP_TIMEZONE,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Report A — Individual Learner Progress Report (EXACTLY 2 A4 pages)
analyticsRouter.get(
  '/students/:studentId/report-a-pdf',
  pdfRateLimiter(),
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const { range, week, tz } = analyticsQuerySchema.parse(req.query);
      const timeZone = tz || config.APP_TIMEZONE;
      const actor = await userRepo.findById(req.user!.sub);
      const reportData = await analyticsService.buildIndividualTwoPageReportData(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        actor?.fullName ?? req.user!.username,
        { range, week, timeZone },
      );

      const pdfBytes = await generateIndividualTwoPagePdf(reportData);
      const slug = slugifyLearnerName(reportData.displayName);
      const periodSuffix = week ?? range;
      const filename = `mindspark-individual-report-${slug}-${periodSuffix}.pdf`;

      await recordAudit({
        userId: req.user!.sub,
        action: 'EXPORT_INDIVIDUAL_REPORT_PDF',
        resource: `student:${reportData.studentId}`,
        details: `Exported 2-page individual report (${periodSuffix})`,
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

// Report B — Class / Cohort Teaching Report PDF
analyticsRouter.get('/cohort/report-b-pdf', pdfRateLimiter(), async (req, res, next) => {
  try {
    const { range, week, tz, groupAMin, groupBMin } = cohortPdfQuerySchema.parse(req.query);
    const timeZone = tz || config.APP_TIMEZONE;
    const actor = await userRepo.findById(req.user!.sub);

    const reportData = await analyticsService.buildCohortTeachingReportData(
      req.user!.sub,
      req.user!.role,
      actor?.fullName ?? req.user!.username,
      {
        range,
        week,
        timeZone,
        thresholds: {
          ...(groupAMin !== undefined ? { groupAMinIndependentPct: groupAMin } : {}),
          ...(groupBMin !== undefined ? { groupBMinIndependentPct: groupBMin } : {}),
        },
      },
    );

    const pdfBytes = await generateCohortTeachingPdf(reportData);
    const periodSuffix = week ?? formatIsoWeek(new Date(), timeZone);
    const filename = `mindspark-cohort-report-${periodSuffix}.pdf`;

    await recordAudit({
      userId: req.user!.sub,
      action: 'EXPORT_COHORT_REPORT_PDF',
      resource: 'cohort:assigned',
      details: `Exported cohort teaching report (${reportData.totalEnrolledLearners} learners, ${periodSuffix})`,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    next(err);
  }
});
