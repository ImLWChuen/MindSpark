/**
 * client/src/service/learning_engine
 * Responsibility: Instant (<100ms) local answer evaluation, retry loop management,
 * and attempt payload assembly for online/offline persistence.
 */
import type { Attempt, Session, SubmitAttemptInput } from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
    submitAnswer,
    type LearningSessionState,
} from './sessionState.js';

export const CLIENT_LEARNING_ENGINE_PACKAGE = 'service.learning_engine';

export * from './evaluator.js';
export * from './sessionState.js';

export interface StartSessionResponse {
    session: Session;
}

export interface SubmitAttemptResponse {
    attempt: Attempt;
    duplicate?: boolean;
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
        const res = await apiFetch<StartSessionResponse>('/sessions', {
            method: 'POST',
            body: JSON.stringify({
                studentId,
                deviceId: deviceId ?? getDeviceId(),
            }),
        });
        return res.session;
    },

    async endSession(sessionId: string): Promise<Session> {
        const res = await apiFetch<StartSessionResponse>(`/sessions/${sessionId}/end`, {
            method: 'PATCH',
        });
        return res.session;
    },

    async submitAttempt(input: SubmitAttemptInput): Promise<SubmitAttemptResponse> {
        return apiFetch<SubmitAttemptResponse>('/attempts', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    },
};