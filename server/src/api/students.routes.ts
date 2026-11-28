import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import {
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProfileService } from '@service/profile_service/index.js';

const profileService = new ProfileService(
  new PrismaUserRepository(),
  new PrismaStudentRepository(),
);

const preferencesSchema = z.object({
  audioEnabled: z.boolean().optional(),
  animationEnabled: z.boolean().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  rewardsEnabled: z.boolean().optional(),
  celebrationSoundEnabled: z.boolean().optional(),
  visualHighContrast: z.boolean().optional(),
});

const createStudentSchema = z
  .object({
    displayName: z.string().min(1).max(80),
    ageGroup: z.string().max(20).optional(),
    avatarColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
    notes: z.string().max(500).optional(),
    preferences: preferencesSchema.optional(),
  })
  .strict(); // Rejects unexpected credential fields like email or password

const updateStudentSchema = z
  .object({
    displayName: z.string().min(1).max(80).optional(),
    ageGroup: z.string().max(20).optional(),
    avatarColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
    notes: z.string().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const studentsRouter = Router();

studentsRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// UC-02: List only assigned students (or all for Admin)
studentsRouter.get('/', async (req, res, next) => {
  try {
    const students = await profileService.listStudentsForUser(req.user!.sub, req.user!.role);
    res.json({ students });
  } catch (err) {
    next(err);
  }
});

// UC-02: Create student profile (no email/password; auto-assigned to creating educator)
studentsRouter.post('/', async (req, res, next) => {
  try {
    const input = createStudentSchema.parse(req.body);
    const student = await profileService.createStudent(req.user!.sub, req.user!.role, input);
    res.status(201).json({ student });
  } catch (err) {
    next(err);
  }
});

// UC-02: Get assigned student profile
studentsRouter.get('/:studentId', requireAssignedStudent('studentId'), async (req, res, next) => {
  try {
    const student = await profileService.getStudentById(
      req.user!.sub,
      String(req.params.studentId),
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

// UC-02: Update assigned student profile
studentsRouter.patch('/:studentId', requireAssignedStudent('studentId'), async (req, res, next) => {
  try {
    const input = updateStudentSchema.parse(req.body);
    const student = await profileService.updateStudent(
      req.user!.sub,
      String(req.params.studentId),
      input,
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

// UC-03: Preference Lookup contract
studentsRouter.get(
  '/:studentId/preferences',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const preferences = await profileService.getPreferences(String(req.params.studentId));
      res.json({ preferences });
    } catch (err) {
      next(err);
    }
  },
);

// UC-03: Configure Learning Preferences
studentsRouter.put(
  '/:studentId/preferences',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const prefs = preferencesSchema.parse(req.body);
      const preferences = await profileService.updatePreferences(
        req.user!.sub,
        String(req.params.studentId),
        prefs,
      );
      res.json({ preferences });
    } catch (err) {
      next(err);
    }
  },
);
