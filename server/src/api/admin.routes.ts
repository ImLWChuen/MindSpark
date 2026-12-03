import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireRole } from '@infra/authorization/index.js';
import {
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProfileService } from '@service/profile_service/index.js';

const profileService = new ProfileService(
  new PrismaUserRepository(),
  new PrismaStudentRepository(),
);

const createEducatorSchema = z.object({
  username: z.string().min(3).max(40),
  email: z.string().email(),
  fullName: z.string().min(2).max(100),
  password: z.string().min(6).max(100),
});

const updateEducatorSchema = z.object({
  email: z.string().email().optional(),
  fullName: z.string().min(2).max(100).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).max(100).optional(),
});

const permissionSchema = z.object({
  educatorId: z.string().min(1),
  studentId: z.string().min(1),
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

// UC-06: Manage Access Permissions
adminRouter.get('/students', async (_req, res, next) => {
  try {
    const students = await profileService.listAllStudents();
    res.json({ students });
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
