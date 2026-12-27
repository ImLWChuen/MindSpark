import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, uploadRateLimiter } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import {
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import { PrismaCatalogRepository } from '@data/repositories/classroom.repositories.js';
import { CurriculumOperationsService } from '@service/curriculum_service/index.js';
import { ValidationError } from '@infra/error_handling/index.js';
import { recordAudit } from '@infra/logging_audit/index.js';

const opsService = new CurriculumOperationsService(new PrismaStudentRepository());
const userRepo = new PrismaUserRepository();
const catalogRepo = new PrismaCatalogRepository();

const frameworkSchema = z
  .object({
    code: z.string().trim().min(2).max(40),
    name: z.string().trim().min(2).max(160),
    description: z.string().max(1000).optional(),
  })
  .strict();

const standardSchema = z
  .object({
    frameworkId: z.string().min(1),
    code: z.string().trim().min(2).max(40),
    domain: z.string().trim().min(2).max(80),
    skill: z.string().trim().min(2).max(120),
    description: z.string().trim().min(2).max(1000),
    recommendedTier: z.enum(['KINDERGARTEN', 'PRIMARY', 'TEEN']).optional(),
  })
  .strict();

const iepGoalSchema = z
  .object({
    standardId: z.string().min(1).optional(),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(2).max(1000),
    domain: z.string().trim().min(2).max(80).optional(),
    baselinePct: z.number().min(0).max(100).nullable().optional(),
    requiredIndependenceLevel: z
      .enum(['INDEPENDENT', 'VERBAL_PROMPT', 'PHYSICAL_GUIDANCE', 'FULL_ASSISTANCE'])
      .optional(),
    requiredIndependencePct: z.number().min(0).max(100).nullable().optional(),
    measurementMethod: z.string().trim().max(240).optional(),
    observationFrequency: z.string().trim().max(160).optional(),
    masteryCriterion: z.string().trim().max(320).optional(),
    minSessionsRequired: z.number().int().min(2).max(10).optional(),
    minObservationsRequired: z.number().int().min(0).max(10).optional(),
    targetMasteryPct: z.number().int().min(40).max(100).optional(),
    targetDate: z.string().datetime({ offset: true }).optional(),
    parentSharingApproved: z.boolean().optional(),
    instructionalChangeNote: z.string().trim().max(500).optional(),
  })
  .strict();

const updateIepGoalSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(2).max(1000).optional(),
    domain: z.string().trim().min(2).max(80).optional(),
    baselinePct: z.number().min(0).max(100).nullable().optional(),
    requiredIndependenceLevel: z
      .enum(['INDEPENDENT', 'VERBAL_PROMPT', 'PHYSICAL_GUIDANCE', 'FULL_ASSISTANCE'])
      .optional(),
    requiredIndependencePct: z.number().min(0).max(100).nullable().optional(),
    measurementMethod: z.string().trim().max(240).optional(),
    observationFrequency: z.string().trim().max(160).optional(),
    masteryCriterion: z.string().trim().max(320).optional(),
    minSessionsRequired: z.number().int().min(2).max(10).optional(),
    minObservationsRequired: z.number().int().min(0).max(10).optional(),
    manualStatus: z
      .enum([
        'NOT_STARTED',
        'INSUFFICIENT_DATA',
        'DEVELOPING',
        'MAKING_PROGRESS',
        'GOAL_ACHIEVED',
        'NEEDS_REVIEW',
      ])
      .nullable()
      .optional(),
    targetMasteryPct: z.number().int().min(40).max(100).optional(),
    targetDate: z.string().datetime({ offset: true }).nullable().optional(),
    status: z.enum(['ACTIVE', 'ACHIEVED', 'PAUSED', 'ARCHIVED']).optional(),
    parentSharingApproved: z.boolean().optional(),
    instructionalChangeNote: z.string().trim().max(500).optional(),
  })
  .strict();

const mapActivitySchema = z
  .object({
    activityId: z.string().min(1),
    standardId: z.string().min(1),
    iepGoalId: z.string().min(1).optional(),
  })
  .strict();

const createScheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    studentId: z.string().min(1).optional(),
    classroomGroup: z.string().trim().min(1).max(80).optional(),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
    items: z
      .array(
        z.object({
          activityId: z.string().min(1),
          difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
          sortOrder: z.number().int().min(0).max(3),
        }),
      )
      .min(1)
      .max(4),
  })
  .strict();

const updateScheduleItemSchema = z
  .object({
    status: z.enum(['UPCOMING', 'CURRENT', 'COMPLETED']),
  })
  .strict();

const uploadAssetSchema = z
  .object({
    activityId: z.string().min(1).optional(),
    studentId: z.string().min(1).optional(),
    assetType: z.enum(['PHOTO', 'VOICEOVER', 'AAC_SYMBOL']),
    title: z.string().trim().min(1).max(120),
    altText: z.string().trim().min(2).max(500),
    aacSymbolCode: z.string().trim().max(80).optional(),
    language: z.string().trim().max(20).optional().default('en-MY'),
    mimeType: z.string().trim().min(3).max(80),
    contentBase64: z.string().min(4).max(2_200_000),
  })
  .strict();

const schoolSettingSchema = z
  .object({
    schoolName: z.string().trim().min(2).max(160).optional(),
    programmeName: z.string().trim().min(2).max(160).optional(),
    masteredMinPct: z.number().int().min(60).max(100).optional(),
    developingMinPct: z.number().int().min(20).max(80).optional(),
    masteredMinSessions: z.number().int().min(1).max(10).optional(),
    bottleneckThresholdPct: z.number().int().min(10).max(90).optional(),
    groupAMinIndependentPct: z.number().int().min(70).max(100).optional(),
    groupBMinIndependentPct: z.number().int().min(30).max(85).optional(),
  })
  .strict();

export const curriculumRouter = Router();

// Short-lived signed URL download for private lesson assets (token-authenticated)
curriculumRouter.get('/assets/:assetId/content', async (req, res, next) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const content = await opsService.getSignedAssetContent(String(req.params.assetId), token);
    res.setHeader('Content-Type', content.mimeType);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(content.buffer);
  } catch (err) {
    next(err);
  }
});

curriculumRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// Frameworks & Standards
curriculumRouter.get('/frameworks', async (_req, res, next) => {
  try {
    const frameworks = await opsService.listFrameworks();
    res.json({ frameworks });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.post('/frameworks', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const input = frameworkSchema.parse(req.body);
    const framework = await opsService.createFramework(req.user!.sub, input);
    res.status(201).json({ framework });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.get('/standards', async (req, res, next) => {
  try {
    const frameworkId =
      typeof req.query.frameworkId === 'string' ? req.query.frameworkId : undefined;
    const standards = await opsService.listStandards(frameworkId);
    res.json({ standards });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.post('/standards', async (req, res, next) => {
  try {
    const input = standardSchema.parse(req.body);
    const standard = await opsService.createStandard(req.user!.sub, input);
    res.status(201).json({ standard });
  } catch (err) {
    next(err);
  }
});

// IEP / RPI Goals
curriculumRouter.get(
  '/students/:studentId/iep-goals',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const goals = await opsService.listIepGoals(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
      );
      res.json({ goals });
    } catch (err) {
      next(err);
    }
  },
);

curriculumRouter.post(
  '/students/:studentId/iep-goals',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = iepGoalSchema.parse(req.body);
      const goal = await opsService.createIepGoal(req.user!.sub, req.user!.role, {
        ...input,
        studentId: String(req.params.studentId),
      });
      res.status(201).json({ goal });
    } catch (err) {
      next(err);
    }
  },
);

curriculumRouter.patch(
  '/students/:studentId/iep-goals/:goalId',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const input = updateIepGoalSchema.parse(req.body);
      const actor = await userRepo.findById(req.user!.sub);
      const goal = await opsService.updateIepGoal(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        String(req.params.goalId),
        {
          ...input,
          educatorName: actor?.fullName ?? req.user!.username,
        },
      );
      res.json({ goal });
    } catch (err) {
      next(err);
    }
  },
);

// Activity-to-Standard Mappings
curriculumRouter.get('/activity-mappings', async (req, res, next) => {
  try {
    const activityId = typeof req.query.activityId === 'string' ? req.query.activityId : undefined;
    const mappings = await opsService.listActivityMappings(activityId);
    res.json({ mappings });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.post('/activity-mappings', async (req, res, next) => {
  try {
    const input = mapActivitySchema.parse(req.body);
    const mapping = await opsService.mapActivityStandard(req.user!.sub, input);
    res.status(201).json({ mapping });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.delete('/activity-mappings/:activityId/:standardId', async (req, res, next) => {
  try {
    await opsService.unmapActivityStandard(
      req.user!.sub,
      String(req.params.activityId),
      String(req.params.standardId),
    );
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Visual Schedules (1-4 modules, learner or classroom group)
curriculumRouter.get('/schedules', async (req, res, next) => {
  try {
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;
    const classroomGroup =
      typeof req.query.classroomGroup === 'string' ? req.query.classroomGroup : undefined;
    const scheduledDate =
      typeof req.query.scheduledDate === 'string' ? req.query.scheduledDate : undefined;
    const schedules = await opsService.listVisualSchedules(req.user!.sub, req.user!.role, {
      studentId,
      classroomGroup,
      scheduledDate,
    });
    res.json({ schedules });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.post('/schedules', async (req, res, next) => {
  try {
    const input = createScheduleSchema.parse(req.body);
    const schedule = await opsService.createVisualSchedule(req.user!.sub, req.user!.role, input);
    res.status(201).json({ schedule });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.patch('/schedules/items/:itemId', async (req, res, next) => {
  try {
    const { status } = updateScheduleItemSchema.parse(req.body);
    const schedule = await opsService.updateScheduleItemStatus(
      req.user!.sub,
      req.user!.role,
      String(req.params.itemId),
      status,
    );
    res.json({ schedule });
  } catch (err) {
    next(err);
  }
});

// Private Lesson Media / AAC Assets
curriculumRouter.get('/assets', async (req, res, next) => {
  try {
    const activityId = typeof req.query.activityId === 'string' ? req.query.activityId : undefined;
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;
    const assetType =
      req.query.assetType === 'PHOTO' ||
      req.query.assetType === 'VOICEOVER' ||
      req.query.assetType === 'AAC_SYMBOL'
        ? req.query.assetType
        : undefined;
    const assets = await opsService.listAssets(req.user!.sub, req.user!.role, {
      activityId,
      studentId,
      assetType,
    });
    res.json({ assets });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.post('/assets', uploadRateLimiter(), async (req, res, next) => {
  try {
    const input = uploadAssetSchema.parse(req.body);
    const asset = await opsService.uploadAsset(req.user!.sub, req.user!.role, input);
    res.status(201).json({ asset });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.delete('/assets/:assetId', async (req, res, next) => {
  try {
    await opsService.deleteAsset(req.user!.sub, req.user!.role, String(req.params.assetId));
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// DB-backed School & Threshold Settings
curriculumRouter.get('/school-settings', async (_req, res, next) => {
  try {
    const settings = await catalogRepo.getSchoolSetting();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

curriculumRouter.patch('/school-settings', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const patch = schoolSettingSchema.parse(req.body);
    const current = await catalogRepo.getSchoolSetting();
    const mergedGroupA = patch.groupAMinIndependentPct ?? current.groupAMinIndependentPct;
    const mergedGroupB = patch.groupBMinIndependentPct ?? current.groupBMinIndependentPct;
    const mergedMastered = patch.masteredMinPct ?? current.masteredMinPct;
    const mergedDeveloping = patch.developingMinPct ?? current.developingMinPct;

    if (mergedGroupB >= mergedGroupA) {
      throw new ValidationError(
        `groupBMinIndependentPct (${mergedGroupB}) must be strictly less than groupAMinIndependentPct (${mergedGroupA}).`,
      );
    }
    if (mergedDeveloping >= mergedMastered) {
      throw new ValidationError(
        `developingMinPct (${mergedDeveloping}) must be strictly less than masteredMinPct (${mergedMastered}).`,
      );
    }

    const settings = await catalogRepo.updateSchoolSetting(patch);
    await recordAudit({
      userId: req.user!.sub,
      action: 'UPDATE_SCHOOL_SETTINGS',
      resource: 'school_setting:default',
      details: JSON.stringify(patch),
    });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});
