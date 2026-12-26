import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, telemetryRateLimiter } from '@infra/authentication/index.js';
import { requireAssignedStudent, requireRole } from '@infra/authorization/index.js';
import { PrismaStudentRepository } from '@data/repositories/prisma.repositories.js';
import { PrismaTelemetryRepository } from '@data/repositories/telemetry.repositories.js';
import { MAX_TELEMETRY_BATCH_SIZE, TelemetryService } from '@service/telemetry_service/index.js';
import {
  LEARNING_EVENT_TYPES,
  SENSORY_FONT_FAMILIES,
  SENSORY_INPUT_MODES,
  SENSORY_TONE_PROFILES,
  SENSORY_VISUAL_THEMES,
  type LearningEventInput,
} from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';

const telemetryService = new TelemetryService(
  new PrismaTelemetryRepository(),
  new PrismaStudentRepository(),
);

const sensorySnapshotSchema = z.object({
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
  }),
  motor: z.object({
    inputMode: z.enum(SENSORY_INPUT_MODES as unknown as [string, ...string[]]),
    tapDebounceMs: z.number().min(300).max(800),
  }),
});

const learningEventSchema = z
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
    activeSensorySnapshot: sensorySnapshotSchema,
    schemaVersion: z.number().int().min(1).max(10).optional().default(1),
    clientSeq: z.number().int().min(0).optional(),
    deviceId: z.string().max(120).optional(),
    idempotencyKey: z.string().max(160).optional(),
    payload: z.record(z.unknown()).optional(),
  })
  .strict();

const batchEnvelopeSchema = z
  .object({
    events: z.array(z.unknown()).min(1).max(MAX_TELEMETRY_BATCH_SIZE),
  })
  .strict();

export const telemetryRouter = Router();

telemetryRouter.use(requireAuth, requireRole('ADMIN', 'EDUCATOR'));

// Per-event validation isolates offending items without rejecting valid sibling events (#26, Arch #6)
telemetryRouter.post('/events/batch', telemetryRateLimiter(), async (req, res, next) => {
  try {
    const { events: rawEvents } = batchEnvelopeSchema.parse(req.body);
    const parsedValid: Array<{ originalIndex: number; event: LearningEventInput }> = [];
    const schemaRejected: TelemetryBatchIngestResponse['rejected'] = [];

    rawEvents.forEach((raw, index) => {
      const result = learningEventSchema.safeParse(raw);
      if (result.success) {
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

    if (parsedValid.length === 0) {
      res.status(200).json({
        accepted: 0,
        duplicates: 0,
        rejected: schemaRejected,
      } satisfies TelemetryBatchIngestResponse);
      return;
    }

    const ingestResult = await telemetryService.ingestBatch(
      req.user!.sub,
      req.user!.role,
      parsedValid.map((item) => item.event),
    );

    const mappedServiceRejected = ingestResult.rejected.map((rej) => ({
      ...rej,
      index: parsedValid[rej.index]?.originalIndex ?? rej.index,
    }));

    res.status(200).json({
      accepted: ingestResult.accepted,
      duplicates: ingestResult.duplicates,
      rejected: [...schemaRejected, ...mappedServiceRejected].sort((a, b) => a.index - b.index),
    } satisfies TelemetryBatchIngestResponse);
  } catch (err) {
    next(err);
  }
});

telemetryRouter.get(
  '/students/:studentId',
  requireAssignedStudent('studentId'),
  async (req, res, next) => {
    try {
      const start =
        typeof req.query.start === 'string' && !Number.isNaN(Date.parse(req.query.start))
          ? new Date(req.query.start)
          : undefined;
      const end =
        typeof req.query.end === 'string' && !Number.isNaN(Date.parse(req.query.end))
          ? new Date(req.query.end)
          : undefined;
      const events = await telemetryService.listStudentEvents(
        req.user!.sub,
        req.user!.role,
        String(req.params.studentId),
        { start, end },
      );
      res.json({ events });
    } catch (err) {
      next(err);
    }
  },
);
