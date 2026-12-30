import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@data/database_adapter/index.js';
import { invalidateLearnerAccessCache, requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { config } from '@infra/configuration/index.js';
import { ValidationError } from '@infra/error_handling/index.js';
import { REPORT_RANGES } from '@shared/types/index.js';
import { resolveReportWindow } from '@shared/utils/reportWindow.js';

const sourceBreakdownQuerySchema = z.object({
  range: z
    .enum(REPORT_RANGES as unknown as [string, ...string[]])
    .optional()
    .transform((v) => v as (typeof REPORT_RANGES)[number] | undefined),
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

const noteSchema = z
  .object({
    message: z.string().trim().min(1).max(320),
    authorName: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

const consentSchema = z
  .object({
    consentPhotoUsage: z.boolean().optional(),
    consentHomePractice: z.boolean().optional(),
    consentDataSharing: z.boolean().optional(),
  })
  .strict();

function averageAccuracy(rows: Array<{ accuracy: number }>): number {
  if (rows.length === 0) return 0;
  const sum = rows.reduce((acc, r) => acc + r.accuracy, 0);
  return Math.round((sum / rows.length) * 100) / 100;
}

export const cbrRouter = Router();

cbrRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// Classroom vs. Home practice breakdown (honest IEP mastery separation)
cbrRouter.get(
  '/students/:studentId/source-breakdown',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const { range, week, startDate, endDate, tz } = sourceBreakdownQuerySchema.parse(req.query);
      let startedAtFilter: { gte?: Date; lt?: Date } | undefined;
      if (range || week || startDate || endDate) {
        try {
          const window = resolveReportWindow({
            range: range ?? '30d',
            week,
            startDate,
            endDate,
            timeZone: tz || config.APP_TIMEZONE,
          });
          if (window.start || window.end) {
            startedAtFilter = {
              ...(window.start ? { gte: window.start } : {}),
              ...(window.end ? { lt: window.end } : {}),
            };
          }
        } catch (err) {
          throw new ValidationError(
            err instanceof Error ? err.message : 'Invalid reporting period.',
          );
        }
      }
      const attempts = await prisma.attempt.findMany({
        where: {
          studentId,
          status: 'COMPLETED',
          ...(startedAtFilter ? { startedAt: startedAtFilter } : {}),
        },
        select: { source: true, accuracy: true, completedAt: true },
        orderBy: { completedAt: 'desc' },
      });

      const classroomRows = attempts.filter((a) => a.source === 'CLASSROOM');
      const homeRows = attempts.filter((a) => a.source === 'HOME');

      res.json({
        classroom: {
          count: classroomRows.length,
          averageAccuracy: averageAccuracy(classroomRows),
          lastAt: classroomRows[0]?.completedAt?.toISOString() ?? null,
        },
        home: {
          count: homeRows.length,
          averageAccuracy: averageAccuracy(homeRows),
          lastAt: homeRows[0]?.completedAt?.toISOString() ?? null,
        },
        combined: {
          count: attempts.length,
          averageAccuracy: averageAccuracy(attempts),
          lastAt: attempts[0]?.completedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// Caregiver / parent notes from home
cbrRouter.get(
  '/students/:studentId/caregiver-notes',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const notes = await prisma.caregiverNote.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      res.json({
        notes: notes.map((n) => ({
          id: n.id,
          studentId: n.studentId,
          authorName: n.authorName,
          message: n.message,
          createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

cbrRouter.post(
  '/students/:studentId/caregiver-notes',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const input = noteSchema.parse(req.body);
      const created = await prisma.caregiverNote.create({
        data: {
          studentId,
          authorName: input.authorName ?? 'Parent / Caregiver',
          message: input.message,
        },
      });
      res.status(201).json({
        note: {
          id: created.id,
          studentId: created.studentId,
          authorName: created.authorName,
          message: created.message,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// Educator shift handover notes
cbrRouter.get(
  '/students/:studentId/handover-notes',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const notes = await prisma.shiftHandoverNote.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: { educator: { select: { fullName: true, staffTitle: true } } },
      });
      res.json({
        notes: notes.map((n) => ({
          id: n.id,
          studentId: n.studentId,
          educatorId: n.educatorId,
          educatorName: n.educator.fullName,
          staffTitle: n.educator.staffTitle,
          message: n.message,
          createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

cbrRouter.post(
  '/students/:studentId/handover-notes',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const input = noteSchema.parse(req.body);
      const created = await prisma.shiftHandoverNote.create({
        data: {
          studentId,
          educatorId: req.user!.sub,
          message: input.message,
        },
        include: { educator: { select: { fullName: true, staffTitle: true } } },
      });
      res.status(201).json({
        note: {
          id: created.id,
          studentId: created.studentId,
          educatorId: created.educatorId,
          educatorName: created.educator.fullName,
          staffTitle: created.educator.staffTitle,
          message: created.message,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// Guardian PDPA digital consent flags
cbrRouter.get(
  '/students/:studentId/consent',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: {
          consentPhotoUsage: true,
          consentHomePractice: true,
          consentDataSharing: true,
          consentSignedAt: true,
        },
      });
      res.json({
        consent: {
          consentPhotoUsage: Boolean(student?.consentPhotoUsage),
          consentHomePractice: Boolean(student?.consentHomePractice),
          consentDataSharing: Boolean(student?.consentDataSharing),
          consentSignedAt: student?.consentSignedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

cbrRouter.patch(
  '/students/:studentId/consent',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      const input = consentSchema.parse(req.body);
      const updated = await prisma.student.update({
        where: { id: studentId },
        data: {
          ...input,
          consentSignedAt: new Date(),
        },
        select: {
          consentPhotoUsage: true,
          consentHomePractice: true,
          consentDataSharing: true,
          consentSignedAt: true,
        },
      });
      invalidateLearnerAccessCache(studentId);
      res.json({
        consent: {
          consentPhotoUsage: updated.consentPhotoUsage,
          consentHomePractice: updated.consentHomePractice,
          consentDataSharing: updated.consentDataSharing,
          consentSignedAt: updated.consentSignedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
