import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@data/database_adapter/index.js';
import { ForbiddenError } from '@infra/error_handling/index.js';
import { requireAuth } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import {
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { ProfileService } from '@service/profile_service/index.js';
import {
  DEVELOPMENTAL_TIERS,
  getAgeTierValidationError,
  LEARNER_BACKGROUNDS,
  SENSORY_FONT_FAMILIES,
  SENSORY_INPUT_MODES,
  SENSORY_TONE_PROFILES,
  SENSORY_VISUAL_THEMES,
  type DevelopmentalTier,
} from '@shared/models/index.js';

const profileService = new ProfileService(
  new PrismaUserRepository(),
  new PrismaStudentRepository(),
);

const sensoryConfigSchema = z.object({
  schemaVersion: z.literal(1).optional().default(1),
  audio: z.object({
    narrationVol: z.number().min(0).max(100),
    sfxVol: z.number().min(0).max(100),
    bgmVol: z.number().min(0).max(100),
    toneProfile: z.enum(SENSORY_TONE_PROFILES as unknown as [string, ...string[]]),
  }),
  visual: z.object({
    theme: z.enum(SENSORY_VISUAL_THEMES as unknown as [string, ...string[]]),
    fontFamily: z.enum(SENSORY_FONT_FAMILIES as unknown as [string, ...string[]]),
    fontScale: z.number().min(1.0).max(2.0),
    reduceMotion: z.boolean(),
    focusMode: z.boolean(),
    homeBackground: z.enum(LEARNER_BACKGROUNDS as unknown as [string, ...string[]]).optional(),
    favoriteBuddy: z
      .string()
      .regex(/^[A-Z0-9_]{1,40}$/)
      .optional(),
    profileFrame: z
      .string()
      .regex(/^[a-z0-9]{1,20}$/)
      .optional(),
  }),
  motor: z.object({
    inputMode: z.enum(SENSORY_INPUT_MODES as unknown as [string, ...string[]]),
    tapDebounceMs: z.number().min(300).max(800),
  }),
});

const preferencesSchema = z.object({
  audioEnabled: z.boolean().optional(),
  animationEnabled: z.boolean().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  rewardsEnabled: z.boolean().optional(),
  celebrationSoundEnabled: z.boolean().optional(),
  visualHighContrast: z.boolean().optional(),
  sensoryConfig: sensoryConfigSchema.optional(),
  sensoryLocked: z.boolean().optional(),
  isLearnerInitiated: z.boolean().optional(),
  educatorOverride: z.boolean().optional(),
  reason: z.string().max(300).optional(),
});

const accommodationsSchema = z
  .object({
    spokenInstructions: z.boolean().optional(),
    visualPrompts: z.boolean().optional(),
    repeatInstructions: z.boolean().optional(),
    reducedAnswerChoices: z.boolean().optional(),
    additionalResponseTimeMs: z.number().int().min(0).max(30000).optional(),
    simplifiedWording: z.boolean().optional(),
    tapOnlyInteraction: z.boolean().optional(),
    optionalDragInteraction: z.boolean().optional(),
  })
  .strict();

const SAFE_AVATAR_DATA_URI_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const avatarValueSchema = z
  .string()
  .trim()
  .refine(
    (v) => v.length <= 12 || (v.length <= 1_500_000 && SAFE_AVATAR_DATA_URI_RE.test(v)),
    'Invalid profile picture format or size.',
  );

const POSITIVE_AGE_OR_RANGE_RE = /^([1-9]\d{0,2})(?:\s*[-–]\s*([1-9]\d{0,2}))?$/;

const studentAgeSchema = z
  .string()
  .trim()
  .max(20)
  .refine((v) => {
    if (v === '') return true;
    const match = POSITIVE_AGE_OR_RANGE_RE.exec(v);
    if (!match) return false;
    const first = Number(match[1]);
    const second = match[2] ? Number(match[2]) : first;
    return first >= 1 && second >= first && second <= 120;
  }, 'Age must be a positive whole number greater than 0.')
  .optional();

const createStudentSchema = z
  .object({
    displayName: z.string().min(1).max(80),
    ageGroup: studentAgeSchema,
    developmentalTier: z.enum(DEVELOPMENTAL_TIERS as unknown as [string, ...string[]]).optional(),
    schoolLevel: z.string().max(40).optional(),
    audioCuesRequired: z.boolean().optional(),
    accommodations: accommodationsSchema.optional(),
    classroomGroup: z.string().max(80).optional(),
    avatarEmoji: avatarValueSchema.optional(),
    avatarColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
    notes: z.string().max(500).optional(),
    preferences: preferencesSchema.optional(),
  })
  .strict() // Rejects unexpected credential fields like email or password
  .superRefine((data, ctx) => {
    const tierError = getAgeTierValidationError(
      data.ageGroup,
      data.developmentalTier as DevelopmentalTier | undefined,
    );
    if (tierError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['developmentalTier'],
        message: tierError,
      });
    }
  });

