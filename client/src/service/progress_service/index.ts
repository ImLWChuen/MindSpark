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
  ReportNarrativeSummary,
  ReportRange,
  SessionComparisonReport,
  StudentProgressReport,
} from '@shared/types/index.js';
import { apiFetch, apiFetchBlob, tokenStorage } from '@infra/authentication/index.js';
import { slugifyLearnerName } from '@shared/utils/reportWindow.js';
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
  rejectedNotes?: number;
  remaining: number;
}

function getAuthenticatedEducatorId(): string | undefined {
  return tokenStorage.getUser()?.id;
}

function isRetryableSyncError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof ApiClientError) {
    // Retain queued notes on network/timeout errors, 5xx server errors, AND 401 auth expiration.
    return (
      err.status === 0 ||
      err.status === 408 ||
      err.status >= 500 ||
      err.status === 401 ||
      err.retryable
    );
  }
  return true; // fetch() network failure
}

function newLocalId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isUnrecognizedClientIdError(err: unknown): boolean {
  if (!(err instanceof ApiClientError) || err.status !== 400) return false;
  const serialized = `${err.message} ${JSON.stringify(err.details ?? '')}`.toLowerCase();
  return serialized.includes('clientid') || serialized.includes('unrecognized key');
}

async function postNote(
  attemptId: string,
  assistanceLevel: AssistanceLevel,
  text: string,
  clientId?: string,
): Promise<EducatorNote> {
  const endpoint = `/progress/attempts/${encodeURIComponent(attemptId)}/notes`;
  try {
    const res = await apiFetch<AddEducatorNoteResponse>(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        ...(clientId ? { clientId } : {}),
        assistanceLevel,
        text,
      }),
    });
    return res.note;
  } catch (err) {
    // Mixed-version rollout / rollback safety: if an older strict server rejects `clientId`
    // with 400, retry once without `clientId` so queued observations are never discarded.
    if (clientId && isUnrecognizedClientIdError(err)) {
      const res = await apiFetch<AddEducatorNoteResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ assistanceLevel, text }),
      });
      return res.note;
    }
    throw err;
  }
}

