import { useEffect, useRef, useState } from 'react';
import type {
    Activity,
    Attempt,
    DifficultyLevel,
    Student,
    SubmitAttemptInput,
} from '@shared/models/index.js';
import {
    advanceQuestion,
    buildSubmitAttemptInput,
    computeAttemptSummary,
    createLearningSessionState,
    exitSessionEarly,
    getCurrentQuestion,
    learningEngineService,
    LOCAL_FEEDBACK_LATENCY_BUDGET_MS,
    type AttemptSummary,
    type FeedbackOutcome,
    type LearningSessionState,
} from '@service/learning_engine/index.js';
import { ActivityQuestionView } from './ActivityQuestionView.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';
import './LearningPlayer.css';

export interface LearningCompletionPayload {
    attemptInput: SubmitAttemptInput;
    summary: AttemptSummary;
    savedAttempt?: Attempt;
    queuedOffline: boolean;
}

export interface LearningPlayerProps {
    student: Student;
    activity: Activity;
    difficulty: DifficultyLevel;
    assignmentId?: string;
    /** Optional handoff hook for Module 4 (rewards_feedback) */
    onComplete?: (payload: LearningCompletionPayload) => void;
    /** Return to the Educator Dashboard */
    onExit: () => void;
    /** Toggle initial visibility of the <100 ms local latency proof badge */
    defaultShowLatencyBadge?: boolean;
}

type PersistenceStatus = 'idle' | 'saving' | 'saved' | 'offline_queued';

const FEEDBACK_CLASS: Record<FeedbackOutcome, string> = {
    POSITIVE: 'lp-feedback-positive',
    CORRECTIVE_RETRY: 'lp-feedback-retry',
    SUPPORTIVE_ADVANCE: 'lp-feedback-supportive',
};

