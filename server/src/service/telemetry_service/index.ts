/**
 * server/src/service/telemetry_service
 * Responsibility: Validates and ingests immutable LearningEvent batches (max 100/request),
 * enforces assigned-student authorization, guarantees idempotent replay, and updates
 * live session heartbeat / Calm Corner / card retry state.
 */
import type { LearningEventInput, LearningEventRecord, UserRole } from '@shared/models/index.js';
import { LEARNING_EVENT_TYPES, normalizeSensoryConfig } from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';
import type { IStudentRepository } from '@data/repositories/index.js';
import type { ITelemetryRepository } from '@data/repositories/telemetry.repositories.js';
import { ForbiddenError, ValidationError } from '@infra/error_handling/index.js';

export const MAX_TELEMETRY_BATCH_SIZE = 100;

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

    const { accepted, duplicates } = await this.telemetryRepo.ingestBatch(validEvents);

    // Update live session state from the latest event per session (best-effort)
    const latestBySession = new Map<string, LearningEventInput>();
    for (const ev of validEvents) {
      if (!ev.sessionId) continue;
      const existing = latestBySession.get(ev.sessionId);
      if (!existing || ev.timestampUtc >= existing.timestampUtc) {
        latestBySession.set(ev.sessionId, ev);
      }
    }

    for (const [sessionId, ev] of latestBySession.entries()) {
      const occurredDate = new Date(ev.timestampUtc);
      const patch: Parameters<ITelemetryRepository['updateSessionLiveState']>[1] = {
        currentActivityId: ev.lessonId,
        currentCardId: ev.cardId,
        lastHeartbeatAt: occurredDate,
      };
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
      await this.telemetryRepo.updateSessionLiveState(sessionId, patch).catch(() => {
        // Non-fatal if session was already closed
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
