/**
 * client/src/service/progress_service
 * Responsibility: Fetches educator dashboard summaries, progress reports and session
 * comparisons, and records educator observation notes (with an offline queue).
 */
import type { AssistanceLevel, DifficultyLevel, EducatorNote } from '@shared/models/index.js';
import type {
  AddEducatorNoteResponse,
  DashboardSummaryResponse,
  ProgressOverviewResponse,
  ReportRange,
  SessionComparisonReport,
  StudentProgressReport,
} from '@shared/types/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
  enqueuePendingNote,
  getPendingNotes,
  removePendingNote,
  type PendingNote,
} from '@data/sync_queue/index.js';
import { getOfflineAttemptQueue, learningEngineService } from '@service/learning_engine/index.js';

export const CLIENT_PROGRESS_SERVICE_PACKAGE = 'service.progress_service';

export type { PendingNote } from '@data/sync_queue/index.js';

export type AddNoteResult =
  { status: 'synced'; note: EducatorNote } | { status: 'queued'; pending: PendingNote };

/** A finished activity saved on this device that the server has not received yet. */
export interface PendingAttemptSummary {
  clientId: string;
  studentId: string;
  activityId: string;
  status: 'COMPLETED' | 'INCOMPLETE';
  answeredCount: number;
  /** Provisional, evaluated on the device; the server re-scores on sync. */
  correctCount: number;
  completedAt: string;
}

export interface DeviceSyncStatus {
  attempts: PendingAttemptSummary[];
  notes: PendingNote[];
}

export interface SyncNowResult {
  syncedAttempts: number;
  syncedNotes: number;
  remaining: number;
}

function isOfflineOrTransientError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof ApiClientError) return err.status >= 500;
  return true; // fetch() network failure
}

function newLocalId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function postNote(
  attemptId: string,
  assistanceLevel: AssistanceLevel,
  text: string,
): Promise<EducatorNote> {
  const res = await apiFetch<AddEducatorNoteResponse>(
    `/progress/attempts/${encodeURIComponent(attemptId)}/notes`,
    { method: 'POST', body: JSON.stringify({ assistanceLevel, text }) },
  );
  return res.note;
}

export const progressService = {
  async getDashboardSummary(): Promise<DashboardSummaryResponse> {
    return apiFetch<DashboardSummaryResponse>('/dashboard');
  },

  async getOverview(range: ReportRange): Promise<ProgressOverviewResponse> {
    return apiFetch<ProgressOverviewResponse>(`/progress/overview?range=${range}`);
  },

  async getStudentReport(studentId: string, range: ReportRange): Promise<StudentProgressReport> {
    return apiFetch<StudentProgressReport>(
      `/progress/students/${encodeURIComponent(studentId)}?range=${range}`,
    );
  },

  async compareSessions(
    studentId: string,
    activityId: string,
    difficulty: DifficultyLevel,
  ): Promise<SessionComparisonReport> {
    const query = new URLSearchParams({ activityId, difficulty });
    return apiFetch<SessionComparisonReport>(
      `/progress/students/${encodeURIComponent(studentId)}/comparison?${query.toString()}`,
    );
  },

  /**
   * Saves an observation. When the device is offline (or the server is unreachable) the note
   * is kept on this device and synced later by {@link flushPendingNotes}.
   */
  async addNote(input: {
    attemptId: string;
    studentId: string;
    assistanceLevel: AssistanceLevel;
    text: string;
  }): Promise<AddNoteResult> {
    const pending: PendingNote = {
      localId: newLocalId(),
      attemptId: input.attemptId,
      studentId: input.studentId,
      assistanceLevel: input.assistanceLevel,
      text: input.text.trim(),
      createdAt: new Date().toISOString(),
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueuePendingNote(pending);
      return { status: 'queued', pending };
    }

    try {
      const note = await postNote(pending.attemptId, pending.assistanceLevel, pending.text);
      return { status: 'synced', note };
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        enqueuePendingNote(pending);
        clientLogger.warn('progress.note_queued', { attemptId: input.attemptId });
        return { status: 'queued', pending };
      }
      throw err;
    }
  },

  async deleteNote(noteId: string): Promise<void> {
    await apiFetch<{ deleted: boolean }>(`/progress/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    });
  },

  getPendingNotes(studentId?: string): PendingNote[] {
    return getPendingNotes(studentId);
  },

  /**
   * Everything recorded on this device that the server has not acknowledged yet: finished
   * activities from the learning player's offline queue and observation notes.
   */
  getDeviceSyncStatus(studentId?: string): DeviceSyncStatus {
    const attempts = getOfflineAttemptQueue()
      .filter((a) => !studentId || a.studentId === studentId)
      .map((a) => ({
        clientId: a.clientId,
        studentId: a.studentId,
        activityId: a.activityId,
        status: a.status,
        answeredCount: a.responses.length,
        correctCount: a.responses.filter((r) => r.isCorrect).length,
        completedAt: a.completedAt,
      }));
    return { attempts, notes: getPendingNotes(studentId) };
  },

  /**
   * Manual retry (Architecture report §7.3): sends queued attempts first, so notes and the
   * refreshed report see them, then queued observation notes.
   */
  async syncNow(): Promise<SyncNowResult> {
    const attempts = await learningEngineService.flushOfflineAttempts();
    const notes = await this.flushPendingNotes();
    return {
      syncedAttempts: attempts.synced,
      syncedNotes: notes.synced,
      remaining: attempts.remaining + notes.remaining,
    };
  },

  discardPendingNote(localId: string): void {
    removePendingNote(localId);
  },

  /**
   * Sends queued notes to the server. Notes rejected as invalid (4xx) are dropped.
   * Single-flight: concurrent callers (mount, `online` event, manual retry) share one run,
   * so a queued note is never posted twice.
   */
  flushPendingNotes(): Promise<{ synced: number; remaining: number }> {
    if (!flushInFlight) {
      flushInFlight = flushQueue().finally(() => {
        flushInFlight = null;
      });
    }
    return flushInFlight;
  },
};

let flushInFlight: Promise<{ synced: number; remaining: number }> | null = null;

async function flushQueue(): Promise<{ synced: number; remaining: number }> {
  let synced = 0;
  for (const note of getPendingNotes()) {
    try {
      await postNote(note.attemptId, note.assistanceLevel, note.text);
      removePendingNote(note.localId);
      synced += 1;
    } catch (err) {
      if (!isOfflineOrTransientError(err)) {
        removePendingNote(note.localId);
        clientLogger.warn('progress.note_dropped', { attemptId: note.attemptId });
      }
    }
  }
  return { synced, remaining: getPendingNotes().length };
}
