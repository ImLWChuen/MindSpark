/**
 * client/src/service/learning_engine
 * Responsibility: Instant (<100ms) local answer evaluation, retry loop management,
 * and attempt payload assembly for online/offline persistence.
 */
import type {
  Attempt,
  DifficultyLevel,
  Session,
  SubmitAttemptInput,
} from '@shared/models/index.js';
import { apiFetch, isLearnerSessionActive, learnerApiFetch } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import { submitAnswer, type LearningSessionState } from './sessionState.js';
import {
  enqueueOfflineAttempt,
  getOfflineAttemptQueue,
  removeOfflineAttempt,
} from './offlineQueue.js';
import type { PausedSessionCheckpoint } from './pausedSessions.js';

export const CLIENT_LEARNING_ENGINE_PACKAGE = 'service.learning_engine';

export * from './evaluator.js';
export * from './sessionState.js';
export * from './offlineQueue.js';
export * from './pausedSessions.js';

export interface StartSessionResponse {
  session: Session;
}

export interface SubmitAttemptResponse {
  attempt?: Attempt;
  duplicate?: boolean;
  queuedOffline?: boolean;
}

function getDeviceId(): string {
  const key = 'ppdk_device_id';
  if (typeof globalThis.localStorage?.getItem === 'function') {
    const existing = globalThis.localStorage.getItem(key);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `device-${Date.now()}`;
    globalThis.localStorage.setItem(key, created);
    return created;
  }
  return 'web-client';
}

function isOfflineOrTransientError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof ApiClientError) {
    // Queue on network/timeout errors and server errors (5xx), but do not hide 4xx client/auth errors
    return err.status === 0 || err.status === 408 || err.status >= 500 || err.retryable;
  }
  // Network/fetch failure (e.g. TypeError: Failed to fetch)
  return true;
}

