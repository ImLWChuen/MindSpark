import type { ActivityQuestion } from '@shared/models/index.js';

export const LOCAL_FEEDBACK_LATENCY_BUDGET_MS = 100;

export type FeedbackOutcome =
    | 'POSITIVE'
    | 'CORRECTIVE_RETRY'
    | 'SUPPORTIVE_ADVANCE';

export interface AnswerEvaluation {
    questionId: string;
    selectedOptionId: string;
    isCorrect: boolean;
    outcome: FeedbackOutcome;
    feedbackMessage: string;
    shouldAdvance: boolean;
    retryCount: number;
    nextRetryCount: number;
    retriesRemaining: number;
    /** Click-to-feedback local evaluation time in ms (target: < 100 ms) */
    evaluationLatencyMs: number;
    withinLatencyBudget: boolean;
}

export function evaluateAnswer(
    question: ActivityQuestion,
    selectedOptionId: string,
    currentRetryCount = 0,
): AnswerEvaluation {
    const startedAt = performance.now();

    const isCorrect = selectedOptionId === question.correctOptionId;
    const maxRetries = Math.max(0, question.maxRetries);
    const safeRetryCount = Math.max(0, currentRetryCount);
    const retriesRemaining = Math.max(0, maxRetries - safeRetryCount);

    let outcome: FeedbackOutcome;
    let feedbackMessage: string;
    let shouldAdvance: boolean;
    let nextRetryCount: number;

    if (isCorrect) {
        outcome = 'POSITIVE';
        feedbackMessage = 'Great job! You got it right!';
        shouldAdvance = true;
        nextRetryCount = safeRetryCount;
    } else if (retriesRemaining > 0) {
        outcome = 'CORRECTIVE_RETRY';
        feedbackMessage = question.hintText ? `Almost there! Hint: ${question.hintText}` : 'Good try! Lets try one more time. ';
        shouldAdvance = false;
        nextRetryCount = safeRetryCount + 1;
    } else {
        const correctOption = question.options.find(
            (opt) => opt.id === question.correctOptionId,
        );
        outcome = 'SUPPORTIVE_ADVANCE';
        feedbackMessage = correctOption ? `Nice try! The answer is "${correctOption.label}". Lets move to the next one!` : 'Nice try! Lets move to the next one!';
        shouldAdvance = true;
        nextRetryCount = safeRetryCount;
    }

    const evaluationLatencyMs = Number((performance.now() - startedAt).toFixed(3));

    return {
        questionId: question.id,
        selectedOptionId,
        isCorrect,
        outcome,
        feedbackMessage,
        shouldAdvance,
        retryCount: safeRetryCount,
        nextRetryCount,
        retriesRemaining: isCorrect ? retriesRemaining : Math.max(0, retriesRemaining),
        evaluationLatencyMs,
        withinLatencyBudget: evaluationLatencyMs < LOCAL_FEEDBACK_LATENCY_BUDGET_MS,
    };
}