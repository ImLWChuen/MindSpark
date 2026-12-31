import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  CloudOff,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  Lock,
  LogOut,
  MoreHorizontal,
  PauseCircle,
  PenTool,
  RotateCw,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  detectRapidTap,
  resolveQuestionsForProgression,
  type Activity,
  type AssignmentStatus,
  type Attempt,
  type ClassroomCommandRecord,
  type DifficultyLevel,
  type LearnerBackgroundId,
  type LearningEventType,
  type ProgressionLevel,
  type Student,
  type SubmitAttemptInput,
} from '@shared/models/index.js';
import { DecoratedLearnerAvatar } from '@ui/rewards_feedback/ProfileFrameAvatar.js';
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
import { learnerAuthService } from '@service/learner_auth/index.js';
import { evaluateAdaptiveReward, feedbackService } from '@service/feedback_service/index.js';
import {
  hasCompletedRadiant,
  STICKER_CATALOG,
  type ProfileFrameId,
} from '@shared/models/stickerCatalog.js';
import { StickerArtwork } from './artwork/index.js';
import { SectionErrorBoundary } from '@infra/error_handling/index.js';
import { useI18n } from '@shared/i18n/index.js';
import { setLearningSessionActive } from '@shared/utils/swUpdateGuard.js';
import { useCalmMode, useDialogFocus } from '@ui/motion/index.js';
import { ActivityQuestionView } from './ActivityQuestionView.js';
import { CalmCornerModal } from './CalmCornerModal.js';
import { GlobalPauseOverlay } from './GlobalPauseOverlay.js';
import { HowToPlayDialog } from './HowToPlayDialog.js';
import { PRAISE_CHARACTERS, PraisePopup, type PraiseCharacter } from './PraisePopup.js';
import { createShuffleBag, PRAISE_LINES } from './voice/praiseLines.js';
import { CelebrationHeroArtwork } from './artwork/index.js';
import { isSpeechSynthesisSupported, speakPrompt, stopSpeech } from './audioPrompt.js';
import { resolveLearnerTheme } from './learnerTheme.js';
import {
  getLearnerBackgroundOption,
  LEARNER_BACKGROUND_OPTIONS,
  readStoredLearnerBackground,
} from '@ui/learner_home/learnerBackgrounds.js';
import { LivePingBadge, useLivePingPreference } from '@ui/learner_home/LivePingBadge.js';
import { sensorySound } from '@ui/rewards_feedback/soundSynthesizer.js';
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
  progressionLevel?: ProgressionLevel;
  /** Educator chose to play the how-to-play tutorial before question 1 */
  showTutorial?: boolean;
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
        style={{
          width: 'min(1120px, 100%)',
          height: 'min(88vh, 800px)',
          display: 'flex',
          justifyContent: 'center',
        }}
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

/** Shared across activities, so a learner hears every line before one comes round again */
const nextPraiseLine = {
  en: createShuffleBag(PRAISE_LINES.en),
  ms: createShuffleBag(PRAISE_LINES.ms),
};
const nextPraiseCharacter = createShuffleBag(PRAISE_CHARACTERS);