export const learningEngineService = {
  /**
   * Evaluates an answer locally and logs click-to-feedback latency (<100 ms budget).
   */
  submitAnswerWithMetrics(
    state: LearningSessionState,
    selectedOptionId: string,
  ): LearningSessionState {
    const nextState = submitAnswer(state, selectedOptionId);
    const evaluation = nextState.lastEvaluation;

    if (evaluation) {
      clientLogger.info('learning_engine.local_feedback', {
        questionId: evaluation.questionId,
        outcome: evaluation.outcome,
        latencyMs: evaluation.evaluationLatencyMs,
        withinBudget: evaluation.withinLatencyBudget,
      });
    }

    return nextState;
  },

  async startSession(studentId: string, deviceId?: string): Promise<Session> {
    const resolvedDeviceId = deviceId ?? getDeviceId();
    if (isLearnerSessionActive()) {
      const res = await learnerApiFetch<StartSessionResponse>('/learner-auth/me/sessions', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          deviceId: resolvedDeviceId,
          source: 'HOME',
        }),
      });
      return res.session;
    }
    const res = await apiFetch<StartSessionResponse>('/sessions', {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        deviceId: resolvedDeviceId,
        source: 'CLASSROOM',
      }),
    });
    return res.session;
  },

  async endSession(sessionId: string): Promise<Session> {
    if (isLearnerSessionActive()) {
      const res = await learnerApiFetch<StartSessionResponse>(
        `/learner-auth/me/sessions/${encodeURIComponent(sessionId)}/end`,
        { method: 'PATCH' },
      );
      return res.session;
    }
    const res = await apiFetch<StartSessionResponse>(`/sessions/${sessionId}/end`, {
      method: 'PATCH',
    });
    return res.session;
  },

  async getLatestIncompleteCheckpoint(params: {
    studentId: string;
    activityId: string;
    difficulty: DifficultyLevel;
    assignmentId?: string;
    totalQuestions: number;
  }): Promise<PausedSessionCheckpoint | null> {
    const res = isLearnerSessionActive()
      ? await learnerApiFetch<{ attempts: Attempt[] }>('/learner-auth/me/attempts')
      : await apiFetch<{ attempts: Attempt[] }>(
          `/attempts/student/${encodeURIComponent(params.studentId)}`,
        );
    const match = res.attempts.find(
      (a) =>
        a.status === 'INCOMPLETE' &&
        a.activityId === params.activityId &&
        a.difficulty === params.difficulty &&
        (!params.assignmentId || a.assignmentId === params.assignmentId),
    );
    if (!match || match.responses.length === 0) {
      return null;
    }
    const dedupedResponses = Array.from(
      new Map(match.responses.map((r) => [r.questionId, r])).values(),
    );
    if (dedupedResponses.length === 0 || dedupedResponses.length >= params.totalQuestions) {
      return null;
    }
    return {
      studentId: params.studentId,
      activityId: params.activityId,
      difficulty: params.difficulty,
      assignmentId: params.assignmentId,
      currentQuestionIndex: dedupedResponses.length,
      currentRetryCount: 0,
      responses: dedupedResponses,
      startedAt: match.startedAt,
      pausedAt: match.completedAt ?? match.startedAt,
    };
  },

  async submitAttempt(input: SubmitAttemptInput): Promise<SubmitAttemptResponse> {
    const learnerMode = isLearnerSessionActive();
    const taggedInput: SubmitAttemptInput = {
      ...input,
      source: input.source ?? (learnerMode ? 'HOME' : 'CLASSROOM'),
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineAttempt(taggedInput);
      clientLogger.warn('learning_engine.offline_queued', { clientId: taggedInput.clientId });
      return { queuedOffline: true };
    }

    try {
      const res = learnerMode
        ? await learnerApiFetch<{ attempt: Attempt; duplicate?: boolean }>(
            '/learner-auth/me/attempts',
            {
              method: 'POST',
              body: JSON.stringify(taggedInput),
            },
          )
        : await apiFetch<{ attempt: Attempt; duplicate?: boolean }>('/attempts', {
            method: 'POST',
            body: JSON.stringify(taggedInput),
          });
      return { attempt: res.attempt, duplicate: res.duplicate, queuedOffline: false };
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        enqueueOfflineAttempt(taggedInput);
        clientLogger.warn('learning_engine.offline_queued', { clientId: taggedInput.clientId });
        return { queuedOffline: true };
      }
      throw err;
    }
  },

  async flushOfflineAttempts(studentId?: string): Promise<{ synced: number; remaining: number }> {
    const learnerMode = isLearnerSessionActive();
    const pending = getOfflineAttemptQueue(studentId);
    let synced = 0;

    for (const item of pending) {
      const recordedSource = item.source ?? 'CLASSROOM';
      // Defer entries incompatible with the active auth channel so recorded source is never altered
      if (learnerMode && recordedSource !== 'HOME') {
        continue;
      }
      if (!learnerMode && recordedSource === 'HOME') {
        continue;
      }
      try {
        if (learnerMode) {
          await learnerApiFetch<{ attempt: Attempt; duplicate?: boolean }>(
            '/learner-auth/me/attempts',
            {
              method: 'POST',
              body: JSON.stringify({ ...item, source: 'HOME' }),
            },
          );
        } else {
          await apiFetch<{ attempt: Attempt; duplicate?: boolean }>('/attempts', {
            method: 'POST',
            body: JSON.stringify({ ...item, source: 'CLASSROOM' }),
          });
        }
        if (item.sessionId) {
          try {
            await this.endSession(item.sessionId);
          } catch (err) {
            // Retain item for retry if session closure failed due to a transient/offline error.
            if (isOfflineOrTransientError(err)) {
              continue;
            }
          }
        }
        removeOfflineAttempt(item.clientId, item.studentId);
        synced += 1;
      } catch {
        // Keep remaining items in queue for next retry
      }
    }

    return { synced, remaining: getOfflineAttemptQueue(studentId).length };
  },
};