export const progressService = {
  async getDashboardSummary(): Promise<DashboardSummaryResponse> {
    return apiFetch<DashboardSummaryResponse>('/dashboard');
  },

  async getOverview(
    range: ReportRange,
    options?: { week?: string; startDate?: string; endDate?: string; tz?: string },
  ): Promise<ProgressOverviewResponse> {
    const params = new URLSearchParams({ range });
    if (options?.week) params.set('week', options.week);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.tz) params.set('tz', options.tz);
    return apiFetch<ProgressOverviewResponse>(`/progress/overview?${params.toString()}`);
  },

  async getStudentReport(
    studentId: string,
    range: ReportRange,
    options?: { week?: string; startDate?: string; endDate?: string; tz?: string },
  ): Promise<StudentProgressReport> {
    const params = new URLSearchParams({ range });
    if (options?.week) params.set('week', options.week);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.tz) params.set('tz', options.tz);
    return apiFetch<StudentProgressReport>(
      `/progress/students/${encodeURIComponent(studentId)}?${params.toString()}`,
    );
  },

  async downloadParentSummaryPdf(
    studentId: string,
    studentName: string,
    options: {
      range?: ReportRange;
      week?: string;
      startDate?: string;
      endDate?: string;
      tz?: string;
      lang?: 'en' | 'ms';
    },
  ): Promise<{ filename: string; size: number }> {
    const params = new URLSearchParams({ range: options.range ?? '30d' });
    if (options.week) params.set('week', options.week);
    if (options.startDate) params.set('startDate', options.startDate);
    if (options.endDate) params.set('endDate', options.endDate);
    if (options.tz) params.set('tz', options.tz);
    params.set('lang', options.lang ?? 'en');
    const { blob, contentDisposition } = await apiFetchBlob(
      `/progress/students/${encodeURIComponent(studentId)}/parent-pdf?${params.toString()}`,
      { expectedContentType: 'application/pdf' },
    );
    const suffix =
      options.week ??
      (options.startDate && options.endDate
        ? `${options.startDate}_to_${options.endDate}`
        : (options.range ?? '30d'));
    const fallbackName = `mindspark-family-summary-${slugifyLearnerName(studentName)}-${suffix}-${options.lang ?? 'en'}.pdf`;
    const filename = extractFilenameFromHeader(contentDisposition) ?? fallbackName;
    triggerBrowserDownload(blob, filename);
    return { filename, size: blob.size };
  },

  async updateReportSettings(
    studentId: string,
    input: {
      approvedHomePracticeCodes?: string[];
      homePracticeApprovedForParents?: boolean;
      customNarrative?: Partial<ReportNarrativeSummary> | null;
    },
  ): Promise<void> {
    await apiFetch<{ updated: boolean }>(
      `/progress/students/${encodeURIComponent(studentId)}/report-settings`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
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

  async downloadStudentWeeklyPdf(
    studentId: string,
    week: string,
    studentName: string,
    tz?: string,
  ): Promise<{ filename: string; size: number }> {
    const params = new URLSearchParams({ week });
    if (tz) params.set('tz', tz);
    const { blob, contentDisposition } = await apiFetchBlob(
      `/progress/students/${encodeURIComponent(studentId)}/weekly-pdf?${params.toString()}`,
      { expectedContentType: 'application/pdf' },
    );
    const fallbackName = `mindspark-weekly-report-${slugifyLearnerName(studentName)}-${week}.pdf`;
    const filename = extractFilenameFromHeader(contentDisposition) ?? fallbackName;
    triggerBrowserDownload(blob, filename);
    return { filename, size: blob.size };
  },

  async downloadEducatorWeeklySummaryPdf(
    week: string,
    tz?: string,
  ): Promise<{ filename: string; size: number }> {
    const params = new URLSearchParams({ week });
    if (tz) params.set('tz', tz);
    const { blob, contentDisposition } = await apiFetchBlob(
      `/progress/weekly-summary-pdf?${params.toString()}`,
      { expectedContentType: 'application/pdf' },
    );
    const fallbackName = `mindspark-weekly-summary-${week}.pdf`;
    const filename = extractFilenameFromHeader(contentDisposition) ?? fallbackName;
    triggerBrowserDownload(blob, filename);
    return { filename, size: blob.size };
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
      educatorId: getAuthenticatedEducatorId(),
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
      const note = await postNote(
        pending.attemptId,
        pending.assistanceLevel,
        pending.text,
        pending.localId,
      );
      return { status: 'synced', note };
    } catch (err) {
      if (isRetryableSyncError(err)) {
        enqueuePendingNote(pending);
        clientLogger.warn('progress.note_queued', { attemptId: input.attemptId });
        return { status: 'queued', pending };
      }
      throw err;
    }
  },

  async updateNote(
    noteId: string,
    input: { assistanceLevel?: AssistanceLevel; text?: string },
  ): Promise<EducatorNote> {
    const res = await apiFetch<{ note: EducatorNote }>(
      `/progress/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.note;
  },

  async deleteNote(noteId: string): Promise<void> {
    await apiFetch<{ deleted: boolean }>(`/progress/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    });
  },

  getPendingNotes(studentId?: string): PendingNote[] {
    const educatorId = getAuthenticatedEducatorId();
    return getPendingNotes(studentId, educatorId);
  },

  /**
   * Everything recorded on this device that the server has not acknowledged yet: finished
   * activities from the learning player's offline queue and observation notes.
   */
  getDeviceSyncStatus(studentId?: string): DeviceSyncStatus {
    const educatorId = getAuthenticatedEducatorId();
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
    return { attempts, notes: getPendingNotes(studentId, educatorId) };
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
      rejectedNotes: notes.rejected,
      remaining: attempts.remaining + notes.remaining,
    };
  },

  discardPendingNote(localId: string): void {
    removePendingNote(localId, getAuthenticatedEducatorId());
  },

  /**
   * Sends queued notes owned by the authenticated educator to the server.
   * Auth failures (401) and transient/offline errors stay queued for retry.
   * Permanently invalid notes (other 4xx) are dropped and counted under `rejected`.
   */
  flushPendingNotes(): Promise<{ synced: number; rejected: number; remaining: number }> {
    if (!flushInFlight) {
      flushInFlight = flushQueue().finally(() => {
        flushInFlight = null;
      });
    }
    return flushInFlight;
  },
};

let flushInFlight: Promise<{ synced: number; rejected: number; remaining: number }> | null = null;

async function flushQueue(): Promise<{ synced: number; rejected: number; remaining: number }> {
  const educatorId = getAuthenticatedEducatorId();
  let synced = 0;
  let rejected = 0;
  for (const note of getPendingNotes(undefined, educatorId)) {
    try {
      await postNote(note.attemptId, note.assistanceLevel, note.text, note.localId);
      removePendingNote(note.localId, educatorId);
      synced += 1;
    } catch (err) {
      if (!isRetryableSyncError(err)) {
        removePendingNote(note.localId, educatorId);
        rejected += 1;
        clientLogger.warn('progress.note_dropped', { attemptId: note.attemptId });
      }
    }
  }
  return { synced, rejected, remaining: getPendingNotes(undefined, educatorId).length };
}

function extractFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1] ?? null;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
