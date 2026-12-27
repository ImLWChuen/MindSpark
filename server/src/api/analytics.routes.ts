import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { config } from '@infra/configuration/index.js';
import {
  PrismaActivityRepository,
  PrismaStudentRepository,
} from '@data/repositories/prisma.repositories.js';
import { AnalyticsService } from '@service/analytics_service/index.js';
import { REPORT_RANGES } from '@shared/types/index.js';

const analyticsService = new AnalyticsService(
  new PrismaStudentRepository(),
  new PrismaActivityRepository(),
);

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
