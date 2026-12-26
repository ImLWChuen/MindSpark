/**
 * server/src/data/repositories/telemetry.repositories.ts
 * Responsibility: Persistence repository for immutable LearningEvent ingestion,
 * idempotent batch deduplication, and analytics/reporting event queries.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../database_adapter/index.js';
import {
  normalizeSensoryConfig,
  type LearningEventInput,
  type LearningEventRecord,
  type LearningEventType,
} from '@shared/models/index.js';

export interface TelemetryDateWindow {
  start?: Date;
  end?: Date;
}

export interface ITelemetryRepository {
  ingestBatch(events: LearningEventInput[]): Promise<{ accepted: number; duplicates: number }>;
  listEventsForStudents(
    studentIds: string[],
    window?: TelemetryDateWindow,
  ): Promise<LearningEventRecord[]>;
  listEventsByStudent(
    studentId: string,
    window?: TelemetryDateWindow,
  ): Promise<LearningEventRecord[]>;
  updateSessionLiveState(
    sessionId: string,
    patch: {
      currentActivityId?: string;
      currentCardId?: string;
      currentCardRetries?: number;
      inCalmCorner?: boolean;
      calmCornerEnteredAt?: Date | null;
      pausedByTeacherAt?: Date | null;
      lastHeartbeatAt?: Date;
    },
  ): Promise<void>;
}

function mapEventRow(row: {
  id: string;
  eventId: string;
  idempotencyKey: string | null;
  schemaVersion: number;
  studentId: string;
  sessionId: string | null;
  lessonId: string;
  cardId: string;
  eventType: string;
  latencyMs: number | null;
  attemptNumber: number | null;
  clientSeq: number | null;
  deviceId: string | null;
  activeSensorySnapshotJson: string;
  payloadJson: string | null;
  occurredAt: Date;
  receivedAt: Date;
}): LearningEventRecord {
  let snapshotRaw: unknown = undefined;
  try {
    snapshotRaw = JSON.parse(row.activeSensorySnapshotJson);
  } catch {
    snapshotRaw = undefined;
  }
  let payload: Record<string, unknown> | undefined;
  if (row.payloadJson) {
    try {
      payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
    } catch {
      payload = undefined;
    }
  }
  return {
    id: row.id,
    eventId: row.eventId,
    idempotencyKey: row.idempotencyKey ?? undefined,
    schemaVersion: row.schemaVersion,
    studentId: row.studentId,
    sessionId: row.sessionId ?? undefined,
    lessonId: row.lessonId,
    cardId: row.cardId,
    eventType: row.eventType as LearningEventType,
    latencyMs: row.latencyMs ?? undefined,
    attemptNumber: row.attemptNumber ?? undefined,
    clientSeq: row.clientSeq ?? undefined,
    deviceId: row.deviceId ?? undefined,
    activeSensorySnapshot: normalizeSensoryConfig(snapshotRaw),
    payload,
    timestampUtc: row.occurredAt.toISOString(),
    receivedAtUtc: row.receivedAt.toISOString(),
  };
}

export class PrismaTelemetryRepository implements ITelemetryRepository {
  async ingestBatch(
    events: LearningEventInput[],
  ): Promise<{ accepted: number; duplicates: number }> {
    if (events.length === 0) return { accepted: 0, duplicates: 0 };

    // Deduplicate within the incoming batch first
    const uniqueByEventId = new Map<string, LearningEventInput>();
    let duplicates = 0;
    for (const ev of events) {
      if (uniqueByEventId.has(ev.eventId)) {
        duplicates += 1;
        continue;
      }
      uniqueByEventId.set(ev.eventId, ev);
    }

    const deduped = Array.from(uniqueByEventId.values());
    const result = await prisma.learningEvent.createMany({
      data: deduped.map((ev) => ({
        eventId: ev.eventId,
        idempotencyKey: ev.idempotencyKey ?? ev.eventId,
        schemaVersion: ev.schemaVersion ?? 1,
        studentId: ev.studentId,
        sessionId: ev.sessionId ?? null,
        lessonId: ev.lessonId,
        cardId: ev.cardId,
        eventType: ev.eventType,
        latencyMs: ev.latencyMs ?? null,
        attemptNumber: ev.attemptNumber ?? null,
        clientSeq: ev.clientSeq ?? null,
        deviceId: ev.deviceId ?? null,
        activeSensorySnapshotJson: JSON.stringify(normalizeSensoryConfig(ev.activeSensorySnapshot)),
        payloadJson: ev.payload ? JSON.stringify(ev.payload) : null,
        occurredAt: new Date(ev.timestampUtc),
      })),
      skipDuplicates: true,
    });

    const accepted = result.count;
    duplicates += deduped.length - accepted;
    return { accepted, duplicates };
  }

  async listEventsForStudents(
    studentIds: string[],
    window?: TelemetryDateWindow,
  ): Promise<LearningEventRecord[]> {
    if (studentIds.length === 0) return [];
    const where: Prisma.LearningEventWhereInput = {
      studentId: { in: studentIds },
      ...(window?.start || window?.end
        ? {
            occurredAt: {
              ...(window.start ? { gte: window.start } : {}),
              ...(window.end ? { lte: window.end } : {}),
            },
          }
        : {}),
    };
    const rows = await prisma.learningEvent.findMany({
      where,
      orderBy: [{ occurredAt: 'asc' }, { clientSeq: 'asc' }],
    });
    return rows.map(mapEventRow);
  }

  async listEventsByStudent(
    studentId: string,
    window?: TelemetryDateWindow,
  ): Promise<LearningEventRecord[]> {
    return this.listEventsForStudents([studentId], window);
  }

  async updateSessionLiveState(
    sessionId: string,
    patch: {
      currentActivityId?: string;
      currentCardId?: string;
      currentCardRetries?: number;
      inCalmCorner?: boolean;
      calmCornerEnteredAt?: Date | null;
      pausedByTeacherAt?: Date | null;
      lastHeartbeatAt?: Date;
    },
  ): Promise<void> {
    await prisma.session.updateMany({
      where: { id: sessionId },
      data: {
        ...(patch.currentActivityId !== undefined
          ? { currentActivityId: patch.currentActivityId }
          : {}),
        ...(patch.currentCardId !== undefined ? { currentCardId: patch.currentCardId } : {}),
        ...(patch.currentCardRetries !== undefined
          ? { currentCardRetries: patch.currentCardRetries }
          : {}),
        ...(patch.inCalmCorner !== undefined ? { inCalmCorner: patch.inCalmCorner } : {}),
        ...(patch.calmCornerEnteredAt !== undefined
          ? { calmCornerEnteredAt: patch.calmCornerEnteredAt }
          : {}),
        ...(patch.pausedByTeacherAt !== undefined
          ? { pausedByTeacherAt: patch.pausedByTeacherAt }
          : {}),
        lastHeartbeatAt: patch.lastHeartbeatAt ?? new Date(),
      },
    });
  }
}
