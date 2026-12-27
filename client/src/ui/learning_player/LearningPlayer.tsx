import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Heart, PenTool, RotateCw, Volume2, VolumeX } from 'lucide-react';
import {
  buildDefaultSensoryConfigFromLegacy,
  deriveSuggestedTier,
  detectRapidTap,
  normalizeSensoryConfig,
  type Activity,
  type AssignmentStatus,
  type Attempt,
  type ClassroomCommandRecord,
  type DifficultyLevel,
  type LearningEventType,
  type SensoryConfig,
  type Student,
  type SubmitAttemptInput,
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
  requeueCurrentCardToEnd,
  resumeLearningSessionState,
  savePausedSessionCheckpoint,
  type AttemptSummary,
  type FeedbackOutcome,
  type LearningSessionState,
  type PausedSessionCheckpoint,
} from '@service/learning_engine/index.js';
import { offlineSyncManager } from '@service/sync_manager/index.js';
import { classroomService } from '@service/classroom_service/index.js';
import { SectionErrorBoundary } from '@infra/error_handling/index.js';
import { useDialogFocus } from '@ui/motion/index.js';
import { ActivityQuestionView } from './ActivityQuestionView.js';
import { CalmCornerModal } from './CalmCornerModal.js';
import { GlobalPauseOverlay } from './GlobalPauseOverlay.js';
import { speakPrompt, stopSpeech } from './audioPrompt.js';
import './LearningPlayer.css';

const WhiteboardView = lazy(() =>
  import('@ui/whiteboard/WhiteboardView.js').then((m) => ({
    default: m.WhiteboardView,
  })),
);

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
  /** Authenticated account ID for scoping/isolating any in-session whiteboard drafts */
  ownerAccountId?: string;
  /** Optional assignment status from Dashboard so prior INCOMPLETE DB attempts can also prompt Continue/Restart */
  initialAssignmentStatus?: AssignmentStatus;
  /** Optional handoff hook for Module 4 (rewards_feedback) */
  onComplete?: (payload: LearningCompletionPayload) => void;
  /** Return to the Educator Dashboard */
  onExit: () => void;
  /** Toggle initial visibility of the <100 ms local latency proof badge */
  defaultShowLatencyBadge?: boolean;
}