export function LearningPlayer({
  student,
  activity,
  difficulty,
  progressionLevel,
  showTutorial = false,
  assignmentId,
  ownerAccountId = 'session',
  initialAssignmentStatus,
  onComplete,
  onExit,
  defaultShowLatencyBadge = false,
}: LearningPlayerProps) {
  const effectiveActivity = useMemo(() => {
    const diffQuestions = activity.questionsByDifficulty[difficulty] ?? [];
    if (diffQuestions.length > 0 || !progressionLevel) return activity;
    const progQuestions = resolveQuestionsForProgression(activity, progressionLevel);
    if (progQuestions.length === 0) return activity;
    return {
      ...activity,
      questionsByDifficulty: {
        ...activity.questionsByDifficulty,
        [difficulty]: progQuestions,
      },
    };
  }, [activity, difficulty, progressionLevel]);

  const audioCuesRequired = Boolean(student.audioCuesRequired);

  const [pendingCheckpoint, setPendingCheckpoint] = useState<PausedSessionCheckpoint | null>(() => {
    const saved = getPausedSessionCheckpoint({
      studentId: student.id,
      activityId: effectiveActivity.id,
      difficulty,
      assignmentId,
    });
    const total = (effectiveActivity.questionsByDifficulty[difficulty] ?? []).length;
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
      (effectiveActivity.questionsByDifficulty[difficulty] ?? []).length > 1,
  );
  const [savedResumeQuestionNumber, setSavedResumeQuestionNumber] = useState<number | null>(null);
  const [sessionState, setSessionState] = useState<LearningSessionState>(() =>
    createLearningSessionState({
      activity: effectiveActivity,
      difficulty,
      studentId: student.id,
      assignmentId,
    }),
  );
  const [audioEnabled, setAudioEnabled] = useState<boolean>(
    () => audioCuesRequired || student.preferences.audioEnabled,
  );
  const [audioGateConfirmed, setAudioGateConfirmed] = useState<boolean>(() => !audioCuesRequired);
  const [audioTestStatus, setAudioTestStatus] = useState<'idle' | 'testing' | 'played' | 'failed'>(
    'idle',
  );
  const [audioTestError, setAudioTestError] = useState<string | null>(null);
  const [showDeviceSoundChecklist, setShowDeviceSoundChecklist] = useState<boolean>(false);
  const [audioFallbackMode, setAudioFallbackMode] = useState<boolean>(false);
  const [showLatencyBadge, setShowLatencyBadge] = useState<boolean>(defaultShowLatencyBadge);
  const [confirmingExit, setConfirmingExit] = useState<boolean>(false);
  const [calmCornerOpen, setCalmCornerOpen] = useState<boolean>(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState<boolean>(false);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(showTutorial);
  const [praise, setPraise] = useState<{
    line: string;
    character: PraiseCharacter;
    isSpeaking: boolean;
  } | null>(null);
  const tutorialStartedAtMsRef = useRef<number>(performance.now());
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [activePauseCommand, setActivePauseCommand] = useState<ClassroomCommandRecord | null>(null);
  const [liveTeacherHint, setLiveTeacherHint] = useState<string | null>(null);
  const [unlockedModuleNotice, setUnlockedModuleNotice] = useState<string | null>(null);
  const [zeroTextMode, setZeroTextMode] = useState<boolean>(false);
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('idle');
  const [persistError, setPersistError] = useState<string | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const persistInFlightRef = useRef<boolean>(false);

  const { t, locale } = useI18n();
  const { isCalmMode, toggleCalmMode } = useCalmMode();
  const [showLivePing] = useLivePingPreference(student.id);
  const resolvedTheme = useMemo(
    () => resolveLearnerTheme(student, { calmMode: isCalmMode }),
    [student, isCalmMode],
  );
  const developmentalTier = resolvedTheme.tier;
  const activeSensoryConfig = resolvedTheme.sensoryConfig;

  // Protect active and unfinalized learning sessions (including pending/failed saves and
  // Save & Exit) from mid-lesson Service Worker reloads on iPadOS/Safari. Release only once
  // the attempt is safely saved or queued offline (or on unmount when no save is in flight).
  const isAttemptSafelyPersisted =
    persistenceStatus === 'saved' || persistenceStatus === 'offline_queued';

  useEffect(() => {
    setLearningSessionActive(!isAttemptSafelyPersisted);
  }, [isAttemptSafelyPersisted]);

  useEffect(() => {
    return () => {
      if (!persistInFlightRef.current) {
        setLearningSessionActive(false);
      }
    };
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;
    function onOutside(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [moreMenuOpen]);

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

  // Sync audio setting if the student's preferences or audioCuesRequired updates
  useEffect(() => {
    setAudioEnabled(audioCuesRequired || student.preferences.audioEnabled);
  }, [audioCuesRequired, student.preferences.audioEnabled]);

  const effectiveNarrationVolume = audioCuesRequired
    ? Math.max(activeSensoryConfig.audio.narrationVol, 80)
    : activeSensoryConfig.audio.narrationVol;

  function handleRunAudioTest() {
    setAudioTestError(null);
    setAudioTestStatus('testing');
    if (!isSpeechSynthesisSupported()) {
      setAudioTestStatus('failed');
      setAudioTestError(
        'This browser does not support spoken synthesis. Check device sound or continue with visual text fallback.',
      );
      return;
    }
    const result = speakPrompt(
      `Audio check for ${student.displayName}. Spoken instructions are ready.`,
      true,
      true,
      {
        volume: effectiveNarrationVolume,
        onEnd: () => {
          setAudioTestStatus('played');
          setAudioTestError(null);
        },
        onError: (msg) => {
          setAudioTestStatus('failed');
          setAudioTestError(msg);
        },
      },
    );
    if (!result.started) {
      setAudioTestStatus('failed');
      setAudioTestError(
        'Spoken audio could not start. Check the iPad volume slider and Silent Mode switch.',
      );
    }
  }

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
    persistInFlightRef.current = true;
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
      if (finalState.status === 'COMPLETED') {
        clearPausedSessionCheckpoint({
          studentId: student.id,
          activityId: activity.id,
          difficulty,
          assignmentId,
        });
      }
      if (res.queuedOffline) {
        persistInFlightRef.current = false;
        setPersistenceStatus('offline_queued');
        setLearningSessionActive(false);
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
      persistInFlightRef.current = false;
      setPersistenceStatus('saved');
      setLearningSessionActive(false);
      onComplete?.({
        attemptInput,
        summary,
        savedAttempt: res.attempt,
        queuedOffline: false,
      });
    } catch (err) {
      persistInFlightRef.current = false;
      hasPersistedRef.current = false;
      setPersistenceStatus('failed');
      setPersistError(
        err instanceof Error ? err.message : 'Unable to save session results. Please try again.',
      );
    }
  }

  function handleSelectOption(optionId: string, hasOptionAudio = false) {
    if (calmCornerOpen || activePauseCommand) return;
    sensorySound.unlock();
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

    if (!nextState.lastEvaluation) return;
    const celebrate = nextState.lastEvaluation.isCorrect && student.preferences.rewardsEnabled;
    if (
      nextState.lastEvaluation.isCorrect &&
      resolvedTheme.effectiveAudio.celebrationSoundEnabled &&
      !isCalmMode
    ) {
      sensorySound.playStarChime(true);
    }
    const praiseLine = celebrate ? nextPraiseLine[locale]() : null;
    const speech = speakPrompt(
      praiseLine ?? nextState.lastEvaluation.feedbackMessage,
      audioEnabled,
      !hasOptionAudio,
      {
        volume: effectiveNarrationVolume,
        onEnd: () => setPraise((prev) => prev && { ...prev, isSpeaking: false }),
        onError: () => setPraise((prev) => prev && { ...prev, isSpeaking: false }),
      },
    );
    if (praiseLine && !isCalmMode) {
      setPraise({
        line: praiseLine,
        character: nextPraiseCharacter(),
        isSpeaking: speech.started,
      });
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

  function handleOpenTutorial() {
    stopSpeech();
    setMoreMenuOpen(false);
    tutorialStartedAtMsRef.current = performance.now();
    setTutorialOpen(true);
  }

  function handleCloseTutorial() {
    stopSpeech();
    const watchedMs = Math.max(0, performance.now() - tutorialStartedAtMsRef.current);
    setTutorialOpen(false);
    // Tutorial time is not answering time: exclude it from card latency, and start the
    // attempt clock at question 1 when nothing has been answered yet
    setSessionState((prev) => ({
      ...prev,
      startedAt: prev.responses.length === 0 ? new Date().toISOString() : prev.startedAt,
      questionStartedAtMs: prev.questionStartedAtMs + watchedMs,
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
          activity: effectiveActivity,
          difficulty,
          studentId: student.id,
          assignmentId,
        },
        pendingCheckpoint,
      ),
    );
    // They have already played this one, so go straight back to their question
    setTutorialOpen(false);
    setPendingCheckpoint(null);
  }

  function handleRestartFromBeginning() {
    clearPausedSessionCheckpoint({
      studentId: student.id,
      activityId: effectiveActivity.id,
      difficulty,
      assignmentId,
    });
    setSessionState(
      createLearningSessionState({
        activity: effectiveActivity,
        difficulty,
        studentId: student.id,
        assignmentId,
      }),
    );
    setPendingCheckpoint(null);
  }

  function handleAdvance() {
    if (calmCornerOpen || activePauseCommand) return;
    sensorySound.unlock();
    stopSpeech();
    const nextState = advanceQuestion(sessionState);
    if (
      nextState.status === 'COMPLETED' &&
      resolvedTheme.effectiveAudio.celebrationSoundEnabled &&
      !isCalmMode
    ) {
      sensorySound.playCelebrationChime(true);
    }
    setSessionState(nextState);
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

  // Emit card_shown telemetry whenever a new card is displayed and audio gate is cleared
  useEffect(() => {
    if (
      sessionState.status === 'IN_PROGRESS' &&
      audioGateConfirmed &&
      !tutorialOpen &&
      !pendingCheckpoint &&
      !checkingSavedProgress &&
      currentQuestion
    ) {
      setLiveTeacherHint(null);
      emitTelemetry('card_shown', currentQuestion.id, {
        attemptNumber: sessionState.currentRetryCount + 1,
      });
    }
  }, [
    currentQuestion?.id,
    sessionState.status,
    audioGateConfirmed,
    tutorialOpen,
    pendingCheckpoint,
    checkingSavedProgress,
  ]);

  // Poll active classroom live commands (Global Pause "Eyes on Teacher", Send Hint, Unlock Module)
  useEffect(() => {
    if (sessionState.status !== 'IN_PROGRESS' || pendingCheckpoint || checkingSavedProgress) return;
    let active = true;

    async function checkCommands() {
      try {
        const activeCard = currentQuestionRef.current;
        const commands = await classroomService.getActiveCommandsForStudent(student.id, {
          activityId: effectiveActivity.id,
          cardId: activeCard?.id,
        });
        if (!active || !Array.isArray(commands)) return;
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
  }, [
    student.id,
    effectiveActivity.id,
    sessionState.status,
    pendingCheckpoint,
    checkingSavedProgress,
  ]);

  const summary = computeAttemptSummary(sessionState);
  const completionRewardPreview = useMemo(() => {
    if (sessionState.status !== 'COMPLETED' || !student.preferences.rewardsEnabled) {
      return null;
    }
    const evaluated = evaluateAdaptiveReward({
      accuracy: summary.accuracy,
      retries: summary.retries,
      status: 'COMPLETED',
      history: [],
    });
    const starsEarned = summary.accuracy >= 100 ? 2 : 1;
    return {
      ...evaluated,
      starsEarned,
    };
  }, [sessionState.status, student.preferences.rewardsEnabled, summary.accuracy, summary.retries]);
  const totalQuestions = sessionState.questions.length;
  const completedCount = sessionState.responses.length;
  const progressPct =
    totalQuestions > 0 ? Math.min(100, Math.round((completedCount / totalQuestions) * 100)) : 100;
  const isLastQuestion = sessionState.currentQuestionIndex + 1 >= totalQuestions;

  const savedBackgroundId: LearnerBackgroundId = useMemo(() => {
    const fromProfile = student.preferences.sensoryConfig?.visual.homeBackground;
    if (fromProfile && LEARNER_BACKGROUND_OPTIONS.some((o) => o.id === fromProfile)) {
      return fromProfile;
    }
    return readStoredLearnerBackground(student.id) ?? 'default';
  }, [student.id, student.preferences.sensoryConfig?.visual.homeBackground]);

  const effectiveBackgroundId: LearnerBackgroundId =
    isCalmMode || resolvedTheme.theme === 'high_contrast' ? 'default' : savedBackgroundId;
  const activeBackgroundOption = useMemo(
    () => getLearnerBackgroundOption(effectiveBackgroundId),
    [effectiveBackgroundId],
  );
  const hasFancyBackground = activeBackgroundOption.kind !== 'default';
  const hasSceneBackground =
    activeBackgroundOption.kind === 'scene' && Boolean(activeBackgroundOption.imageUrl);

  const shellStyle = useMemo<CSSProperties>(() => {
    const base: CSSProperties = { ...resolvedTheme.cssVars };
    if (activeBackgroundOption.kind === 'gradient' && activeBackgroundOption.canvasBackground) {
      base.background = activeBackgroundOption.canvasBackground;
    }
    return base;
  }, [resolvedTheme.cssVars, activeBackgroundOption]);

  const shellClasses = [
    'lp-shell',
    'ms-sensory-root',
    !resolvedTheme.isReducedMotion ? 'lp-animated' : '',
    hasFancyBackground ? 'lp-shell--custom-bg' : '',
    hasSceneBackground ? 'lp-shell--scene-bg' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const displayProgressPct =
    pendingCheckpoint && totalQuestions > 0
      ? Math.min(100, Math.round((pendingCheckpoint.responses.length / totalQuestions) * 100))
      : progressPct;

  const difficultyLabel =
    difficulty === 'EASY' ? 'Easy' : difficulty === 'MEDIUM' ? 'Medium' : 'Hard';

  const showSessionTools =
    !checkingSavedProgress &&
    !pendingCheckpoint &&
    audioGateConfirmed &&
    sessionState.status === 'IN_PROGRESS';
  const showingTutorial =
    tutorialOpen &&
    hasQuestions &&
    audioGateConfirmed &&
    !checkingSavedProgress &&
    !pendingCheckpoint &&
    sessionState.status === 'IN_PROGRESS';

  const favoriteBuddyCode = useMemo(
    () => feedbackService.getFavoriteBuddy(student.id),
    [student.id],
  );
  const favoriteBuddy = useMemo(
    () =>
      favoriteBuddyCode
        ? (STICKER_CATALOG.find((s) => s.code === favoriteBuddyCode) ?? null)
        : null,
    [favoriteBuddyCode],
  );
  const [profileFrame, setProfileFrame] = useState<ProfileFrameId>(() =>
    feedbackService.getProfileFrame(student.id),
  );
  const [top25Rank, setTop25Rank] = useState<number | null>(null);

  useEffect(() => {
    setProfileFrame(feedbackService.getProfileFrame(student.id));
    return feedbackService.subscribeProfileFrameChanges((updatedStudentId, frameId) => {
      if (updatedStudentId === student.id) {
        setProfileFrame(frameId);
      }
    });
  }, [student.id]);

  useEffect(() => {
    const cached = feedbackService.getCachedSummary(student.id);
    if (!hasCompletedRadiant(cached.totalStars, cached.badges)) {
      setTop25Rank(null);
      return;
    }
    const controller = new AbortController();
    void feedbackService.fetchRadiantLeaderboard(student.id, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        setTop25Rank(res.unlocked ? res.currentLearnerRank : null);
      }
    });
    return () => controller.abort();
  }, [student.id]);

  return (
    <div
      className={shellClasses}
      data-testid="learning-player"
      data-home-bg={effectiveBackgroundId}
      {...resolvedTheme.dataAttributes}
      style={shellStyle}
    >
      {hasSceneBackground && activeBackgroundOption.imageUrl && (
        <div
          className="lp-scene-backdrop ms-calm-decorative"
          aria-hidden="true"
          style={{ backgroundImage: `url("${activeBackgroundOption.imageUrl}")` }}
        />
      )}
      <header className="lp-topbar">
        <div className="lp-learner-chip">
          <DecoratedLearnerAvatar
            studentId={student.id}
            displayName={student.displayName}
            avatarColor={student.avatarColor}
            avatarPreset={student.avatarEmoji}
            size={48}
            frameId={profileFrame}
            favoriteBuddyCode={favoriteBuddyCode}
            top25Rank={top25Rank}
          />
          <div className="lp-learner-meta">
            <div className="lp-learner-name-row">
              <span className="lp-learner-name">{student.displayName}</span>
              {audioCuesRequired && (
                <span className="lp-audio-required-badge">
                  <Volume2 size={12} strokeWidth={2.2} aria-hidden="true" />
                  <span>Audio Required</span>
                </span>
              )}
              <LivePingBadge enabled={showLivePing} compact />
            </div>
            <div className="lp-activity-title">
              <span>{activity.title}</span>
              <span aria-hidden="true">·</span>
              <span className="lp-difficulty-pill">{difficultyLabel}</span>
            </div>
          </div>
        </div>

        <div className="lp-topbar-actions">
          <div className="lp-control-dock" role="toolbar" aria-label="Activity tools">
            {(showSessionTools || developmentalTier === 'KINDERGARTEN') && (
              <div className="lp-utility-menu-wrap" ref={moreMenuRef}>
                <button
                  type="button"
                  className="lp-hover-pill-btn lp-more-btn"
                  aria-label="More session tools"
                  title="More tools"
                  aria-expanded={moreMenuOpen}
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                >
                  <MoreHorizontal size={17} strokeWidth={2.2} aria-hidden="true" />
                  <span className="lp-hover-pill-label">More</span>
                </button>

                <div
                  className={`lp-utility-cluster ${moreMenuOpen ? 'lp-utility-cluster--open' : ''}`}
                >
                  {showSessionTools && (
                    <>
                      <button
                        type="button"
                        className="lp-hover-pill-btn"
                        title={t('tutorial.title')}
                        aria-label={t('tutorial.title')}
                        onClick={handleOpenTutorial}
                      >
                        <HelpCircle size={17} strokeWidth={2} aria-hidden="true" />
                        <span className="lp-hover-pill-label">{t('tutorial.title')}</span>
                      </button>
                      <button
                        type="button"
                        className="lp-hover-pill-btn"
                        title="Whiteboard"
                        aria-label="Open quick whiteboard"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setWhiteboardOpen(true);
                        }}
                      >
                        <PenTool size={17} strokeWidth={2} aria-hidden="true" />
                        <span className="lp-hover-pill-label">Whiteboard</span>
                      </button>
                      <button
                        type="button"
                        className="lp-hover-pill-btn"
                        title="Calm Corner"
                        aria-label="Open Calm Corner"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          handleOpenCalmCorner();
                        }}
                      >
                        <Heart size={17} strokeWidth={2} aria-hidden="true" />
                        <span className="lp-hover-pill-label">Calm Corner</span>
                      </button>
                      <button
                        type="button"
                        className={`lp-hover-pill-btn ${isCalmMode ? 'lp-hover-pill-btn--active' : ''}`}
                        title={isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                        aria-label={isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                        aria-pressed={isCalmMode}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          toggleCalmMode();
                        }}
                      >
                        <Wind size={17} strokeWidth={2} aria-hidden="true" />
                        <span className="lp-hover-pill-label">
                          {isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                        </span>
                      </button>
                    </>
                  )}

                  {developmentalTier === 'KINDERGARTEN' && (
                    <button
                      type="button"
                      className={`lp-hover-pill-btn ${zeroTextMode ? 'lp-hover-pill-btn--active' : ''}`}
                      title={zeroTextMode ? 'Picture Mode: On' : 'Picture Mode'}
                      aria-label={zeroTextMode ? 'Picture Mode: On' : 'Picture Mode'}
                      aria-pressed={zeroTextMode}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setZeroTextMode((prev) => !prev);
                      }}
                    >
                      <ImageIcon size={17} strokeWidth={2} aria-hidden="true" />
                      <span className="lp-hover-pill-label">
                        {zeroTextMode ? 'Picture Mode: On' : 'Picture Mode'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {audioCuesRequired ? (
              <button
                type="button"
                className="lp-hover-pill-btn lp-hover-pill-btn--active"
                disabled
                aria-disabled="true"
                aria-label="Audio: Required"
                title="Audio prompts are required for this learner profile"
              >
                <Lock size={16} strokeWidth={2} aria-hidden="true" />
                <span className="lp-hover-pill-label">Audio: Required</span>
              </button>
            ) : (
              <button
                type="button"
                className={`lp-hover-pill-btn ${audioEnabled ? 'lp-hover-pill-btn--active' : ''}`}
                title={audioEnabled ? 'Audio: On' : 'Audio: Off'}
                aria-label={audioEnabled ? 'Audio: On' : 'Audio: Off'}
                onClick={() => setAudioEnabled((prev) => !prev)}
                aria-pressed={audioEnabled}
              >
                {audioEnabled ? (
                  <>
                    <Volume2 size={17} strokeWidth={2} aria-hidden="true" />
                    <span className="lp-hover-pill-label">Audio: On</span>
                  </>
                ) : (
                  <>
                    <VolumeX size={17} strokeWidth={2} aria-hidden="true" />
                    <span className="lp-hover-pill-label">Audio: Off</span>
                  </>
                )}
              </button>
            )}

            {!checkingSavedProgress &&
              !pendingCheckpoint &&
              sessionState.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  className="lp-hover-pill-btn"
                  title="Pause & Exit"
                  aria-label="Pause & Exit"
                  onClick={() => setConfirmingExit((prev) => !prev)}
                >
                  <LogOut size={17} strokeWidth={2} aria-hidden="true" />
                  <span className="lp-hover-pill-label">Pause &amp; Exit</span>
                </button>
              )}
          </div>
        </div>
      </header>

      <div className="lp-progress-wrap">
        <div className="lp-progress-header">
          <span className="lp-progress-step-label ms-tabular">
            {pendingCheckpoint
              ? `Paused at Question ${pendingCheckpoint.currentQuestionIndex + 1} of ${totalQuestions}`
              : sessionState.status === 'IN_PROGRESS'
                ? `Question ${Math.min(sessionState.currentQuestionIndex + 1, totalQuestions)} of ${totalQuestions}`
                : sessionState.status === 'COMPLETED'
                  ? 'Activity Complete'
                  : 'Session Paused'}
          </span>
          <span className="lp-progress-pct-pill ms-tabular">{displayProgressPct}%</span>
        </div>
        <div
          className="lp-progress-track"
          role="progressbar"
          aria-valuenow={displayProgressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="lp-progress-fill" style={{ width: `${displayProgressPct}%` }} />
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
        ) : !audioGateConfirmed && sessionState.status === 'IN_PROGRESS' ? (
          <section
            className="lp-summary-card lp-audio-gate-card"
            aria-label="Pre-session audio readiness check"
            data-testid="audio-readiness-gate"
          >
            <div className="lp-audio-gate-head">
              <span className="lp-audio-gate-icon" aria-hidden="true">
                <Volume2 size={24} strokeWidth={2} />
              </span>
              <div>
                <span className="lp-audio-required-badge">Audio Required</span>
                <h2 style={{ margin: '6px 0 4px' }}>Audio is required for this learner.</h2>
                <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
                  Check the iPad volume and audio output before starting.
                </p>
              </div>
            </div>

            <div className="lp-audio-gate-actions">
              <button
                type="button"
                className="btn btn-primary ms-icon-inline"
                style={{ minHeight: '48px' }}
                onClick={handleRunAudioTest}
              >
                <Volume2 size={18} strokeWidth={2} aria-hidden="true" />
                <span>Test Audio</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '48px' }}
                aria-expanded={showDeviceSoundChecklist}
                onClick={() => setShowDeviceSoundChecklist((prev) => !prev)}
              >
                Check Device Sound
              </button>
            </div>

            <div
              role="status"
              aria-live="polite"
              className={`lp-audio-status-box lp-audio-status--${audioTestStatus}`}
            >
              {audioTestStatus === 'idle' && (
                <span>Not tested yet. Tap Test Audio to play a sample prompt.</span>
              )}
              {audioTestStatus === 'testing' && (
                <span>Playing spoken test prompt. Listen to confirm clarity.</span>
              )}
              {audioTestStatus === 'played' && (
                <span>
                  Test prompt played. Tap Confirm Audio Heard below if spoken instructions were
                  audible.
                </span>
              )}
              {audioTestStatus === 'failed' && (
                <span className="ms-icon-inline">
                  <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
                  <span>
                    {audioTestError ??
                      'Audio playback could not be confirmed. Check device volume and audio output.'}
                  </span>
                </span>
              )}
            </div>

            {showDeviceSoundChecklist && (
              <div className="lp-device-sound-guide">
                <strong>Device Sound Check for iPad and Tablets</strong>
                <ol style={{ margin: '6px 0 0', paddingLeft: '20px' }}>
                  <li>Raise media volume using the side buttons or Control Centre slider.</li>
                  <li>Check that Silent Mode is turned off on iPad or tablet.</li>
                  <li>Confirm speakers or learner headphones are connected cleanly.</li>
                </ol>
              </div>
            )}

            <div className="lp-summary-actions" style={{ marginTop: '14px' }}>
              <button
                type="button"
                className="btn btn-primary lp-next-btn ms-icon-inline"
                disabled={audioTestStatus !== 'played'}
                onClick={() => {
                  setAudioFallbackMode(false);
                  setAudioGateConfirmed(true);
                }}
              >
                <Check size={18} strokeWidth={2.2} aria-hidden="true" />
                <span>Confirm Audio Heard and Start</span>
              </button>
              {audioTestStatus === 'failed' && (
                <button
                  type="button"
                  className="btn lp-next-btn"
                  onClick={() => {
                    setAudioFallbackMode(true);
                    setAudioGateConfirmed(true);
                  }}
                >
                  Start with Visual Text Fallback
                </button>
              )}
              <button type="button" className="btn" style={{ minHeight: '48px' }} onClick={onExit}>
                Back to Dashboard
              </button>
            </div>
          </section>
        ) : sessionState.status === 'IN_PROGRESS' && currentQuestion ? (
          <>
            {audioFallbackMode && (
              <div className="lp-confirm-bar" role="status">
                <span>
                  Spoken audio could not be verified on this device. Visual text instructions remain
                  active.
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: '48px' }}
                  onClick={() => setAudioGateConfirmed(false)}
                >
                  Retest Audio
                </button>
              </div>
            )}

            {student.accommodations && student.accommodations.additionalResponseTimeMs > 0 && (
              <div className="lp-pacing-chip" role="note">
                Extra response time active (
                {Math.round(student.accommodations.additionalResponseTimeMs / 1000)}s unhurried
                pacing)
              </div>
            )}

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
              // The question waits its turn: it is read aloud once the tutorial pop-up closes
              audioEnabled={audioEnabled && !showingTutorial}
              autoPlayAudio={resolvedTheme.effectiveAudio.autoPlayNarration}
              narrationVolume={effectiveNarrationVolume}
              disabled={
                sessionState.awaitingAdvance ||
                showingTutorial ||
                calmCornerOpen ||
                Boolean(activePauseCommand)
              }
              lastEvaluation={sessionState.lastEvaluation}
              disabledOptionIds={sessionState.disabledOptionIds}
              developmentalTier={developmentalTier}
              zeroTextMode={zeroTextMode}
              accommodations={student.accommodations}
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
                <div className="lp-feedback-lead">
                  <span className="lp-feedback-icon" aria-hidden="true">
                    {sessionState.lastEvaluation.outcome === 'POSITIVE' ? (
                      <CheckCircle2 size={24} strokeWidth={2.4} />
                    ) : (
                      <Sparkles size={22} strokeWidth={2.2} />
                    )}
                  </span>
                  <div>
                    <p className="lp-feedback-text">
                      {sessionState.lastEvaluation.feedbackMessage}
                    </p>
                  </div>
                </div>

                <div className="lp-feedback-actions">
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
                      className="btn btn-primary lp-next-btn ms-icon-inline"
                      onClick={handleAdvance}
                    >
                      <span>{isLastQuestion ? 'Finish Activity' : 'Next Question'}</span>
                      <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
                    </button>
                  )}
                </div>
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
        ) : sessionState.status === 'COMPLETED' ? (
          <section
            className={`lp-summary-card ${
              persistenceStatus === 'failed'
                ? 'lp-summary-card--error'
                : 'lp-summary-card--completed'
            }`}
            aria-label="Session summary"
            data-testid="completion-summary-card"
          >
            {persistenceStatus === 'failed' ? (
              <>
                <div className="lp-completion-hero lp-completion-hero--warn">
                  <div className="lp-state-emblem lp-state-emblem--warn" aria-hidden="true">
                    <AlertTriangle size={34} strokeWidth={2.2} />
                  </div>
                  <h2 className="lp-completion-title">
                    Save interrupted for {student.displayName}
                  </h2>
                  <p className="lp-completion-subtitle">
                    You finished <strong>{activity.title}</strong>, and your answers are still right
                    here. Tap Retry Saving to sync them.
                  </p>
                </div>

                <div className="lp-summary-stats">
                  <div className="lp-stat-box lp-stat-box--correct">
                    <span className="lp-stat-value ms-tabular">
                      {summary.correctCount}/{summary.totalQuestions}
                    </span>
                    <span className="lp-stat-label">Correct</span>
                  </div>
                  <div className="lp-stat-box lp-stat-box--accuracy">
                    <span className="lp-stat-value ms-tabular">
                      {Math.round(summary.accuracy)}%
                    </span>
                    <span className="lp-stat-label">Accuracy</span>
                  </div>
                  <div className="lp-stat-box lp-stat-box--retries">
                    <span className="lp-stat-value ms-tabular">{summary.retries}</span>
                    <span className="lp-stat-label">Retries</span>
                  </div>
                </div>

                <p className="lp-sync-pill lp-sync-pill--warn" role="status">
                  <AlertTriangle size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>
                    {persistError &&
                    !persistError.includes('All questions in the activity must be answered')
                      ? persistError
                      : 'Could not save session results right now. Please try saving again.'}
                  </span>
                </p>

                <div className="lp-summary-actions">
                  <button
                    type="button"
                    className="btn lp-next-btn"
                    onClick={() => void persistOutcome(sessionState)}
                  >
                    Retry Saving
                  </button>
                  <button type="button" className="btn btn-primary lp-next-btn" onClick={onExit}>
                    Back to Dashboard
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="lp-completion-hero">
                  <div className="lp-completion-art">
                    <CelebrationHeroArtwork tier={developmentalTier} size={114} />
                  </div>
                  <span className="lp-completion-activity-pill">{activity.title}</span>
                  <h2 className="lp-completion-title">Well done, {student.displayName}!</h2>
                  <p className="lp-completion-subtitle">
                    You finished {activity.title} at your own calm pace.
                  </p>
                </div>

                <div className="lp-summary-stats">
                  <div className="lp-stat-box lp-stat-box--correct">
                    <span className="lp-stat-value ms-tabular">
                      {summary.correctCount}/{summary.totalQuestions}
                    </span>
                    <span className="lp-stat-label">Correct</span>
                  </div>
                  <div className="lp-stat-box lp-stat-box--accuracy">
                    <span className="lp-stat-value ms-tabular">
                      {Math.round(summary.accuracy)}%
                    </span>
                    <span className="lp-stat-label">Accuracy</span>
                  </div>
                  <div className="lp-stat-box lp-stat-box--retries">
                    <span className="lp-stat-value ms-tabular">{summary.retries}</span>
                    <span className="lp-stat-label">Retries</span>
                  </div>
                </div>

                {completionRewardPreview &&
                  (() => {
                    const cachedSummary = feedbackService.getCachedSummary(student.id);
                    const projectedStars =
                      cachedSummary.totalStars + completionRewardPreview.starsEarned;
                    const newlyUnlocked = STICKER_CATALOG.find(
                      (s) =>
                        s.requiredStars > cachedSummary.totalStars &&
                        s.requiredStars <= projectedStars,
                    );
                    const featuredSticker =
                      newlyUnlocked ??
                      favoriteBuddy ??
                      STICKER_CATALOG.filter((s) => projectedStars >= s.requiredStars).slice(
                        -1,
                      )[0] ??
                      STICKER_CATALOG[0];
                    const isStickerUnlocked =
                      Boolean(newlyUnlocked) ||
                      projectedStars >= (featuredSticker?.requiredStars ?? 3);

                    return (
                      <div className="lp-completion-reward-strip">
                        <div className="lp-completion-reward-item">
                          <span className="lp-completion-reward-icon lp-completion-reward-icon--star">
                            <Star
                              size={18}
                              strokeWidth={2.2}
                              fill="currentColor"
                              aria-hidden="true"
                            />
                          </span>
                          <div>
                            <div className="lp-completion-reward-val ms-tabular">
                              +{completionRewardPreview.starsEarned}{' '}
                              {completionRewardPreview.starsEarned === 1 ? 'Star' : 'Stars'} Earned
                            </div>
                            <div className="lp-completion-reward-sub">
                              Added to your Sticker Book
                            </div>
                          </div>
                        </div>

                        <div className="lp-completion-reward-item">
                          {featuredSticker ? (
                            <span className="lp-completion-sticker-badge">
                              <StickerArtwork
                                code={featuredSticker.code}
                                size={42}
                                locked={!isStickerUnlocked}
                              />
                            </span>
                          ) : (
                            <span className="lp-completion-reward-icon lp-completion-reward-icon--award">
                              <Award size={18} strokeWidth={2.2} aria-hidden="true" />
                            </span>
                          )}
                          <div>
                            <div className="lp-completion-reward-val">
                              {newlyUnlocked
                                ? `Unlocked: ${newlyUnlocked.name}`
                                : completionRewardPreview.title}
                            </div>
                            <div className="lp-completion-reward-sub">
                              {newlyUnlocked
                                ? 'New sticker achievement!'
                                : featuredSticker
                                  ? `${featuredSticker.name} · ${completionRewardPreview.effortBadges[0]?.label ?? 'Activity Completed'}`
                                  : (completionRewardPreview.effortBadges[0]?.label ??
                                    'Activity Completed')}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {persistenceStatus === 'offline_queued' && (
                  <p className="lp-sync-pill" role="status">
                    <CloudOff size={15} strokeWidth={2.2} aria-hidden="true" />
                    <span>Offline mode: progress kept locally and queued for sync.</span>
                  </p>
                )}

                <div className="lp-summary-actions">
                  {persistenceStatus === 'idle' || persistenceStatus === 'saving' ? (
                    <button
                      type="button"
                      className="btn btn-primary lp-next-btn"
                      onClick={() => void persistOutcome(sessionState)}
                      disabled={persistenceStatus === 'saving'}
                    >
                      {student.preferences.rewardsEnabled
                        ? 'Finalize & Continue'
                        : 'Finalize Session'}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary lp-next-btn" onClick={onExit}>
                      Back to Dashboard
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        ) : (
          <section
            className="lp-summary-card lp-summary-card--incomplete"
            aria-label="Session summary"
            data-testid="incomplete-summary-card"
          >
            <div className="lp-completion-hero lp-completion-hero--paused">
              <div className="lp-state-emblem" aria-hidden="true">
                <PauseCircle size={34} strokeWidth={2.2} />
              </div>
              <h2 className="lp-completion-title">Progress saved for {student.displayName}</h2>
              <p className="lp-completion-subtitle">
                {savedResumeQuestionNumber
                  ? `You paused ${activity.title}. Next time you click Start, you can continue from Question ${savedResumeQuestionNumber} or restart from Question 1.`
                  : `You paused ${activity.title}. You can continue again anytime.`}
              </p>
            </div>

            <div className="lp-summary-stats">
              <div className="lp-stat-box lp-stat-box--correct">
                <span className="lp-stat-value ms-tabular">
                  {summary.correctCount}/{summary.totalQuestions}
                </span>
                <span className="lp-stat-label">Correct</span>
              </div>
              <div className="lp-stat-box lp-stat-box--accuracy">
                <span className="lp-stat-value ms-tabular">{Math.round(summary.accuracy)}%</span>
                <span className="lp-stat-label">Accuracy</span>
              </div>
              <div className="lp-stat-box lp-stat-box--retries">
                <span className="lp-stat-value ms-tabular">{summary.retries}</span>
                <span className="lp-stat-label">Retries</span>
              </div>
            </div>

            {(persistenceStatus === 'offline_queued' || persistenceStatus === 'failed') && (
              <p
                className={`lp-sync-pill ${persistenceStatus === 'failed' ? 'lp-sync-pill--warn' : ''}`}
                role="status"
              >
                {persistenceStatus === 'offline_queued' &&
                  'Offline mode: progress kept locally and queued for sync.'}
                {persistenceStatus === 'failed' &&
                  (persistError ?? 'Could not save results. Please retry.')}
              </p>
            )}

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

      <footer className="lp-teacher-diagnostics" aria-label="Teacher session diagnostics">
        <span>Educator Diagnostics</span>
        <button
          type="button"
          className="btn lp-diag-btn"
          onClick={() => setShowLatencyBadge((prev) => !prev)}
          aria-pressed={showLatencyBadge}
        >
          {showLatencyBadge ? 'Hide Latency' : 'Latency Info'}
        </button>
      </footer>

      {showingTutorial && !activePauseCommand && (
        <HowToPlayDialog
          heading={t('tutorial.title')}
          activity={activity}
          audioEnabled={audioEnabled}
          narrationVolume={effectiveNarrationVolume}
          reduceMotion={resolvedTheme.isReducedMotion}
          tier={developmentalTier}
          extraTimeMs={student.accommodations?.additionalResponseTimeMs ?? 0}
          onFinish={handleCloseTutorial}
        />
      )}

      {praise && !activePauseCommand && (
        <PraisePopup
          {...praise}
          tier={developmentalTier}
          reduceMotion={resolvedTheme.isReducedMotion}
          onClose={() => setPraise(null)}
        />
      )}

      {calmCornerOpen && (
        <CalmCornerModal
          studentName={student.displayName}
          sensoryConfig={activeSensoryConfig}
          favoriteBuddyCode={null}
          unlockedStickerCodes={[]}
          onResume={handleResumeFromCalmCorner}
        />
      )}

      {activePauseCommand && (
        <GlobalPauseOverlay
          command={activePauseCommand}
          onEducatorResume={
            learnerAuthService.isActive() ? undefined : () => void handleEducatorResumePause()
          }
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
                learnerTheme={resolvedTheme.theme}
                onCloseDrawer={() => setWhiteboardOpen(false)}
              />
            </Suspense>
          </SectionErrorBoundary>
        </WhiteboardDrawerDialog>
      )}
    </div>
  );
}