export function LearningPlayer({
    student,
    activity,
    difficulty,
    assignmentId,
    onComplete,
    onExit,
    defaultShowLatencyBadge = false,
}: LearningPlayerProps) {
    const [sessionState, setSessionState] = useState<LearningSessionState>(() =>
        createLearningSessionState({
            activity,
            difficulty,
            studentId: student.id,
            assignmentId,
        }),
    );
    const [audioEnabled, setAudioEnabled] = useState<boolean>(student.preferences.audioEnabled);
    const [showLatencyBadge, setShowLatencyBadge] = useState<boolean>(defaultShowLatencyBadge);
    const [confirmingExit, setConfirmingExit] = useState<boolean>(false);
    const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('idle');

    const sessionIdRef = useRef<string | undefined>(undefined);
    const hasPersistedRef = useRef<boolean>(false);

    // Sync audio setting if the student's preferences prop updates
    useEffect(() => {
        setAudioEnabled(student.preferences.audioEnabled);
    }, [student.preferences.audioEnabled]);

    // Start a backend learning session (best-effort so offline gameplay still works)
    useEffect(() => {
        let cancelled = false;
        learningEngineService
            .startSession(student.id)
            .then((session) => {
                if (!cancelled) {
                    sessionIdRef.current = session.id;
                }
            })
            .catch(() => {
                // Offline or unreachable backend: continue locally without blocking the learner
            });

        return () => {
            cancelled = true;
            stopSpeech();
        };
    }, [student.id]);

    async function persistOutcome(finalState: LearningSessionState) {
        if (hasPersistedRef.current) return;
        hasPersistedRef.current = true;
        setPersistenceStatus('saving');

        const summary = computeAttemptSummary(finalState);
        const attemptInput = buildSubmitAttemptInput({
            ...finalState,
            sessionId: sessionIdRef.current ?? finalState.sessionId,
        });

        try {
            const res = await learningEngineService.submitAttempt(attemptInput);
            if (res.queuedOffline) {
                setPersistenceStatus('offline_queued');
                onComplete?.({
                    attemptInput,
                    summary,
                    queuedOffline: true,
                });
                return;
            }
            if (sessionIdRef.current) {
                await learningEngineService.endSession(sessionIdRef.current).catch(() => {
                    // Non-fatal if closing session fails after attempt was already saved
                });
            }
            setPersistenceStatus('saved');
            onComplete?.({
                attemptInput,
                summary,
                savedAttempt: res.attempt,
                queuedOffline: false,
            });
        } catch {
            setPersistenceStatus('offline_queued');
            onComplete?.({
                attemptInput,
                summary,
                queuedOffline: true,
            });
        }
    }

    function handleSelectOption(optionId: string) {
        const nextState = learningEngineService.submitAnswerWithMetrics(sessionState, optionId);
        setSessionState(nextState);
        setConfirmingExit(false);

        if (audioEnabled && nextState.lastEvaluation) {
            speakPrompt(nextState.lastEvaluation.feedbackMessage, true);
        }
    }

    function handleAdvance() {
        stopSpeech();
        const nextState = advanceQuestion(sessionState);
        setSessionState(nextState);

        if (nextState.status === 'COMPLETED') {
            void persistOutcome(nextState);
        }
    }

    function handleConfirmEarlyExit() {
        stopSpeech();
        setConfirmingExit(false);
        const incompleteState = exitSessionEarly(sessionState);
        setSessionState(incompleteState);
        void persistOutcome(incompleteState);
    }

    const currentQuestion = getCurrentQuestion(sessionState);
    const summary = computeAttemptSummary(sessionState);
    const totalQuestions = sessionState.questions.length;
    const completedCount = sessionState.responses.length;
    const progressPct =
        totalQuestions > 0 ? Math.min(100, Math.round((completedCount / totalQuestions) * 100)) : 100;
    const isLastQuestion = sessionState.currentQuestionIndex + 1 >= totalQuestions;

    const shellClasses = [
        'lp-shell',
        student.preferences.visualHighContrast ? 'lp-high-contrast' : '',
        student.preferences.animationEnabled ? 'lp-animated' : '',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <div className={shellClasses} data-testid="learning-player">
            <header className="lp-topbar">
                <div className="lp-learner-chip">
                    <span
                        className="lp-avatar-dot"
                        style={{ backgroundColor: student.avatarColor }}
                        aria-hidden="true"
                    >
                        {student.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                        <div className="lp-learner-name">{student.displayName}</div>
                        <div className="lp-activity-title">
                            {activity.title} • {difficulty}
                        </div>
                    </div>
                </div>

                <div className="lp-topbar-actions">
                    <button
                        type="button"
                        className="btn lp-dev-toggle"
                        onClick={() => setAudioEnabled((prev) => !prev)}
                        aria-pressed={audioEnabled}
                    >
                        {audioEnabled ? '🔊 Audio: On' : '🔇 Audio: Off'}
                    </button>

                    <button
                        type="button"
                        className="btn lp-dev-toggle"
                        onClick={() => setShowLatencyBadge((prev) => !prev)}
                        aria-pressed={showLatencyBadge}
                    >
                        {showLatencyBadge ? 'Hide Latency' : 'Latency Info'}
                    </button>

                    {sessionState.status === 'IN_PROGRESS' && (
                        <button
                            type="button"
                            className="btn lp-exit-btn"
                            onClick={() => setConfirmingExit((prev) => !prev)}
                        >
                            Pause &amp; Exit
                        </button>
                    )}
                </div>
            </header>

            <div className="lp-progress-wrap">
                <div className="lp-progress-header">
                    <span>
                        {sessionState.status === 'IN_PROGRESS'
                            ? `Question ${Math.min(sessionState.currentQuestionIndex + 1, totalQuestions)} of ${totalQuestions}`
                            : sessionState.status === 'COMPLETED'
                                ? 'Activity Complete'
                                : 'Session Paused'}
                    </span>
                    <span>{progressPct}%</span>
                </div>
                <div
                    className="lp-progress-track"
                    role="progressbar"
                    aria-valuenow={progressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                >
                    <div className="lp-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
            </div>

            <main className="lp-main">
                {confirmingExit && sessionState.status === 'IN_PROGRESS' && (
                    <div className="lp-confirm-bar" role="alert">
                        <span>
                            <strong>Need a break?</strong> Progress from {completedCount} answered question(s)
                            will be saved as incomplete.
                        </span>
                        <div className="lp-topbar-actions">
                            <button
                                type="button"
                                className="btn"
                                onClick={() => setConfirmingExit(false)}
                            >
                                Keep Going
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleConfirmEarlyExit}
                            >
                                Save &amp; Exit
                            </button>
                        </div>
                    </div>
                )}

                {sessionState.status === 'IN_PROGRESS' && currentQuestion ? (
                    <>
                        <ActivityQuestionView
                            activityType={activity.type}
                            question={currentQuestion}
                            audioEnabled={audioEnabled}
                            disabled={sessionState.awaitingAdvance}
                            lastEvaluation={sessionState.lastEvaluation}
                            onSelectOption={handleSelectOption}
                        />

                        {sessionState.lastEvaluation && (
                            <div
                                className={`lp-feedback-banner ${FEEDBACK_CLASS[sessionState.lastEvaluation.outcome]}`}
                                role="status"
                                aria-live="polite"
                            >
                                <div>
                                    <p className="lp-feedback-text">{sessionState.lastEvaluation.feedbackMessage}</p>
                                    {sessionState.lastEvaluation.outcome === 'CORRECTIVE_RETRY' && (
                                        <p className="lp-feedback-sub">
                                            {sessionState.lastEvaluation.retriesRemaining === 1
                                                ? '1 try left on this question.'
                                                : `${sessionState.lastEvaluation.retriesRemaining} tries left on this question.`}
                                        </p>
                                    )}
                                </div>

                                {sessionState.awaitingAdvance && (
                                    <button
                                        type="button"
                                        className="btn btn-primary lp-next-btn"
                                        onClick={handleAdvance}
                                    >
                                        {isLastQuestion ? 'Finish Activity' : 'Next Question →'}
                                    </button>
                                )}
                            </div>
                        )}

                        {showLatencyBadge && (
                            <div className="lp-latency-badge" data-testid="latency-badge">
                                {sessionState.lastLatencyMs !== null ? (
                                    <span
                                        className={
                                            sessionState.lastLatencyMs < LOCAL_FEEDBACK_LATENCY_BUDGET_MS
                                                ? 'lp-latency-ok'
                                                : 'lp-latency-warn'
                                        }
                                    >
                                        Local feedback: {sessionState.lastLatencyMs} ms (budget &lt;{' '}
                                        {LOCAL_FEEDBACK_LATENCY_BUDGET_MS} ms)
                                    </span>
                                ) : (
                                    <span>Local feedback: waiting for answer…</span>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <section className="lp-summary-card" aria-label="Session summary">
                        <h2>
                            {sessionState.status === 'COMPLETED'
                                ? `Well done, ${student.displayName}!`
                                : `Progress saved for ${student.displayName}`}
                        </h2>
                        <p className="lp-activity-title">
                            {sessionState.status === 'COMPLETED'
                                ? `You finished ${activity.title}.`
                                : `You paused ${activity.title}. You can continue again anytime.`}
                        </p>

                        <div className="lp-summary-stats">
                            <div className="lp-stat-box">
                                <span className="lp-stat-value">
                                    {summary.correctCount}/{summary.totalQuestions}
                                </span>
                                <span className="lp-stat-label">Correct</span>
                            </div>
                            <div className="lp-stat-box">
                                <span className="lp-stat-value">{Math.round(summary.accuracy)}%</span>
                                <span className="lp-stat-label">Accuracy</span>
                            </div>
                            <div className="lp-stat-box">
                                <span className="lp-stat-value">{summary.retries}</span>
                                <span className="lp-stat-label">Retries</span>
                            </div>
                        </div>

                        <p className="lp-sync-note" role="status">
                            {persistenceStatus === 'saving' && 'Saving session results…'}
                            {persistenceStatus === 'saved' && 'Results saved to MindSpark.'}
                            {persistenceStatus === 'offline_queued' &&
                                'Offline mode: progress kept locally and queued for sync.'}
                        </p>

                        <div className="lp-summary-actions">
                            <button
                                type="button"
                                className="btn btn-primary lp-next-btn"
                                onClick={onExit}
                            >
                                Back to Dashboard
                            </button>
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}