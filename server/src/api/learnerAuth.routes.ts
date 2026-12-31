import { Router, type Response } from 'express';
import { z } from 'zod';
import { prisma } from '@data/database_adapter/index.js';
import {
  PrismaActivityRepository,
  PrismaAssignmentRepository,
  PrismaStudentRepository,
  PrismaUserRepository,
} from '@data/repositories/prisma.repositories.js';
import {
  PrismaAttemptRepository,
  PrismaSessionRepository,
} from '@data/repositories/learning.repositories.js';
import { PrismaTelemetryRepository } from '@data/repositories/telemetry.repositories.js';
import {
  loginRateLimiter,
  requireLearnerAuth,
  sha256Token,
  signLearnerAccessToken,
  signLearnerRefreshToken,
  telemetryRateLimiter,
  verifyLearnerRefreshToken,
  verifyPassword,
} from '@infra/authentication/index.js';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@infra/error_handling/index.js';
import { setServerTiming } from '@infra/monitoring/serverTiming.js';
import { recordAudit } from '@infra/logging_audit/index.js';
import { ClassroomService } from '@service/classroom_service/index.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { LearningEngineService } from '@service/learning_engine/index.js';
import { ProfileService } from '@service/profile_service/index.js';
import { MAX_TELEMETRY_BATCH_SIZE, TelemetryService } from '@service/telemetry_service/index.js';
import {
  LEARNER_BACKGROUNDS,
  LEARNING_EVENT_TYPES,
  SENSORY_FONT_FAMILIES,
  SENSORY_INPUT_MODES,
  SENSORY_TONE_PROFILES,
  SENSORY_VISUAL_THEMES,
  type LearningEventInput,
  type Student,
} from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';

const studentRepo = new PrismaStudentRepository();
const activityRepo = new PrismaActivityRepository();
const assignmentRepo = new PrismaAssignmentRepository();
const profileService = new ProfileService(new PrismaUserRepository(), studentRepo);
const classroomService = new ClassroomService(studentRepo);
const telemetryService = new TelemetryService(new PrismaTelemetryRepository(), studentRepo);
const learningEngineService = new LearningEngineService(
  new PrismaSessionRepository(),
  new PrismaAttemptRepository(),
  studentRepo,
  activityRepo,
  assignmentRepo,
);

const learnerLoginSchema = z
  .object({
    learnerUsername: z.string().trim().min(1).max(40).optional(),
    quickPin: z.string().trim().min(2).max(32).optional(),
    qrToken: z.string().trim().min(16).max(128).optional(),
  })
  .strict()
  .refine(
    (d) => Boolean(d.qrToken || (d.learnerUsername && d.quickPin)),
    'Please enter your learner username and PIN, or scan your teacher QR code.',
  );

const refreshSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .strict();

const startSessionSchema = z
  .object({
    studentId: z.string().min(1).optional(),
    deviceId: z.string().min(1).max(120).optional().default('web-client'),
    source: z.enum(['HOME', 'CLASSROOM']).optional().default('HOME'),
  })
  .strict();

const responseSchema = z
  .object({
    id: z.string().optional(),
    questionId: z.string().min(1),
    selectedOptionId: z.string().min(1),
    isCorrect: z.boolean(),
    retryCount: z.number().int().min(0),
    responseTimeMs: z.number().int().min(0),
    assistanceType: z.enum(['INDEPENDENT', 'HINT_ASSISTED', 'GUIDED']).optional(),
    hintUsed: z.boolean().optional(),
    answeredAt: z.string().datetime(),
  })
  .strict();

const submitAttemptSchema = z
  .object({
    clientId: z.string().min(1, 'clientId is required.'),
    sessionId: z.string().min(1).optional(),
    assignmentId: z.string().min(1).optional(),
    studentId: z.string().min(1, 'studentId is required.'),
    activityId: z.string().min(1, 'activityId is required.'),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
    status: z.enum(['COMPLETED', 'INCOMPLETE']),
    responses: z.array(responseSchema),
    startedAt: z.string().datetime(),
    completedAt: z.string().datetime(),
    source: z.enum(['HOME', 'CLASSROOM']).optional().default('HOME'),
  })
  .strict();

