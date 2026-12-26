/**
 * server/src/service/telemetry_service
 * Responsibility: Validates and ingests immutable LearningEvent batches (max 100/request),
 * enforces assigned-student AND session-ownership authorization, guarantees idempotent replay,
 * and applies ordered field-specific live session state reductions.
 */
import type { LearningEventInput, LearningEventRecord, UserRole } from '@shared/models/index.js';
import { LEARNING_EVENT_TYPES, normalizeSensoryConfig } from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';
import type { IStudentRepository } from '@data/repositories/index.js';
import type { ITelemetryRepository } from '@data/repositories/telemetry.repositories.js';
import { ForbiddenError, ValidationError } from '@infra/error_handling/index.js';

export const MAX_TELEMETRY_BATCH_SIZE = 100;

export interface SessionLiveStatePatch {
  studentId: string;
  currentActivityId?: string;
  currentCardId?: string;
  currentCardRetries?: number;
  inCalmCorner?: boolean;
  calmCornerEnteredAt?: Date | null;
  pausedByTeacherAt?: Date | null;
  lastHeartbeatAt: Date;
}

/**
 * Pure ordered event reducer for a single session (#72, #73).
 * Orders by UTC epoch ms (not string comparison) and clientSeq, then folds field-specific
 * state transitions so earlier transitions (e.g., calm_corner_exit followed by attempt_correct,
 * or attempt_wrong followed by hint_used) are preserved cleanly.
 */
export function reduceSessionLiveState(events: LearningEventInput[]): SessionLiveStatePatch | null {
  if (events.length === 0) return null;

  const ordered = [...events].sort((a, b) => {
    const timeDiff = Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc);
    if (timeDiff !== 0) return timeDiff;
    return (a.clientSeq ?? 0) - (b.clientSeq ?? 0);
  });

  const patch: SessionLiveStatePatch = {
    studentId: ordered[0].studentId,
    lastHeartbeatAt: new Date(ordered[ordered.length - 1].timestampUtc),
  };

  for (const ev of ordered) {
    const occurredDate = new Date(ev.timestampUtc);
    patch.currentActivityId = ev.lessonId;
    patch.currentCardId = ev.cardId;
    patch.lastHeartbeatAt = occurredDate;

    if (ev.eventType === 'calm_corner_enter') {
      patch.inCalmCorner = true;
      patch.calmCornerEnteredAt = occurredDate;
    } else if (ev.eventType === 'calm_corner_exit') {
      patch.inCalmCorner = false;
      patch.calmCornerEnteredAt = null;
    } else if (ev.eventType === 'attempt_wrong') {
      patch.currentCardRetries = Math.max(1, ev.attemptNumber ?? 1);
    } else if (ev.eventType === 'attempt_correct' || ev.eventType === 'card_shown') {
      patch.currentCardRetries = 0;
    } else if (ev.eventType === 'session_paused_by_teacher') {
      patch.pausedByTeacherAt = occurredDate;
    }
  }

  return patch;
}

export class TelemetryService {
  constructor(
    private readonly telemetryRepo: ITelemetryRepository,
    private readonly studentRepo: IStudentRepository,
  ) {}

  async ingestBatch(
    actorId: string,
    actorRole: UserRole,
    events: LearningEventInput[],
  ): Promise<TelemetryBatchIngestResponse> {
    if (!Array.isArray(events) || events.length === 0) {
      throw new ValidationError('Telemetry batch must contain at least one event.');
    }
    if (events.length > MAX_TELEMETRY_BATCH_SIZE) {
      throw new ValidationError(
        `Telemetry batch exceeds maximum size of ${MAX_TELEMETRY_BATCH_SIZE} events.`,
      );
    }

    // Check record-level student access for every distinct studentId in the batch
    const distinctStudentIds = Array.from(new Set(events.map((e) => e.studentId)));
    const allowedStudents = new Set<string>();
    for (const studentId of distinctStudentIds) {
      const student = await this.studentRepo.findById(studentId);
      if (!student) {
        continue;
      }
      if (actorRole === 'ADMIN') {
        allowedStudents.add(studentId);
      } else {
        const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
        if (assigned) {
          allowedStudents.add(studentId);
        }
      }
    }

    // If the caller sent events exclusively for unauthorized students, fail closed with 403
    if (allowedStudents.size === 0 && distinctStudentIds.length > 0) {
      throw new ForbiddenError(
        'You are not authorized to record telemetry for the specified learner(s).',
      );
    }

    // Verify sessionId ownership against studentId before persisting or updating live state (#74, Arch #2)
    const distinctSessionIds = Array.from(
      new Set(events.map((e) => e.sessionId).filter((id): id is string => Boolean(id))),
    );
    const sessionOwnerById = await this.telemetryRepo.findSessionOwners(distinctSessionIds);

    const validEvents: LearningEventInput[] = [];
    const rejected: TelemetryBatchIngestResponse['rejected'] = [];

    events.forEach((ev, index) => {
      if (!allowedStudents.has(ev.studentId)) {
        rejected.push({
          eventId: ev.eventId,
          index,
          reason: 'Unauthorized or unknown studentId',
        });
        return;
      }
      if (ev.sessionId) {
        const ownerStudentId = sessionOwnerById.get(ev.sessionId);
        if (!ownerStudentId || ownerStudentId !== ev.studentId) {
          rejected.push({
            eventId: ev.eventId,
            index,
            reason: 'Session does not belong to the specified learner',
          });
          return;
        }
      }
      if (!LEARNING_EVENT_TYPES.includes(ev.eventType)) {
        rejected.push({
          eventId: ev.eventId,
          index,
          reason: `Unsupported eventType: ${String(ev.eventType)}`,
        });
        return;
      }
      const parsedTs = Date.parse(ev.timestampUtc);
      if (Number.isNaN(parsedTs)) {
        rejected.push({
          eventId: ev.eventId,
          index,
          reason: 'Invalid UTC timestamp',
        });
        return;
      }
      validEvents.push({
        ...ev,
        schemaVersion: ev.schemaVersion ?? 1,
        activeSensorySnapshot: normalizeSensoryConfig(ev.activeSensorySnapshot),
      });
    });

    const { accepted, duplicates, acceptedEventIds } =
      await this.telemetryRepo.ingestBatch(validEvents);

    // Apply live state transitions ONLY for newly accepted (non-duplicate) events (#71)
    const acceptedIdSet = new Set(acceptedEventIds);
    const eventsBySession = new Map<string, LearningEventInput[]>();
    for (const ev of validEvents) {
      if (!ev.sessionId || !acceptedIdSet.has(ev.eventId)) continue;
      const list = eventsBySession.get(ev.sessionId) ?? [];
      list.push(ev);
      eventsBySession.set(ev.sessionId, list);
    }

    for (const [sessionId, sessionEvents] of eventsBySession.entries()) {
      const reduced = reduceSessionLiveState(sessionEvents);
      if (!reduced) continue;
      await this.telemetryRepo
        .updateSessionLiveState(sessionId, reduced.studentId, reduced)
        .catch(() => {
          // Non-fatal if session was closed concurrently
        });
    }

    return { accepted, duplicates, rejected };
  }

  async listStudentEvents(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    window?: { start?: Date; end?: Date },
  ): Promise<LearningEventRecord[]> {
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
      if (!assigned) {
        throw new ForbiddenError('You are not assigned to this learner.');
      }
    }
    return this.telemetryRepo.listEventsByStudent(studentId, window);
  }
}