function WhiteboardDrawerDialog({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ containerRef: drawerRef, onClose });

  return (
    <div
      className="ms-wb-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Session Whiteboard"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        style={{ width: 'min(1080px, 100%)', display: 'flex', justifyContent: 'center' }}
      >
        {children}
      </div>
    </div>
  );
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
  ownerAccountId = 'session',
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
  const [calmCornerOpen, setCalmCornerOpen] = useState<boolean>(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState<boolean>(false);
  const [activePauseCommand, setActivePauseCommand] = useState<ClassroomCommandRecord | null>(null);
  const [liveTeacherHint, setLiveTeacherHint] = useState<string | null>(null);
  const [unlockedModuleNotice, setUnlockedModuleNotice] = useState<string | null>(null);
  const [zeroTextMode, setZeroTextMode] = useState<boolean>(false);
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('idle');
  const [persistError, setPersistError] = useState<string | null>(null);

  const developmentalTier = student.developmentalTier ?? deriveSuggestedTier(student.ageGroup);

  const activeSensoryConfig: SensoryConfig = useMemo(() => {
    if (student.preferences.sensoryConfig) {
      return normalizeSensoryConfig(student.preferences.sensoryConfig);
    }
    return buildDefaultSensoryConfigFromLegacy({
      audioEnabled: student.preferences.audioEnabled,
      animationEnabled: student.preferences.animationEnabled,
      celebrationSoundEnabled: student.preferences.celebrationSoundEnabled,
      visualHighContrast: student.preferences.visualHighContrast,
    });
  }, [student.preferences]);

  const hasQuestions = sessionState.questions.length > 0;
  const sessionIdRef = useRef<string | undefined>(undefined);
  const startSessionPromiseRef = useRef<Promise<string | undefined> | null>(null);
  const hasPersistedRef = useRef<boolean>(false);
  const gameplayEndedRef = useRef<boolean>(false);
  const sessionClosedRef = useRef<boolean>(false);
  const clientSeqRef = useRef<number>(0);
  const tapTimestampsRef = useRef<number[]>([]);
  const lastSameOptionTapRef = useRef<{ optionId: string; atMs: number } | null>(null);
  const acknowledgedCommandIdsRef = useRef<Set<string>>(new Set());
  const calmCornerStartedAtMsRef = useRef<number | null>(null);
  const currentQuestionRef = useRef<ReturnType<typeof getCurrentQuestion>>(null);

  function buildCheckpointPayload(
    state: LearningSessionState,
    resumeIndex: number,
  ): PausedSessionCheckpoint {
    const isSameCard = !state.awaitingAdvance && resumeIndex === state.currentQuestionIndex;
    return {
      studentId: student.id,
      activityId: activity.id,
      difficulty,
      assignmentId,
      currentQuestionIndex: resumeIndex,
      currentRetryCount: isSameCard ? state.currentRetryCount : 0,
      disabledOptionIds: isSameCard ? [...state.disabledOptionIds] : [],
      hintUsedForCurrentCard: isSameCard ? state.hintUsedForCurrentCard : false,
      questionOrderIds: state.questions.map((q) => q.id),
      requeueCounts: { ...state.requeueCounts },
      cardHistoryByQuestionId: { ...state.cardHistoryByQuestionId },
      responses: state.responses,
      startedAt: state.startedAt,
      pausedAt: new Date().toISOString(),
    };
  }

  function generateFallbackUuid(seq: number): string {
    const timeHex = Date.now().toString(16).padStart(12, '0').slice(-12);
    const seqHex = (seq & 0xffff).toString(16).padStart(4, '0');
    const randA = Math.floor(Math.random() * 0xffffffff)
      .toString(16)
      .padStart(8, '0');
    const randB = Math.floor(Math.random() * 0x0fff)
      .toString(16)
      .padStart(3, '0');
    const randC = (0x8000 | Math.floor(Math.random() * 0x3fff)).toString(16).padStart(4, '0');
    return `${randA}-${seqHex}-4${randB}-${randC}-${timeHex}`;
  }

  function emitTelemetry(
    eventType: LearningEventType,
    cardId: string,
    extra?: { latencyMs?: number; attemptNumber?: number; payload?: Record<string, unknown> },
  ) {
    clientSeqRef.current += 1;
    const eventId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : generateFallbackUuid(clientSeqRef.current);
    void offlineSyncManager
      .recordEvent({
        eventId,
        studentId: student.id,
        sessionId: sessionIdRef.current,
        lessonId: activity.id,
        cardId,
        timestampUtc: new Date().toISOString(),
        eventType,
        latencyMs: extra?.latencyMs,
        attemptNumber: extra?.attemptNumber,
        clientSeq: clientSeqRef.current,
        activeSensorySnapshot: activeSensoryConfig,
        payload: extra?.payload,
      })
      .catch(() => {
        // Non-blocking: local Dexie/memory queue handles offline durability
      });
  }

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
    if (calmCornerOpen || activePauseCommand) return;
    const nowMs = Date.now();
    // Motor debounce protection against accidental double-taps on the SAME option
    const lastSame = lastSameOptionTapRef.current;
    if (
      lastSame &&
      lastSame.optionId === optionId &&
      nowMs - lastSame.atMs < activeSensoryConfig.motor.tapDebounceMs
    ) {
      return;
    }
    lastSameOptionTapRef.current = { optionId, atMs: nowMs };

    // Rapid-tap observation (> 4 taps within 2 seconds) — neutral telemetry only, never punitive
    const rapidCheck = detectRapidTap(tapTimestampsRef.current, nowMs);
    tapTimestampsRef.current = rapidCheck.recentTaps;
    const activeCardId = getCurrentQuestion(sessionState)?.id ?? 'unknown-card';
    if (rapidCheck.triggered) {
      emitTelemetry('rapid_tap_detected', activeCardId, {
        payload: { tapsInWindow: rapidCheck.recentTaps.length },
      });
    }

    const nextState = learningEngineService.submitAnswerWithMetrics(sessionState, optionId);
    setSessionState(nextState);
    setConfirmingExit(false);

    if (nextState.lastEvaluation) {
      const ev = nextState.lastEvaluation;
      emitTelemetry(ev.isCorrect ? 'attempt_correct' : 'attempt_wrong', ev.questionId, {
        latencyMs: Math.round(ev.evaluationLatencyMs),
        attemptNumber: ev.retryCount + 1,
        payload: {
          assistanceType: ev.assistanceType,
          hintUsed: nextState.hintUsedForCurrentCard,
        },
      });
      if (ev.showScaffoldedHint) {
        emitTelemetry('hint_used', ev.questionId, {
          attemptNumber: ev.nextRetryCount,
          payload: { source: 'auto_after_two_wrong' },
        });
      }
    }

    // Auto-save checkpoint once a question is answered so leaving or refreshing still prompts Continue vs Restart
    const nextResumeIndex = nextState.awaitingAdvance
      ? nextState.currentQuestionIndex + 1
      : nextState.currentQuestionIndex;
    if (
      nextState.responses.length > 0 &&
      nextResumeIndex > 0 &&
      nextResumeIndex < nextState.questions.length
    ) {
      savePausedSessionCheckpoint(buildCheckpointPayload(nextState, nextResumeIndex));
    }

    if (audioEnabled && nextState.lastEvaluation) {
      speakPrompt(nextState.lastEvaluation.feedbackMessage, true, !hasOptionAudio);
    }
  }

  function handleOpenCalmCorner() {
    stopSpeech();
    calmCornerStartedAtMsRef.current = performance.now();
    const cardId = getCurrentQuestion(sessionState)?.id ?? 'session';
    const resumeIndex = sessionState.awaitingAdvance
      ? sessionState.currentQuestionIndex + 1
      : sessionState.currentQuestionIndex;
    // Checkpoint current progress so Calm Corner pauses timer without losing state
    if (sessionState.responses.length > 0 && resumeIndex < sessionState.questions.length) {
      savePausedSessionCheckpoint(buildCheckpointPayload(sessionState, resumeIndex));
    }
    emitTelemetry('calm_corner_enter', cardId, { payload: { initiatedBy: 'learner' } });
    setCalmCornerOpen(true);
  }

  function handleResumeFromCalmCorner(durationSeconds: number) {
    const cardId = getCurrentQuestion(sessionState)?.id ?? 'session';
    emitTelemetry('calm_corner_exit', cardId, {
      latencyMs: durationSeconds * 1000,
      payload: { durationSeconds, initiatedBy: 'learner' },
    });
    const breakStartedAt = calmCornerStartedAtMsRef.current;
    const breakElapsedMs =
      breakStartedAt !== null
        ? Math.max(0, performance.now() - breakStartedAt)
        : durationSeconds * 1000;
    calmCornerStartedAtMsRef.current = null;
    setCalmCornerOpen(false);
    // Shift question start timestamp by the break duration so prior thinking time is preserved
    // while the Calm Corner break itself is excluded from card latency
    setSessionState((prev) => ({
      ...prev,
      questionStartedAtMs: prev.questionStartedAtMs + breakElapsedMs,
    }));
  }

  function handleRequeueCard() {
    if (calmCornerOpen || activePauseCommand) return;
    stopSpeech();
    setLiveTeacherHint(null);
    setSessionState((prev) => {
      const next = requeueCurrentCardToEnd(prev);
      if (next.responses.length > 0 && next.currentQuestionIndex < next.questions.length) {
        savePausedSessionCheckpoint(buildCheckpointPayload(next, next.currentQuestionIndex));
      }
      return next;
    });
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
    if (calmCornerOpen || activePauseCommand) return;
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
      savePausedSessionCheckpoint(buildCheckpointPayload(sessionState, resumeIndex));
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
  currentQuestionRef.current = currentQuestion;

  // Auto-expire global pause locally even if device goes offline after receiving command
  useEffect(() => {
    if (!activePauseCommand?.expiresAt) return;
    const remainingMs = Date.parse(activePauseCommand.expiresAt) - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      setActivePauseCommand(null);
      return;
    }
    const expiryTimer = window.setTimeout(() => {
      setActivePauseCommand((prev) => (prev?.id === activePauseCommand.id ? null : prev));
    }, remainingMs);
    return () => window.clearTimeout(expiryTimer);
  }, [activePauseCommand?.id, activePauseCommand?.expiresAt]);

  async function handleEducatorResumePause() {
    const cmd = activePauseCommand;
    setActivePauseCommand(null);
    if (!cmd) return;
    try {
      await classroomService.issueCommand({
        commandType: 'RESUME',
        targetScope: cmd.targetScope,
        targetStudentId: cmd.targetStudentId,
        classroomGroup: cmd.classroomGroup,
      });
    } catch {
      // Best-effort: if offline or non-educator session, overlay still closes cleanly
    }
  }

  // Emit card_shown telemetry whenever a new card is displayed
  useEffect(() => {
    if (
      sessionState.status === 'IN_PROGRESS' &&
      !pendingCheckpoint &&
      !checkingSavedProgress &&
      currentQuestion
    ) {
      setLiveTeacherHint(null);
      emitTelemetry('card_shown', currentQuestion.id, {
        attemptNumber: sessionState.currentRetryCount + 1,
      });
    }
  }, [currentQuestion?.id, sessionState.status, pendingCheckpoint, checkingSavedProgress]);

  // Poll active classroom live commands (Global Pause "Eyes on Teacher", Send Hint, Unlock Module)
  useEffect(() => {
    if (sessionState.status !== 'IN_PROGRESS' || pendingCheckpoint || checkingSavedProgress) return;
    let active = true;

    async function checkCommands() {
      try {
        const commands = await classroomService.getActiveCommandsForStudent(student.id);
        if (!active || !Array.isArray(commands)) return;
        const activeCard = currentQuestionRef.current;
        const pauseCmd = commands.find((c) => c.commandType === 'GLOBAL_PAUSE');
        const resumeCmd = commands.find((c) => c.commandType === 'RESUME');
        if (pauseCmd && (!resumeCmd || pauseCmd.issuedAt > resumeCmd.issuedAt)) {
          setActivePauseCommand(pauseCmd);
          if (!acknowledgedCommandIdsRef.current.has(pauseCmd.id)) {
            acknowledgedCommandIdsRef.current.add(pauseCmd.id);
            const latencyMs = Math.max(0, Date.now() - Date.parse(pauseCmd.issuedAt));
            emitTelemetry('session_paused_by_teacher', activeCard?.id ?? 'session', {
              latencyMs,
              payload: { commandId: pauseCmd.id },
            });
            void classroomService
              .acknowledgeCommand(pauseCmd.id, { studentId: student.id, latencyMs })
              .catch(() => {});
          }
        } else {
          setActivePauseCommand(null);
        }

        const hintCmd = commands.find(
          (c) => c.commandType === 'SEND_HINT' && !acknowledgedCommandIdsRef.current.has(c.id),
        );
        if (hintCmd) {
          acknowledgedCommandIdsRef.current.add(hintCmd.id);
          const hintMsg =
            typeof hintCmd.payload?.hintText === 'string'
              ? hintCmd.payload.hintText
              : (activeCard?.hintText ?? 'Try looking closely at the picture clue.');
          setLiveTeacherHint(hintMsg);
          setSessionState((prev) => ({ ...prev, hintUsedForCurrentCard: true }));
          emitTelemetry('hint_used', activeCard?.id ?? 'session', {
            payload: { source: 'teacher_live_command', commandId: hintCmd.id },
          });
          void classroomService
            .acknowledgeCommand(hintCmd.id, { studentId: student.id })
            .catch(() => {});
        }

        const unlockCmd = commands.find(
          (c) => c.commandType === 'UNLOCK_MODULE' && !acknowledgedCommandIdsRef.current.has(c.id),
        );
        if (unlockCmd) {
          acknowledgedCommandIdsRef.current.add(unlockCmd.id);
          const msg =
            typeof unlockCmd.payload?.message === 'string' && unlockCmd.payload.message.trim()
              ? unlockCmd.payload.message.trim()
              : 'Your teacher unlocked the next module for you when you finish this one!';
          setUnlockedModuleNotice(msg);
          void classroomService
            .acknowledgeCommand(unlockCmd.id, { studentId: student.id })
            .catch(() => {});
        }
      } catch {
        // Offline or unreachable: stay on last confirmed state without disrupting learner
      }
    }

    void checkCommands();
    const timer = window.setInterval(() => {
      void checkCommands();
    }, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [student.id, sessionState.status, pendingCheckpoint, checkingSavedProgress]);

  const summary = computeAttemptSummary(sessionState);
  const totalQuestions = sessionState.questions.length;
  const completedCount = sessionState.responses.length;
  const progressPct =
    totalQuestions > 0 ? Math.min(100, Math.round((completedCount / totalQuestions) * 100)) : 100;
  const isLastQuestion = sessionState.currentQuestionIndex + 1 >= totalQuestions;

  const shellClasses = [
    'lp-shell',
    'ms-sensory-root',
    student.preferences.visualHighContrast ? 'lp-high-contrast' : '',
    student.preferences.animationEnabled ? 'lp-animated' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={shellClasses}
      data-testid="learning-player"
      data-sensory-theme={activeSensoryConfig.visual.theme}
      data-sensory-font={activeSensoryConfig.visual.fontFamily}
      data-reduce-motion={String(activeSensoryConfig.visual.reduceMotion)}
      data-focus-mode={String(activeSensoryConfig.visual.focusMode)}
      data-dev-tier={developmentalTier}
      style={
        { '--ms-font-scale': String(activeSensoryConfig.visual.fontScale) } as React.CSSProperties
      }
    >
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
          {!checkingSavedProgress &&
            !pendingCheckpoint &&
            sessionState.status === 'IN_PROGRESS' && (
              <>
                <button
                  type="button"
                  className="btn ms-icon-inline"
                  onClick={() => setWhiteboardOpen(true)}
                  aria-label="Open quick whiteboard"
                >
                  <PenTool size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Whiteboard</span>
                </button>
                <button
                  type="button"
                  className="btn ms-icon-inline"
                  onClick={handleOpenCalmCorner}
                  aria-label="Open Calm Corner"
                >
                  <Heart size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Calm Corner</span>
                </button>
              </>
            )}

          {developmentalTier === 'KINDERGARTEN' && (
            <button
              type="button"
              className="btn lp-dev-toggle"
              aria-pressed={zeroTextMode}
              onClick={() => setZeroTextMode((prev) => !prev)}
            >
              {zeroTextMode ? 'Picture Mode: On' : 'Picture Mode'}
            </button>
          )}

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
            {unlockedModuleNotice && (
              <div
                role="status"
                aria-live="polite"
                className="lp-confirm-bar"
                data-testid="unlocked-module-banner"
              >
                <span>{unlockedModuleNotice}</span>
                <button type="button" className="btn" onClick={() => setUnlockedModuleNotice(null)}>
                  Got it
                </button>
              </div>
            )}

            <ActivityQuestionView
              activityType={activity.type}
              question={currentQuestion}
              audioEnabled={audioEnabled}
              disabled={
                sessionState.awaitingAdvance || calmCornerOpen || Boolean(activePauseCommand)
              }
              lastEvaluation={sessionState.lastEvaluation}
              disabledOptionIds={sessionState.disabledOptionIds}
              developmentalTier={developmentalTier}
              zeroTextMode={zeroTextMode}
              liveTeacherHint={liveTeacherHint}
              onSelectOption={handleSelectOption}
            />

            {sessionState.needsEducatorIntervention && (
              <div className="lp-confirm-bar" role="status">
                <span>
                  This card has been practiced several times. Ask your educator to guide the next
                  step or take a Calm Corner breather.
                </span>
                <button type="button" className="btn" onClick={handleOpenCalmCorner}>
                  Open Calm Corner
                </button>
              </div>
            )}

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

                {!sessionState.awaitingAdvance &&
                  sessionState.lastEvaluation.outcome === 'CORRECTIVE_RETRY' &&
                  sessionState.questions.length > 1 && (
                    <button
                      type="button"
                      className="btn ms-icon-inline"
                      onClick={handleRequeueCard}
                    >
                      <RotateCw size={15} aria-hidden="true" />
                      <span>Try Later</span>
                    </button>
                  )}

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

      {calmCornerOpen && (
        <CalmCornerModal
          studentName={student.displayName}
          sensoryConfig={activeSensoryConfig}
          onResume={handleResumeFromCalmCorner}
        />
      )}

      {activePauseCommand && (
        <GlobalPauseOverlay
          command={activePauseCommand}
          onEducatorResume={() => void handleEducatorResumePause()}
        />
      )}

      {whiteboardOpen && !activePauseCommand && (
        <WhiteboardDrawerDialog onClose={() => setWhiteboardOpen(false)}>
          <SectionErrorBoundary
            sectionName="Whiteboard"
            resetKey={`${student.id}:${activity.id}`}
            onReset={() => setWhiteboardOpen(false)}
          >
            <Suspense
              fallback={
                <div className="ms-card" role="status" style={{ padding: '24px' }}>
                  Loading whiteboard…
                </div>
              }
            >
              <WhiteboardView
                mode="drawer"
                ownerAccountId={ownerAccountId}
                draftScopeKey={`learner:${student.id}:${activity.id}`}
                contextLabel={`${student.displayName} · ${activity.title}`}
                onCloseDrawer={() => setWhiteboardOpen(false)}
              />
            </Suspense>
          </SectionErrorBoundary>
        </WhiteboardDrawerDialog>
      )}
    </div>
  );
}
