import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type {
  Activity,
  AssignmentStatus,
  Attempt,
  DifficultyLevel,
  Student,
  SubmitAttemptInput,
} from '@shared/models/index.js';
import {
  advanceQuestion,
  buildSubmitAttemptInput,
  clearPausedSessionCheckpoint,
  computeAttemptSummary,
  createLearningSessionState,
  exitSessionEarly,
  getCurrentQuestion,
  getPausedSessionCheckpoint,
  learningEngineService,
  LOCAL_FEEDBACK_LATENCY_BUDGET_MS,
  resumeLearningSessionState,
  savePausedSessionCheckpoint,
  type AttemptSummary,
  type FeedbackOutcome,
  type LearningSessionState,
  type PausedSessionCheckpoint,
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
  /** Optional assignment status from Dashboard so prior INCOMPLETE DB attempts can also prompt Continue/Restart */
  initialAssignmentStatus?: AssignmentStatus;
  /** Optional handoff hook for Module 4 (rewards_feedback) */
  onComplete?: (payload: LearningCompletionPayload) => void;
  /** Return to the Educator Dashboard */
  onExit: () => void;
  /** Toggle initial visibility of the <100 ms local latency proof badge */
  defaultShowLatencyBadge?: boolean;
}

type PersistenceStatus = 'idle' | 'saving' | 'saved' | 'offline_queued' | 'failed';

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
  initialAssignmentStatus,
  onComplete,
  onExit,
  defaultShowLatencyBadge = false,
}: LearningPlayerProps) {
  const [pendingCheckpoint, setPendingCheckpoint] = useState<PausedSessionCheckpoint | null>(() => {
    const saved = getPausedSessionCheckpoint({
      studentId: student.id,
      activityId: activity.id,
      difficulty,
      assignmentId,
    });
    const total = (activity.questionsByDifficulty[difficulty] ?? []).length;
    if (
      saved &&
      saved.responses.length > 0 &&
      saved.currentQuestionIndex > 0 &&
      saved.currentQuestionIndex < total
    ) {
      return saved;
    }
    return null;
  });
  const [checkingSavedProgress, setCheckingSavedProgress] = useState<boolean>(
    () =>
      !pendingCheckpoint &&
      initialAssignmentStatus === 'INCOMPLETE' &&
      (activity.questionsByDifficulty[difficulty] ?? []).length > 1,
  );
  const [savedResumeQuestionNumber, setSavedResumeQuestionNumber] = useState<number | null>(null);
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
  const [persistError, setPersistError] = useState<string | null>(null);

  const hasQuestions = sessionState.questions.length > 0;
  const sessionIdRef = useRef<string | undefined>(undefined);
  const startSessionPromiseRef = useRef<Promise<string | undefined> | null>(null);
  const hasPersistedRef = useRef<boolean>(false);
  const gameplayEndedRef = useRef<boolean>(false);
  const sessionClosedRef = useRef<boolean>(false);

  // Sync audio setting if the student's preferences prop updates
  useEffect(() => {
    setAudioEnabled(student.preferences.audioEnabled);
  }, [student.preferences.audioEnabled]);

  // If assignment is INCOMPLETE in DB (e.g., paused earlier or on another device), recover progress for Continue/Restart
  useEffect(() => {
    if (!checkingSavedProgress) return;
    let cancelled = false;
    learningEngineService
      .getLatestIncompleteCheckpoint({
        studentId: student.id,
        activityId: activity.id,
        difficulty,
        assignmentId,
        totalQuestions: sessionState.questions.length,
      })
      .then((remoteCheckpoint) => {
        if (cancelled) return;
        if (remoteCheckpoint) {
          savePausedSessionCheckpoint(remoteCheckpoint);
          setPendingCheckpoint(remoteCheckpoint);
        }
      })
      .catch(() => {
        // Offline or unreachable: proceed directly to Question 1
      })
      .finally(() => {
        if (!cancelled) {
          setCheckingSavedProgress(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    checkingSavedProgress,
    student.id,
    activity.id,
    difficulty,
    assignmentId,
    sessionState.questions.length,
  ]);

  // Start a backend learning session once gameplay is active (wait while educator chooses Continue vs Restart)
  useEffect(() => {
    if (!hasQuestions || checkingSavedProgress || pendingCheckpoint) return;

    let cancelled = false;
    const startPromise = learningEngineService
      .startSession(student.id)
      .then((session) => {
        sessionIdRef.current = session.id;
        if ((cancelled || gameplayEndedRef.current) && !sessionClosedRef.current) {
          sessionClosedRef.current = true;
          void learningEngineService.endSession(session.id).catch(() => {
            // Best-effort cleanup when session resolves after unmount or local completion
          });
        }
        return session.id;
      })
      .catch(() => undefined);

    startSessionPromiseRef.current = startPromise;

    return () => {
      cancelled = true;
      stopSpeech();
    };
  }, [student.id, hasQuestions, checkingSavedProgress, pendingCheckpoint]);

  async function persistOutcome(finalState: LearningSessionState) {
    if (hasPersistedRef.current) return;
    hasPersistedRef.current = true;
    gameplayEndedRef.current = true;
    setPersistenceStatus('saving');
    setPersistError(null);

    if (!sessionIdRef.current && startSessionPromiseRef.current) {
      await Promise.race([
        startSessionPromiseRef.current,
        new Promise<undefined>((resolve) => {
          window.setTimeout(() => resolve(undefined), 1500);
        }),
      ]);
    }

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
      if (sessionIdRef.current && !sessionClosedRef.current) {
        sessionClosedRef.current = true;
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
    } catch (err) {
      hasPersistedRef.current = false;
      setPersistenceStatus('failed');
      setPersistError(
        err instanceof Error ? err.message : 'Unable to save session results. Please try again.',
      );
    }
  }

  function handleSelectOption(optionId: string, hasOptionAudio = false) {
    const nextState = learningEngineService.submitAnswerWithMetrics(sessionState, optionId);
    setSessionState(nextState);
    setConfirmingExit(false);

    // Auto-save checkpoint once a question is answered so leaving or refreshing still prompts Continue vs Restart
    const nextResumeIndex = nextState.awaitingAdvance
      ? nextState.currentQuestionIndex + 1
      : nextState.currentQuestionIndex;
    if (
      nextState.responses.length > 0 &&
      nextResumeIndex > 0 &&
      nextResumeIndex < nextState.questions.length
    ) {
      savePausedSessionCheckpoint({
        studentId: student.id,
        activityId: activity.id,
        difficulty,
        assignmentId,
        currentQuestionIndex: nextResumeIndex,
        currentRetryCount: nextState.awaitingAdvance ? 0 : nextState.currentRetryCount,
        responses: nextState.responses,
        startedAt: nextState.startedAt,
        pausedAt: new Date().toISOString(),
      });
    }

    if (audioEnabled && nextState.lastEvaluation) {
      speakPrompt(nextState.lastEvaluation.feedbackMessage, true, !hasOptionAudio);
    }
  }

  function handleContinuePausedSession() {
    if (!pendingCheckpoint) return;
    setSessionState(
      resumeLearningSessionState(
        {
          activity,
          difficulty,
          studentId: student.id,
          assignmentId,
        },
        pendingCheckpoint,
      ),
    );
    setPendingCheckpoint(null);
  }

  function handleRestartFromBeginning() {
    clearPausedSessionCheckpoint({
      studentId: student.id,
      activityId: activity.id,
      difficulty,
      assignmentId,
    });
    setSessionState(
      createLearningSessionState({
        activity,
        difficulty,
        studentId: student.id,
        assignmentId,
      }),
    );
    setPendingCheckpoint(null);
  }

  function handleAdvance() {
    stopSpeech();
    const nextState = advanceQuestion(sessionState);
    setSessionState(nextState);

    if (nextState.status === 'COMPLETED') {
      clearPausedSessionCheckpoint({
        studentId: student.id,
        activityId: activity.id,
        difficulty,
        assignmentId,
      });
      void persistOutcome(nextState);
    }
  }

  function handleConfirmEarlyExit() {
    stopSpeech();
    setConfirmingExit(false);
    const resumeIndex = sessionState.awaitingAdvance
      ? sessionState.currentQuestionIndex + 1
      : sessionState.currentQuestionIndex;
    const checkpointKey = {
      studentId: student.id,
      activityId: activity.id,
      difficulty,
      assignmentId,
    };

    if (
      sessionState.responses.length > 0 &&
      resumeIndex > 0 &&
      resumeIndex < sessionState.questions.length
    ) {
      savePausedSessionCheckpoint({
        ...checkpointKey,
        currentQuestionIndex: resumeIndex,
        currentRetryCount: sessionState.awaitingAdvance ? 0 : sessionState.currentRetryCount,
        responses: sessionState.responses,
        startedAt: sessionState.startedAt,
        pausedAt: new Date().toISOString(),
      });
      setSavedResumeQuestionNumber(resumeIndex + 1);
    } else {
      clearPausedSessionCheckpoint(checkpointKey);
      setSavedResumeQuestionNumber(null);
    }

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
            className="btn lp-dev-toggle ms-icon-inline"
            onClick={() => setAudioEnabled((prev) => !prev)}
            aria-pressed={audioEnabled}
          >
            {audioEnabled ? (
              <>
                <Volume2 size={16} strokeWidth={2} aria-hidden="true" />
                <span>Audio: On</span>
              </>
            ) : (
              <>
                <VolumeX size={16} strokeWidth={2} aria-hidden="true" />
                <span>Audio: Off</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="btn lp-dev-toggle"
            onClick={() => setShowLatencyBadge((prev) => !prev)}
            aria-pressed={showLatencyBadge}
          >
            {showLatencyBadge ? 'Hide Latency' : 'Latency Info'}
          </button>

          {!checkingSavedProgress &&
            !pendingCheckpoint &&
            sessionState.status === 'IN_PROGRESS' && (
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
            {pendingCheckpoint
              ? `Paused at Question ${pendingCheckpoint.currentQuestionIndex + 1} of ${totalQuestions}`
              : sessionState.status === 'IN_PROGRESS'
                ? `Question ${Math.min(sessionState.currentQuestionIndex + 1, totalQuestions)} of ${totalQuestions}`
                : sessionState.status === 'COMPLETED'
                  ? 'Activity Complete'
                  : 'Session Paused'}
          </span>
          <span>
            {pendingCheckpoint && totalQuestions > 0
              ? `${Math.min(100, Math.round((pendingCheckpoint.responses.length / totalQuestions) * 100))}%`
              : `${progressPct}%`}
          </span>
        </div>
        <div
          className="lp-progress-track"
          role="progressbar"
          aria-valuenow={
            pendingCheckpoint && totalQuestions > 0
              ? Math.min(
                  100,
                  Math.round((pendingCheckpoint.responses.length / totalQuestions) * 100),
                )
              : progressPct
          }
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="lp-progress-fill"
            style={{
              width: `${
                pendingCheckpoint && totalQuestions > 0
                  ? Math.min(
                      100,
                      Math.round((pendingCheckpoint.responses.length / totalQuestions) * 100),
                    )
                  : progressPct
              }%`,
            }}
          />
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
                className="btn lp-confirm-btn"
                onClick={() => setConfirmingExit(false)}
              >
                Keep Going
              </button>
              <button
                type="button"
                className="btn btn-primary lp-confirm-btn"
                onClick={handleConfirmEarlyExit}
              >
                Save &amp; Exit
              </button>
            </div>
          </div>
        )}

        {!hasQuestions ? (
          <section className="lp-summary-card" aria-label="No questions available">
            <h2>No questions available</h2>
            <p className="lp-activity-title">
              {activity.title} does not have any questions configured for {difficulty} yet.
            </p>
            <div className="lp-summary-actions">
              <button type="button" className="btn btn-primary lp-next-btn" onClick={onExit}>
                Back to Dashboard
              </button>
            </div>
          </section>
        ) : checkingSavedProgress ? (
          <section className="lp-summary-card lp-resume-card" aria-label="Checking saved progress">
            <h2>Checking previous progress…</h2>
            <p className="lp-resume-subtitle">
              Looking for saved progress in <strong>{activity.title}</strong> for{' '}
              {student.displayName}.
            </p>
          </section>
        ) : pendingCheckpoint ? (
          <section
            className="lp-summary-card lp-resume-card"
            aria-label="Continue or restart session"
          >
            <span className="lp-type-pill">Educator Decision</span>
            <h2>Paused session found for {student.displayName}</h2>
            <p className="lp-resume-subtitle">
              {pendingCheckpoint.responses.length} of {totalQuestions} question(s) already answered
              in <strong>{activity.title}</strong>. Do you want to continue from Question{' '}
              {pendingCheckpoint.currentQuestionIndex + 1} or restart from Question 1?
            </p>
            <div className="lp-summary-actions">
              <button
                type="button"
                className="btn btn-primary lp-next-btn"
                onClick={handleContinuePausedSession}
              >
                Continue from Question {pendingCheckpoint.currentQuestionIndex + 1}
              </button>
              <button
                type="button"
                className="btn lp-next-btn"
                onClick={handleRestartFromBeginning}
              >
                Restart from Question 1
              </button>
            </div>
            <button type="button" className="ms-link-btn" onClick={onExit}>
              Back to Dashboard
            </button>
          </section>
        ) : sessionState.status === 'IN_PROGRESS' && currentQuestion ? (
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
                : savedResumeQuestionNumber
                  ? `You paused ${activity.title}. Next time you click Start, you can continue from Question ${savedResumeQuestionNumber} or restart from Question 1.`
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
              {persistenceStatus === 'failed' &&
                (persistError ?? 'Could not save results. Please retry.')}
            </p>

            <div className="lp-summary-actions">
              {persistenceStatus === 'failed' && (
                <button
                  type="button"
                  className="btn lp-next-btn"
                  onClick={() => void persistOutcome(sessionState)}
                >
                  Retry Saving
                </button>
              )}
              <button type="button" className="btn btn-primary lp-next-btn" onClick={onExit}>
                Back to Dashboard
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