const awardRewardSchema = z
  .object({
    studentId: z.string().min(1, 'studentId is required.'),
    attemptId: z.string().min(1).optional(),
    clientId: z.string().min(1).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.attemptId || data.clientId), {
    message: 'Either attemptId or clientId must be provided.',
  });

const selectTargetSchema = z
  .object({
    catalogItemId: z.string().min(1, 'catalogItemId is required.'),
  })
  .strict();

function sendTimedLearnerJson(
  res: Response,
  payload: unknown,
  queryStarted: number,
  details?: Record<string, number>,
): void {
  const queryMs = performance.now() - queryStarted;
  const serializationStarted = performance.now();
  const body = JSON.stringify(payload);
  setServerTiming(res, {
    authMs: Number(res.locals.learnerAuthMs ?? 0),
    queryMs,
    serializeMs: performance.now() - serializationStarted,
    details,
  });
  res.type('application/json').send(body);
}

const learnerSensoryConfigSchema = z.object({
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

const learnerPreferencesSchema = z
  .object({
    audioEnabled: z.boolean().optional(),
    animationEnabled: z.boolean().optional(),
    celebrationSoundEnabled: z.boolean().optional(),
    visualHighContrast: z.boolean().optional(),
    sensoryConfig: learnerSensoryConfigSchema.optional(),
  })
  .strict();

function toSafeLearnerProfile(student: Student): Student {
  return {
    ...student,
    // Strip educator-only internal notes before sending to a learner device
    notes: undefined,
  };
}

async function resolveOwningStaffActor(
  studentId: string,
): Promise<{ actorId: string; actorRole: 'ADMIN' | 'EDUCATOR' }> {
  const assigned = await prisma.educatorStudentAccess.findFirst({
    where: { studentId },
    select: { educatorId: true },
    orderBy: { assignedAt: 'asc' },
  });
  if (assigned?.educatorId) {
    return { actorId: assigned.educatorId, actorRole: 'EDUCATOR' };
  }
  const admin = await prisma.user.findFirst({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!admin) {
    throw new NotFoundError('No active educator account is available for this learner.');
  }
  return { actorId: admin.id, actorRole: 'ADMIN' };
}

function assertMatchesLearner(reqLearnerId: string, targetStudentId: string | undefined): void {
  if (!targetStudentId || targetStudentId !== reqLearnerId) {
    throw new ForbiddenError('Learners can only access their own data.');
  }
}

export const learnerAuthRouter = Router();

// --- Public Learner Login / Refresh / Logout (never lists full roster) ---

learnerAuthRouter.post('/login', loginRateLimiter(), async (req, res, next) => {
  try {
    const input = learnerLoginSchema.parse(req.body);
    let studentId: string | null = null;

    if (input.qrToken) {
      const hash = sha256Token(input.qrToken);
      const row = await prisma.student.findUnique({
        where: { qrLoginTokenHash: hash },
        select: { id: true, isActive: true, consentHomePractice: true },
      });
      if (!row || !row.isActive) {
        throw new UnauthorizedError('This QR sign-in code is invalid or no longer active.');
      }
      if (!row.consentHomePractice)
        throw new ForbiddenError('Guardian consent for home practice is required.');
      studentId = row.id;
    } else if (input.learnerUsername && input.quickPin) {
      const row = await prisma.student.findUnique({
        where: { learnerUsername: input.learnerUsername.toLowerCase() },
        select: { id: true, isActive: true, quickPinHash: true, consentHomePractice: true },
      });
      if (!row || !row.isActive || !row.quickPinHash) {
        throw new UnauthorizedError('Incorrect username or PIN.');
      }
      const valid = await verifyPassword(input.quickPin, row.quickPinHash);
      if (!valid) {
        throw new UnauthorizedError('Incorrect username or PIN.');
      }
      if (!row.consentHomePractice)
        throw new ForbiddenError('Guardian consent for home practice is required.');
      studentId = row.id;
    }

    if (!studentId) {
      throw new UnauthorizedError('Incorrect username or PIN.');
    }

    const student = await studentRepo.findById(studentId);
    if (!student || !student.isActive) {
      throw new UnauthorizedError('Learner account is not active.');
    }

    const token = signLearnerAccessToken(student.id);
    const refreshToken = signLearnerRefreshToken(student.id);

    await recordAudit({
      userId: undefined,
      action: 'LEARNER_HOME_LOGIN',
      resource: `STUDENT:${student.id}`,
      details: `Learner signed in via ${input.qrToken ? 'QR' : 'USERNAME_PIN'} (source=HOME)`,
    });

    res.json({
      token,
      refreshToken,
      student: toSafeLearnerProfile(student),
    });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/refresh', loginRateLimiter(), async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const payload = verifyLearnerRefreshToken(refreshToken);
    const [student, eligibility] = await Promise.all([
      studentRepo.findById(payload.sub),
      prisma.student.findUnique({
        where: { id: payload.sub },
        select: { isActive: true, consentHomePractice: true },
      }),
    ]);
    if (!student || !student.isActive || !eligibility?.isActive) {
      throw new UnauthorizedError('Learner account is not active.');
    }
    if (!eligibility.consentHomePractice) {
      throw new ForbiddenError('Home practice consent is required to continue.');
    }
    const token = signLearnerAccessToken(student.id);
    res.json({
      token,
      student: toSafeLearnerProfile(student),
    });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/logout', (_req, res) => {
  res.json({ ok: true });
});

// --- Strictly Scoped Authenticated Learner Routes ---

learnerAuthRouter.use('/me', (req, res, next) => {
  const started = performance.now();
  void requireLearnerAuth(req, res, (err?: unknown) => {
    res.locals.learnerAuthMs = performance.now() - started;
    next(err);
  });
});

learnerAuthRouter.get('/me', async (req, res, next) => {
  try {
    const student = await studentRepo.findById(req.learnerId!);
    if (!student || !student.isActive) {
      throw new UnauthorizedError('Learner account is not active.');
    }
    res.json({ student: toSafeLearnerProfile(student) });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.get('/me/assignments', async (req, res, next) => {
  const queryStarted = performance.now();
  try {
    const learnerId = req.learnerId!;
    const hydrated = await assignmentRepo.listHydratedByStudent(learnerId);
    const assignments = hydrated.flatMap(({ assignment, activity }) =>
      activity ? [{ ...assignment, activity }] : [],
    );
    sendTimedLearnerJson(res, { assignments }, queryStarted, {
      courses_assignments: performance.now() - queryStarted,
    });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.get('/me/rewards/summary', async (req, res, next) => {
  const queryStarted = performance.now();
  try {
    const learnerId = req.learnerId!;
    const summary = await feedbackService.getOwnLearnerRewardSummary(learnerId);
    sendTimedLearnerJson(res, { summary }, queryStarted, {
      reward_summary: performance.now() - queryStarted,
    });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.put('/me/rewards/target', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const { catalogItemId } = selectTargetSchema.parse(req.body);
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const goal = await feedbackService.selectActiveRewardTarget(
      actorId,
      actorRole,
      learnerId,
      catalogItemId,
    );
    res.json({ goal });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/rewards/award', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const input = awardRewardSchema.parse(req.body);
    assertMatchesLearner(learnerId, input.studentId);
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const outcome = await feedbackService.awardForCompletedAttempt(actorId, actorRole, input);
    res.status(outcome.alreadyAwarded ? 200 : 201).json(outcome);
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/sessions', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const input = startSessionSchema.parse(req.body);
    if (input.studentId) {
      assertMatchesLearner(learnerId, input.studentId);
    }
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const sourcePrefix = input.source === 'HOME' ? 'home:' : 'classroom:';
    const taggedDeviceId =
      input.deviceId.startsWith('home:') || input.deviceId.startsWith('classroom:')
        ? input.deviceId
        : `${sourcePrefix}${input.deviceId}`;
    const session = await learningEngineService.startSession(actorId, actorRole, {
      studentId: learnerId,
      deviceId: taggedDeviceId,
      source: input.source,
    });
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.patch('/me/sessions/:sessionId/end', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const sessionRow = await prisma.session.findUnique({
      where: { id: String(req.params.sessionId) },
      select: { studentId: true },
    });
    if (!sessionRow) {
      throw new NotFoundError('Learning session not found.');
    }
    assertMatchesLearner(learnerId, sessionRow.studentId);
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const session = await learningEngineService.endSession(
      actorId,
      actorRole,
      String(req.params.sessionId),
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.get('/me/attempts', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const attempts = await learningEngineService.listStudentAttempts(actorId, actorRole, learnerId);
    res.json({ attempts });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/attempts', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const input = submitAttemptSchema.parse(req.body);
    assertMatchesLearner(learnerId, input.studentId);
    const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
    const result = await learningEngineService.submitAttempt(actorId, actorRole, {
      ...input,
      // Always force HOME server-side on the learner channel to prevent spoofing
      source: 'HOME',
    });
    if (!result.duplicate) {
      await recordAudit({
        userId: undefined,
        action: 'LEARNER_ATTEMPT_SOURCE',
        resource: `attempt:${result.attempt.id}`,
        details: `source=HOME studentId=${learnerId} activityId=${input.activityId}`,
      });
    }
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.patch('/me/preferences', async (req, res, next) => {
  try {
    const learnerId = req.learnerId!;
    const currentStudent = await studentRepo.findById(learnerId);
    if (!currentStudent || !currentStudent.isActive) {
      throw new UnauthorizedError('Learner account is not active.');
    }
    if (currentStudent.preferences.sensoryLocked) {
      throw new ForbiddenError('Sensory preferences are locked by your teacher.');
    }
    const prefs = learnerPreferencesSchema.parse(req.body);
    const { actorId } = await resolveOwningStaffActor(learnerId);
    const updated = await profileService.updatePreferences(
      actorId,
      learnerId,
      prefs as Parameters<ProfileService['updatePreferences']>[2],
      { isLearnerInitiated: true },
    );
    res.json({ preferences: updated });
  } catch (err) {
    next(err);
  }
});

const learnerMoodSchema = z
  .object({
    mood: z.enum(['HAPPY', 'CALM', 'TIRED', 'FRUSTRATED', 'NEED_A_BREAK']),
  })
  .strict();

learnerAuthRouter.get('/me/token-board', async (req, res, next) => {
  const queryStarted = performance.now();
  try {
    const studentId = req.learnerId!;
    const board = await prisma.studentTokenBoard.findUnique({ where: { studentId } });
    sendTimedLearnerJson(
      res,
      {
        tokenBoard: board ?? {
          studentId,
          goalLabel: '5 minutes free play',
          tokensEarned: 0,
          targetTokens: 5,
          goalsCompletedCount: 0,
          updatedAt: new Date().toISOString(),
        },
      },
      queryStarted,
      { token_board: performance.now() - queryStarted },
    );
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/token-board/claim', async (req, res, next) => {
  try {
    const studentId = req.learnerId!;
    const board = await prisma.studentTokenBoard.findUnique({ where: { studentId } });
    if (!board || board.tokensEarned < board.targetTokens) {
      throw new ForbiddenError('Token board is not full yet.');
    }
    const claimed = await prisma.studentTokenBoard.updateMany({
      where: { studentId, tokensEarned: { gte: board.targetTokens } },
      data: {
        tokensEarned: 0,
        goalsCompletedCount: { increment: 1 },
      },
    });
    if (claimed.count !== 1) {
      throw new ForbiddenError('Token board is not full yet.');
    }
    const updated = await prisma.studentTokenBoard.findUniqueOrThrow({ where: { studentId } });
    res.json({ tokenBoard: updated });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.get('/me/praise', async (req, res, next) => {
  const queryStarted = performance.now();
  try {
    const studentId = req.learnerId!;
    const latest = await prisma.educatorPraise.findFirst({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: { educator: { select: { fullName: true } } },
    });
    sendTimedLearnerJson(
      res,
      {
        praise: latest
          ? {
              id: latest.id,
              studentId: latest.studentId,
              educatorId: latest.educatorId,
              educatorName: latest.educator.fullName,
              message: latest.message,
              updatedAt: latest.createdAt.toISOString(),
            }
          : null,
      },
      queryStarted,
      { praise: performance.now() - queryStarted },
    );
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/moods', async (req, res, next) => {
  try {
    const studentId = req.learnerId!;
    const { mood } = learnerMoodSchema.parse(req.body);
    // Force source=HOME server-side regardless of client input
    const created = await prisma.learnerMoodCheckIn.create({
      data: {
        studentId,
        mood,
        source: 'HOME',
      },
    });
    res.status(201).json({
      entry: {
        id: created.id,
        studentId: created.studentId,
        mood: created.mood,
        source: created.source,
        recordedAt: created.recordedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

const caregiverNoteSchema = z
  .object({
    authorName: z.string().trim().min(1).max(80).optional(),
    message: z.string().trim().min(1).max(320),
  })
  .strict();

learnerAuthRouter.get('/me/visual-schedules', async (req, res, next) => {
  const queryStarted = performance.now();
  try {
    const studentId = req.learnerId!;
    const rawSchedules = await prisma.visualSchedule.findMany({
      where: { studentId, isActive: true },
      orderBy: { updatedAt: 'desc' },
      take: 2,
      include: {
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            activity: {
              select: {
                title: true,
              },
            },
          },
        },
      },
    });
    const schedules = rawSchedules.map((schedule) => ({
      id: schedule.id,
      title: schedule.title,
      items: schedule.items.map((item, idx) => ({
        id: item.id,
        label: item.activity?.title ?? `Step ${idx + 1}`,
        sortOrder: item.sortOrder,
        status: item.status,
      })),
    }));
    sendTimedLearnerJson(res, { schedules }, queryStarted, {
      visual_schedules: performance.now() - queryStarted,
    });
  } catch (err) {
    next(err);
  }
});

learnerAuthRouter.post('/me/caregiver-notes', async (req, res, next) => {
  try {
    const studentId = req.learnerId!;
    const input = caregiverNoteSchema.parse(req.body);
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
});

const learnerAckCommandSchema = z
  .object({
    deviceId: z.string().min(1).max(120).default('learner-device'),
    latencyMs: z.number().int().min(0).max(60_000).optional(),
  })
  .strict();

const learnerTelemetryEventSchema = z
  .object({
    eventId: z.string().uuid(),
    studentId: z.string().min(1).max(120),
    sessionId: z.string().min(1).max(120).optional(),
    lessonId: z.string().min(1).max(120),
    cardId: z.string().min(1).max(120),
    timestampUtc: z.string().datetime({ offset: true }),
    eventType: z.enum(LEARNING_EVENT_TYPES as unknown as [string, ...string[]]),
    latencyMs: z.number().int().min(0).max(86_400_000).optional(),
    attemptNumber: z.number().int().min(0).max(100).optional(),
    activeSensorySnapshot: learnerSensoryConfigSchema,
    schemaVersion: z.number().int().min(1).max(10).optional().default(1),
    clientSeq: z.number().int().min(0).optional(),
    deviceId: z.string().max(120).optional(),
    idempotencyKey: z.string().max(160).optional(),
    payload: z.record(z.unknown()).optional(),
  })
  .strict();

const learnerTelemetryBatchSchema = z
  .object({
    events: z.array(z.unknown()).min(1).max(MAX_TELEMETRY_BATCH_SIZE),
  })
  .strict();

// Radiant Top 25 leaderboard (only returns ranked entries once the learner finishes Radiant)
learnerAuthRouter.get('/me/leaderboard', async (req, res, next) => {
  try {
    const leaderboard = await feedbackService.getRadiantLeaderboard(req.learnerId!);
    res.json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

// Active unexpired classroom live commands ("Eyes on Teacher", Send Hint, Unlock Next) for this learner
learnerAuthRouter.get('/me/commands', async (req, res, next) => {
  try {
    const studentId = req.learnerId!;
    const activityId =
      typeof req.query.activityId === 'string' && req.query.activityId.trim()
        ? req.query.activityId.trim().slice(0, 120)
        : undefined;
    const cardId =
      typeof req.query.cardId === 'string' && req.query.cardId.trim()
        ? req.query.cardId.trim().slice(0, 120)
        : undefined;
    const commands = await classroomService.getActiveCommandsForLearner(studentId, {
      activityId,
      cardId,
    });
    res.json({ commands });
  } catch (err) {
    next(err);
  }
});

// Learner acknowledgement of a live classroom command
learnerAuthRouter.post('/me/commands/:commandId/ack', async (req, res, next) => {
  try {
    const studentId = req.learnerId!;
    const body = learnerAckCommandSchema.parse(req.body ?? {});
    const ack = await classroomService.acknowledgeCommandAsLearner(studentId, {
      commandId: String(req.params.commandId),
      deviceId: body.deviceId,
      latencyMs: body.latencyMs,
    });
    res.json({ ack });
  } catch (err) {
    next(err);
  }
});

// Learner-scoped telemetry batch ingestion so Live Classroom Monitor tracks card progress, retries, and Calm Corner live
learnerAuthRouter.post(
  '/me/telemetry/events/batch',
  telemetryRateLimiter(),
  async (req, res, next) => {
    try {
      const learnerId = req.learnerId!;
      const { events: rawEvents } = learnerTelemetryBatchSchema.parse(req.body);
      const parsedValid: Array<{ originalIndex: number; event: LearningEventInput }> = [];
      const schemaRejected: TelemetryBatchIngestResponse['rejected'] = [];

      rawEvents.forEach((raw, index) => {
        const result = learnerTelemetryEventSchema.safeParse(raw);
        if (result.success) {
          if (result.data.studentId !== learnerId) {
            schemaRejected.push({
              eventId: result.data.eventId,
              index,
              reason: 'Event studentId does not match authenticated learner.',
            });
            return;
          }
          parsedValid.push({
            originalIndex: index,
            event: result.data as unknown as LearningEventInput,
          });
        } else {
          const eventId =
            raw &&
            typeof raw === 'object' &&
            typeof (raw as { eventId?: unknown }).eventId === 'string'
              ? (raw as { eventId: string }).eventId
              : undefined;
          schemaRejected.push({
            eventId,
            index,
            reason: result.error.issues[0]?.message ?? 'Invalid learning event payload',
          });
        }
      });

      let serviceResult: TelemetryBatchIngestResponse = {
        accepted: 0,
        duplicates: 0,
        rejected: [],
      };
      if (parsedValid.length > 0) {
        const { actorId, actorRole } = await resolveOwningStaffActor(learnerId);
        const batchResult = await telemetryService.ingestBatch(
          actorId,
          actorRole,
          parsedValid.map((p) => p.event),
        );
        serviceResult = {
          accepted: batchResult.accepted,
          duplicates: batchResult.duplicates,
          rejected: batchResult.rejected.map((r) => ({
            ...r,
            index: parsedValid[r.index]?.originalIndex ?? r.index,
          })),
        };
      }

      const rejected = [...schemaRejected, ...serviceResult.rejected].sort(
        (a, b) => a.index - b.index,
      );
      res.status(200).json({
        accepted: serviceResult.accepted,
        duplicates: serviceResult.duplicates,
        rejected,
      });
    } catch (err) {
      next(err);
    }
  },
);

// Explicit guard so attempts to query another studentId under this router always return 403
learnerAuthRouter.get('/me/students/:studentId/*', async (req, res, next) => {
  try {
    assertMatchesLearner(req.learnerId!, String(req.params.studentId));
    throw new NotFoundError('Resource not found.');
  } catch (err) {
    next(err);
  }
});
