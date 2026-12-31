import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import { APP_LIMITS } from '@infra/configuration/index.js';
import {
  PrismaAuditLogRepository,
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProfileService } from '@service/profile_service/index.js';

const auditLogRepo = new PrismaAuditLogRepository();
const profileService = new ProfileService(
  new PrismaUserRepository(),
  new PrismaStudentRepository(),
);

const createEducatorSchema = z
  .object({
    email: z.string().trim().email(),
    fullName: z.string().trim().min(2).max(100),
    password: z.string().min(6).max(100),
  })
  .strict();

const updateEducatorSchema = z
  .object({
    email: z.string().trim().email().optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(6).max(100).optional(),
  })
  .strict();

const permissionSchema = z
  .object({
    educatorId: z.string().trim().min(1),
    studentId: z.string().trim().min(1),
  })
  .strict();

const auditLogQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(APP_LIMITS.MAX_AUDIT_LOG_LIMIT)
    .optional()
    .default(APP_LIMITS.DEFAULT_AUDIT_LOG_LIMIT),
  action: z.string().trim().max(80).optional(),
  q: z.string().trim().max(APP_LIMITS.MAX_SEARCH_QUERY_LENGTH).optional(),
});

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

// UC-05: Manage Educator Accounts
adminRouter.get('/educators', async (_req, res, next) => {
  try {
    const educators = await profileService.listEducators();
    res.json({ educators });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/educators', async (req, res, next) => {
  try {
    const input = createEducatorSchema.parse(req.body);
    const educator = await profileService.createEducator(req.user!.sub, input);
    res.status(201).json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/educators/:educatorId', async (req, res, next) => {
  try {
    const input = updateEducatorSchema.parse(req.body);
    const educator = await profileService.updateEducator(
      req.user!.sub,
      String(req.params.educatorId),
      input,
    );
    res.json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/educators/:educatorId/approve', async (req, res, next) => {
  try {
    const educator = await profileService.approveEducator(
      req.user!.sub,
      String(req.params.educatorId),
    );
    res.json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/educators/:educatorId/reject', async (req, res, next) => {
  try {
    const educator = await profileService.rejectEducator(
      req.user!.sub,
      String(req.params.educatorId),
    );
    res.json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/educators/:educatorId/revoke', async (req, res, next) => {
  try {
    const educator = await profileService.revokeEducator(
      req.user!.sub,
      String(req.params.educatorId),
    );
    res.json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/educators/:educatorId/restore', async (req, res, next) => {
  try {
    const educator = await profileService.restoreEducator(
      req.user!.sub,
      String(req.params.educatorId),
    );
    res.json({ educator });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/educators/:educatorId', async (req, res, next) => {
  try {
    const educatorId = String(req.params.educatorId);
    await profileService.deleteEducatorPermanently(req.user!.sub, educatorId);
    res.json({ deleted: true, educatorId });
  } catch (err) {
    next(err);
  }
});

// UC-06: Manage Access Permissions
adminRouter.get('/students', async (_req, res, next) => {
  try {
    const students = await profileService.listAllStudents();
    res.json({ students });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/students/:studentId/revoke', async (req, res, next) => {
  try {
    const student = await profileService.revokeStudentAccess(
      req.user!.sub,
      String(req.params.studentId),
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/students/:studentId/restore', async (req, res, next) => {
  try {
    const student = await profileService.restoreStudentAccess(
      req.user!.sub,
      String(req.params.studentId),
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/students/:studentId', async (req, res, next) => {
  try {
    const studentId = String(req.params.studentId);
    await profileService.deleteStudentPermanently(req.user!.sub, studentId);
    res.json({ deleted: true, studentId });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/students/:studentId/permissions/revoke-all', async (req, res, next) => {
  try {
    const student = await profileService.revokeAllEducatorsFromStudent(
      req.user!.sub,
      String(req.params.studentId),
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/permissions/assign', async (req, res, next) => {
  try {
    const { educatorId, studentId } = permissionSchema.parse(req.body);
    await profileService.assignStudentToEducator(req.user!.sub, educatorId, studentId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/permissions/unassign', async (req, res, next) => {
  try {
    const { educatorId, studentId } = permissionSchema.parse(req.body);
    await profileService.unassignStudentFromEducator(req.user!.sub, educatorId, studentId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Operational Compliance: Recent Audit Trail (ADMIN-only)
adminRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const { limit, action, q } = auditLogQuerySchema.parse(req.query);
    const result = await auditLogRepo.listRecent({ limit, action, query: q });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