const updateStudentSchema = z
  .object({
    displayName: z.string().min(1).max(80).optional(),
    ageGroup: studentAgeSchema,
    developmentalTier: z.enum(DEVELOPMENTAL_TIERS as unknown as [string, ...string[]]).optional(),
    tierOverrideReason: z.string().max(300).optional(),
    schoolLevel: z.string().max(40).nullable().optional(),
    audioCuesRequired: z.boolean().optional(),
    accommodations: accommodationsSchema.optional(),
    classroomGroup: z.string().max(80).nullable().optional(),
    avatarEmoji: avatarValueSchema.nullable().optional(),
    avatarColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
    notes: z.string().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const tierError = getAgeTierValidationError(
      data.ageGroup,
      data.developmentalTier as DevelopmentalTier | undefined,
    );
    if (tierError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['developmentalTier'],
        message: tierError,
      });
    }
  });

const quickAccessConfigSchema = z
  .object({
    quickPin: z.string().min(2).max(32).optional(),
    quickPinType: z.enum(['EMOJI_PIN', 'NUMERIC_PIN', 'USERNAME_PIN']).optional(),
    learnerUsername: z.string().max(40).optional(),
    issueQrToken: z.boolean().optional(),
  })
  .strict();

const quickEntryVerifySchema = z
  .object({
    studentId: z.string().min(1).optional(),
    learnerUsername: z.string().min(1).max(40).optional(),
    quickPin: z.string().min(2).max(32).optional(),
    qrToken: z.string().min(16).max(128).optional(),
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

// UC-02: Create student profile (Admin only; no email/password)
studentsRouter.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const input = createStudentSchema.parse(req.body);
    if (typeof input.avatarEmoji === 'string' && input.avatarEmoji.startsWith('data:image/')) {
      throw new ForbiddenError('Guardian photo-consent is required to upload a learner avatar.');
    }
    const student = await profileService.createStudent(
      req.user!.sub,
      req.user!.role,
      input as Parameters<ProfileService['createStudent']>[2],
    );
    res.status(201).json({ student });
  } catch (err) {
    next(err);
  }
});

// Learner quick-entry verification on an educator-authenticated classroom tablet (Emoji PIN, 4-digit PIN, Username+PIN, or Teacher QR)
studentsRouter.post('/quick-entry/verify', async (req, res, next) => {
  try {
    const input = quickEntryVerifySchema.parse(req.body);
    const student = await profileService.verifyLearnerQuickEntry(
      req.user!.sub,
      req.user!.role,
      input,
    );
    res.json({ student });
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
    if (typeof input.avatarEmoji === 'string' && input.avatarEmoji.startsWith('data:image/')) {
      const existing = await prisma.student.findUnique({
        where: { id: String(req.params.studentId) },
        select: { consentPhotoUsage: true, avatarEmoji: true },
      });
      const isNewPhotoUpload = input.avatarEmoji !== existing?.avatarEmoji;
      if (isNewPhotoUpload && !existing?.consentPhotoUsage)
        throw new ForbiddenError('Guardian photo-consent is required to upload a learner avatar.');
    }
    const student = await profileService.updateStudent(
      req.user!.sub,
      String(req.params.studentId),
      input as Parameters<ProfileService['updateStudent']>[2],
    );
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

studentsRouter.get(
  '/:studentId/tier-history',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const history = await profileService.listStudentTierHistory(String(req.params.studentId));
      res.json({ history });
    } catch (err) {
      next(err);
    }
  },
);

studentsRouter.get(
  '/:studentId/sensory-history',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const history = await profileService.listSensoryAuditHistory(String(req.params.studentId));
      res.json({ history });
    } catch (err) {
      next(err);
    }
  },
);

studentsRouter.put(
  '/:studentId/quick-access',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = quickAccessConfigSchema.parse(req.body);
      const result = await profileService.configureLearnerQuickAccess(
        req.user!.sub,
        String(req.params.studentId),
        input,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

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

// UC-03: Configure Learning Preferences & Sensory Profile
studentsRouter.put(
  '/:studentId/preferences',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const parsed = preferencesSchema.parse(req.body);
      const { isLearnerInitiated, educatorOverride, reason, ...prefs } = parsed;
      const preferences = await profileService.updatePreferences(
        req.user!.sub,
        String(req.params.studentId),
        prefs as Parameters<ProfileService['updatePreferences']>[2],
        { isLearnerInitiated, educatorOverride, reason },
      );
      res.json({ preferences });
    } catch (err) {
      next(err);
    }
  },
);
