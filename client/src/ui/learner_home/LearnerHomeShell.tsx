import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Activity as ActivityIcon,
  Award,
  CheckCircle2,
  Clock,
  CloudOff,
  CloudUpload,
  Heart,
  Image as ImageIcon,
  Lock,
  LogOut,
  Palette,
  PenTool,
  Play,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
  Video,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import type {
  Activity,
  AssignmentStatus,
  DifficultyLevel,
  LearnerBackgroundId,
  ProgressionLevel,
  RewardSummary,
  SensoryVisualTheme,
  Student,
} from '@shared/models/index.js';
import { SectionErrorBoundary } from '@infra/error_handling/index.js';
import {
  getLearnerBackgroundOption,
  LEARNER_BACKGROUND_OPTIONS,
  readStoredLearnerBackground,
  writeStoredLearnerBackground,
} from './learnerBackgrounds.js';
import { LivePingBadge, useLivePingPreference } from './LivePingBadge.js';

const WhiteboardView = lazy(() =>
  import('@ui/whiteboard/WhiteboardView.js').then((m) => ({
    default: m.WhiteboardView,
  })),
);
import {
  learnerAuthService,
  type HydratedLearnerAssignment,
  type LearnerVisualSchedule,
} from '@service/learner_auth/index.js';
import {
  DEFAULT_EDUCATOR_PRAISE,
  feedbackService,
  type EducatorPraiseNote,
  type LearnerMood,
  type TokenBoardState,
} from '@service/feedback_service/index.js';
import {
  hasCompletedRadiant,
  STICKER_CATALOG,
  type ProfileFrameId,
} from '@shared/models/stickerCatalog.js';
import {
  getOfflineAttemptQueue,
  getPausedSessionCheckpoint,
  OFFLINE_QUEUE_CHANGED_EVENT,
} from '@service/learning_engine/index.js';
import { useI18n, type AppLocale } from '@shared/i18n/index.js';
import { useCalmMode } from '@ui/motion/index.js';
import { useDialogFocus } from '@ui/motion/useDialogFocus.js';
import {
  ActivityCoverArt,
  CartoonArt,
  SparkBuddy,
  type MotifKey,
} from '@ui/learning_player/artwork/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { CalmCornerModal } from '@ui/learning_player/CalmCornerModal.js';
import { resolveLearnerTheme } from '@ui/learning_player/learnerTheme.js';
import { DecoratedLearnerAvatar } from '@ui/rewards_feedback/ProfileFrameAvatar.js';
import { StickerBookModal } from '@ui/rewards_feedback/StickerBookModal.js';
import { TokenBoardTrack } from '@ui/rewards_feedback/TokenBoardTrack.js';
import './LearnerHome.css';

export interface LaunchLearnerActivityPayload {
  student: Student;
  activity: Activity;
  difficulty: DifficultyLevel;
  progressionLevel?: ProgressionLevel;
  showTutorial?: boolean;
  assignmentId: string;
  assignmentStatus?: AssignmentStatus;
}

export type LearnerSyncStatus = 'synced' | 'pending' | 'offline';

export interface LearnerHomeShellProps {
  student: Student;
  onStudentUpdated: (student: Student) => void;
  onLaunchActivity: (payload: LaunchLearnerActivityPayload) => void;
  onLogout: () => void;
}

const THEME_OPTIONS: { value: SensoryVisualTheme; label: string }[] = [
  { value: 'soft_cream', label: 'Soft Cream' },
  { value: 'dark_slate', label: 'Dark Slate' },
  { value: 'high_contrast', label: 'High Contrast' },
];

const FONT_SCALE_OPTIONS: { value: number; label: string }[] = [
  { value: 1.0, label: 'A' },
  { value: 1.25, label: 'A+' },
  { value: 1.5, label: 'A++' },
];

const MOOD_OPTIONS: { value: LearnerMood; motif: MotifKey; label: string }[] = [
  { value: 'HAPPY', motif: 'happy', label: 'Happy' },
  { value: 'CALM', motif: 'calm', label: 'Calm' },
  { value: 'TIRED', motif: 'tired', label: 'Tired' },
  { value: 'NEED_A_BREAK', motif: 'break', label: 'Break' },
];

function estimateDurationMinutes(activity: Activity): number {
  if (typeof activity.estimatedMinutes === 'number' && activity.estimatedMinutes > 0) {
    return activity.estimatedMinutes;
  }
  return 4;
}

function getLocalCalendarDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isSameLocalCalendarDay(iso: string | undefined, dayKey: string): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return getLocalCalendarDayKey(parsed) === dayKey;
}

function hasScopedDraft(studentId: string, assignment: HydratedLearnerAssignment): boolean {
  if (assignment.status === 'INCOMPLETE') return true;
  if (
    getPausedSessionCheckpoint({
      studentId,
      activityId: assignment.activityId,
      difficulty: assignment.difficulty,
      assignmentId: assignment.id,
    })
  ) {
    return true;
  }
  try {
    const key = `ms_whiteboard_draft_v1:${studentId}:learner:${studentId}:${assignment.activityId}`;
    return Boolean(window.sessionStorage.getItem(key));
  } catch {
    return false;
  }
}

export function LearnerHomeShell({
  student,
  onStudentUpdated,
  onLaunchActivity,
  onLogout,
}: LearnerHomeShellProps) {
  const [assignments, setAssignments] = useState<HydratedLearnerAssignment[]>([]);
  const [rewardSummary, setRewardSummary] = useState<RewardSummary | null>(null);
  const [tokenBoard, setTokenBoard] = useState<TokenBoardState>(() =>
    feedbackService.getTokenBoard(student.id),
  );
  const [latestPraise, setLatestPraise] = useState<EducatorPraiseNote | null>(() =>
    feedbackService.getEducatorPraise(student.id),
  );
  const [selectedMood, setSelectedMood] = useState<LearnerMood | null>(
    () => feedbackService.getLatestMood(student.id)?.mood ?? null,
  );
  const [favoriteBuddyCode, setFavoriteBuddyCode] = useState<string | null>(() =>
    feedbackService.getFavoriteBuddy(student.id),
  );
  const [profileFrame, setProfileFrame] = useState<ProfileFrameId>(() =>
    feedbackService.getProfileFrame(student.id),
  );
  const [top25Rank, setTop25Rank] = useState<number | null>(null);
  const [schedules, setSchedules] = useState<LearnerVisualSchedule[]>([]);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [syncStatus, setSyncStatus] = useState<LearnerSyncStatus>('synced');
  const [pendingCount, setPendingCount] = useState<number>(0);
  const initialLoadRef = useRef<{
    studentId: string;
    controller: AbortController;
    abortTimer: number | null;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stickerBookOpen, setStickerBookOpen] = useState(false);
  const [calmCornerOpen, setCalmCornerOpen] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [backgroundPickerOpen, setBackgroundPickerOpen] = useState(false);
  const [selectedBackground, setSelectedBackground] = useState<LearnerBackgroundId>(() => {
    const fromProfile = student.preferences.sensoryConfig?.visual.homeBackground;
    if (fromProfile && LEARNER_BACKGROUND_OPTIONS.some((o) => o.id === fromProfile)) {
      return fromProfile;
    }
    return readStoredLearnerBackground(student.id) ?? 'default';
  });
  const [displayDrawerOpen, setDisplayDrawerOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [parentNoteOpen, setParentNoteOpen] = useState(false);
  const [parentNoteDraft, setParentNoteDraft] = useState('');
  const [parentNoteStatus, setParentNoteStatus] = useState<string | null>(null);
  const [parentNoteError, setParentNoteError] = useState<string | null>(null);
  const [parentNoteSending, setParentNoteSending] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [calendarDayKey, setCalendarDayKey] = useState<string>(() => getLocalCalendarDayKey());
  const [showLivePing, setShowLivePing] = useLivePingPreference(student.id);
  const { locale, setLocale, t } = useI18n();
  const { isCalmMode, toggleCalmMode } = useCalmMode();

  // Auto-reset daily Learning Path right after local midnight (or on morning wake)
  useEffect(() => {
    const syncDay = () => {
      const current = getLocalCalendarDayKey();
      setCalendarDayKey((prev) => (prev === current ? prev : current));
    };

    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      0,
      250,
    );
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = window.setTimeout(syncDay, msUntilMidnight);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDay();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [calendarDayKey]);

  const resolvedTheme = useMemo(
    () => resolveLearnerTheme(student, { calmMode: isCalmMode }),
    [student, isCalmMode],
  );
  const isSensoryLocked = Boolean(student.preferences.sensoryLocked);

  const refreshSyncBadge = useCallback(() => {
    const queued = getOfflineAttemptQueue(student.id).length;
    setPendingCount(queued);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('offline');
    } else if (queued > 0) {
      setSyncStatus('pending');
    } else {
      setSyncStatus('synced');
    }
  }, [student.id]);

  const refreshData = useCallback(
    async (signal?: AbortSignal, options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      setTokenBoard(feedbackService.getTokenBoard(student.id));
      setLatestPraise(feedbackService.getEducatorPraise(student.id));
      setSelectedMood(feedbackService.getLatestMood(student.id)?.mood ?? null);
      refreshSyncBadge();
      try {
        const [queue, summary, remoteBoard, remotePraise, remoteSchedules] = await Promise.all([
          learnerAuthService.listMyAssignments(signal),
          feedbackService.fetchStudentSummary(student.id, signal),
          feedbackService.fetchTokenBoardFromServer(student.id, signal),
          feedbackService.fetchPraiseFromServer(student.id, signal),
          learnerAuthService.listMyVisualSchedules(signal),
        ]);
        if (signal?.aborted) return;
        setAssignments(queue);
        setRewardSummary(summary);
        setTokenBoard(remoteBoard);
        if (remotePraise) setLatestPraise(remotePraise);
        setSchedules(remoteSchedules);
        if (silent) setLoadError(null);
      } catch (err) {
        if (signal?.aborted) return;
        if (!silent) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Could not load your activities right now. Please try again.',
          );
        }
      } finally {
        if (!signal?.aborted && !silent) setLoading(false);
      }
    },
    [student.id, refreshSyncBadge],
  );

  useEffect(() => {
    let entry = initialLoadRef.current;
    if (!entry || entry.studentId !== student.id || entry.controller.signal.aborted) {
      if (entry && entry.studentId !== student.id) entry.controller.abort();
      entry = { studentId: student.id, controller: new AbortController(), abortTimer: null };
      initialLoadRef.current = entry;
      void refreshData(entry.controller.signal);
    }
    if (entry.abortTimer !== null) {
      window.clearTimeout(entry.abortTimer);
      entry.abortTimer = null;
    }
    const currentEntry = entry;
    let pollController: AbortController | null = null;

    const triggerSilentRefresh = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      pollController?.abort();
      pollController = new AbortController();
      void refreshData(pollController.signal, { silent: true });
    };

    const autoRefreshTimer = window.setInterval(triggerSilentRefresh, 20_000);
    const onOnline = () => {
      refreshSyncBadge();
      triggerSilentRefresh();
    };
    const onOffline = () => refreshSyncBadge();
    const onQueueChanged = () => refreshSyncBadge();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentRefresh();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(autoRefreshTimer);
      pollController?.abort();
      currentEntry.abortTimer = window.setTimeout(() => {
        if (initialLoadRef.current === currentEntry) {
          currentEntry.controller.abort();
          initialLoadRef.current = null;
        }
      }, 0);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
      document.removeEventListener('visibilitychange', onVisibility);
      stopSpeech();
    };
  }, [refreshData, refreshSyncBadge, student.id]);

  useEffect(() => {
    if (isSensoryLocked) {
      setDisplayDrawerOpen(false);
      setBackgroundPickerOpen(false);
    }
  }, [isSensoryLocked]);

  useEffect(() => {
    const fromProfile = student.preferences.sensoryConfig?.visual.homeBackground;
    if (fromProfile && LEARNER_BACKGROUND_OPTIONS.some((o) => o.id === fromProfile)) {
      setSelectedBackground(fromProfile);
      writeStoredLearnerBackground(student.id, fromProfile);
    } else {
      const stored = readStoredLearnerBackground(student.id);
      setSelectedBackground(stored ?? 'default');
    }
  }, [student.id, student.preferences.sensoryConfig?.visual.homeBackground]);

  const activeQueue = useMemo(
    () => assignments.filter((a) => a.status !== 'COMPLETED').slice(0, 3),
    [assignments],
  );
  const completedTodayItems = useMemo(
    () =>
      assignments
        .filter(
          (a) =>
            a.status === 'COMPLETED' &&
            isSameLocalCalendarDay(a.completedAt ?? a.assignedAt, calendarDayKey),
        )
        .sort(
          (a, b) =>
            (Date.parse(a.completedAt ?? a.assignedAt) || 0) -
            (Date.parse(b.completedAt ?? b.assignedAt) || 0),
        ),
    [assignments, calendarDayKey],
  );
  const pendingPathItems = useMemo(
    () =>
      assignments
        .filter((a) => a.status !== 'COMPLETED')
        .sort(
          (a, b) =>
            (a.queueOrder ?? Number.MAX_SAFE_INTEGER) - (b.queueOrder ?? Number.MAX_SAFE_INTEGER),
        ),
    [assignments],
  );
  const learningPathItems = useMemo(
    () => [...completedTodayItems, ...pendingPathItems],
    [completedTodayItems, pendingPathItems],
  );
  const completedCount = completedTodayItems.length;
  const totalAssignedCount = learningPathItems.length;
  const pathProgressPct =
    totalAssignedCount > 0
      ? Math.min(100, Math.round((completedCount / totalAssignedCount) * 100))
      : 0;
  const isPathScrollable = learningPathItems.length > 6;

  const effectiveBackgroundId: LearnerBackgroundId =
    isCalmMode || resolvedTheme.theme === 'high_contrast' ? 'default' : selectedBackground;
  const activeBackgroundOption = useMemo(
    () => getLearnerBackgroundOption(effectiveBackgroundId),
    [effectiveBackgroundId],
  );
  const hasFancyBackground = activeBackgroundOption.kind !== 'default';
  const hasSceneBackground =
    activeBackgroundOption.kind === 'scene' && Boolean(activeBackgroundOption.imageUrl);

  const rootStyle = useMemo<CSSProperties>(() => {
    const base: CSSProperties = { ...resolvedTheme.cssVars };
    if (activeBackgroundOption.kind === 'gradient' && activeBackgroundOption.canvasBackground) {
      base.background = activeBackgroundOption.canvasBackground;
    }
    return base;
  }, [resolvedTheme.cssVars, activeBackgroundOption]);

  const draftResumeMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const item of activeQueue) {
      map[item.id] = hasScopedDraft(student.id, item);
    }
    return map;
  }, [activeQueue, student.id]);

  const nowItem = activeQueue[0] ?? null;
  const nextItems = activeQueue.slice(1, 3);
  const totalStars = rewardSummary?.totalStars ?? 0;
  const totalPoints = rewardSummary?.totalPoints ?? 0;
  const radiantComplete = hasCompletedRadiant(totalStars, rewardSummary?.badges);
  const tokenSlots = Math.max(1, tokenBoard.targetTokens || 5);
  const praiseText = latestPraise?.message || DEFAULT_EDUCATOR_PRAISE;

  useEffect(() => {
    setProfileFrame(feedbackService.getProfileFrame(student.id));
    return feedbackService.subscribeProfileFrameChanges((updatedStudentId, frameId) => {
      if (updatedStudentId === student.id) {
        setProfileFrame(frameId);
      }
    });
  }, [student.id]);

  useEffect(() => {
    if (!radiantComplete) {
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
  }, [radiantComplete, student.id]);

  async function handleThemeChange(theme: SensoryVisualTheme) {
    if (isSensoryLocked || savingPref) return;
    setSavingPref(true);
    try {
      const nextSensory = {
        ...resolvedTheme.sensoryConfig,
        visual: { ...resolvedTheme.sensoryConfig.visual, theme },
      };
      const updatedPrefs = await learnerAuthService.updateMyPreferences({
        visualHighContrast: theme === 'high_contrast',
        sensoryConfig: nextSensory,
      });
      onStudentUpdated({ ...student, preferences: updatedPrefs });
    } catch {
      // Keep current visual settings if locked server-side
    } finally {
      setSavingPref(false);
    }
  }

  async function handleFontScaleChange(fontScale: number) {
    if (isSensoryLocked || savingPref) return;
    setSavingPref(true);
    try {
      const nextSensory = {
        ...resolvedTheme.sensoryConfig,
        visual: { ...resolvedTheme.sensoryConfig.visual, fontScale },
      };
      const updatedPrefs = await learnerAuthService.updateMyPreferences({
        sensoryConfig: nextSensory,
      });
      onStudentUpdated({ ...student, preferences: updatedPrefs });
    } catch {
      // Keep current font scale if locked server-side
    } finally {
      setSavingPref(false);
    }
  }

  async function handleBackgroundChange(homeBackground: LearnerBackgroundId) {
    if (isSensoryLocked) return;
    setSelectedBackground(homeBackground);
    writeStoredLearnerBackground(student.id, homeBackground);
    if (savingPref) return;
    setSavingPref(true);
    try {
      const nextSensory = {
        ...resolvedTheme.sensoryConfig,
        visual: { ...resolvedTheme.sensoryConfig.visual, homeBackground },
      };
      const updatedPrefs = await learnerAuthService.updateMyPreferences({
        sensoryConfig: nextSensory,
      });
      onStudentUpdated({ ...student, preferences: updatedPrefs });
    } catch {
      // Keep local choice saved for this student if offline or unavailable
    } finally {
      setSavingPref(false);
    }
  }

  const serverBuddy = student.preferences.sensoryConfig?.visual.favoriteBuddy;
  const serverFrame = student.preferences.sensoryConfig?.visual.profileFrame;

  // Hydrate buddy + frame from the saved learner profile so they persist across sessions/devices.
  // If only local storage has a choice (legacy), push it up to the profile once.
  useEffect(() => {
    if (serverBuddy) {
      if (feedbackService.getFavoriteBuddy(student.id) !== serverBuddy) {
        feedbackService.setFavoriteBuddy(student.id, serverBuddy);
      }
      setFavoriteBuddyCode(serverBuddy);
    }
    if (serverFrame) {
      const stored = feedbackService.getProfileFrame(student.id);
      if (stored !== serverFrame) {
        feedbackService.setProfileFrame(student.id, serverFrame as ProfileFrameId);
      }
      setProfileFrame(serverFrame as ProfileFrameId);
    }
  }, [student.id, serverBuddy, serverFrame]);

  async function persistLearnerVisual(partial: { favoriteBuddy?: string; profileFrame?: string }) {
    try {
      const nextSensory = {
        ...resolvedTheme.sensoryConfig,
        visual: { ...resolvedTheme.sensoryConfig.visual, ...partial },
      };
      const updatedPrefs = await learnerAuthService.updateMyPreferences({
        sensoryConfig: nextSensory,
      });
      onStudentUpdated({ ...student, preferences: updatedPrefs });
    } catch {
      // Keep the local choice if offline or display settings are locked by the teacher
    }
  }

  useEffect(() => {
    const localBuddy = feedbackService.getFavoriteBuddy(student.id);
    const localFrame = feedbackService.getProfileFrame(student.id);
    const legacy: { favoriteBuddy?: string; profileFrame?: string } = {};
    if (!serverBuddy && localBuddy) legacy.favoriteBuddy = localBuddy;
    if (!serverFrame && localFrame !== 'classic') legacy.profileFrame = localFrame;
    if (legacy.favoriteBuddy || legacy.profileFrame) {
      void persistLearnerVisual(legacy);
    }
    // Run once per learner to migrate legacy local-only choices to the saved profile
  }, [student.id]);

  function handleMoodSelect(mood: LearnerMood) {
    if (selectedMood === mood) return;
    setSelectedMood(mood);
    void feedbackService.submitMoodCheckIn(student.id, mood);
  }

  function launchAssignment(item: HydratedLearnerAssignment) {
    stopSpeech();
    onLaunchActivity({
      student,
      activity: item.activity,
      difficulty: item.difficulty,
      progressionLevel: item.progressionLevel,
      showTutorial: item.showTutorial,
      assignmentId: item.id,
      assignmentStatus: item.status,
    });
  }

  return (
    <div
      className={`ms-learner-home ms-sensory-root ${hasFancyBackground ? 'ms-learner-home--custom-bg' : ''} ${hasSceneBackground ? 'ms-learner-home--scene-bg' : ''}`}
      {...resolvedTheme.dataAttributes}
      data-home-bg={effectiveBackgroundId}
      style={rootStyle}
    >
      {hasSceneBackground && activeBackgroundOption.imageUrl && (
        <div
          className="ms-learner-scene-backdrop ms-calm-decorative"
          aria-hidden="true"
          style={{ backgroundImage: `url("${activeBackgroundOption.imageUrl}")` }}
        />
      )}
      <div className="ms-learner-home-inner">
        <header className="ms-learner-header">
          <div className="ms-learner-identity">
            <DecoratedLearnerAvatar
              studentId={student.id}
              displayName={student.displayName}
              avatarPreset={student.avatarEmoji}
              avatarColor={student.avatarColor}
              size={78}
              frameId={profileFrame}
              favoriteBuddyCode={favoriteBuddyCode}
              top25Rank={top25Rank}
            />
            <div className="ms-learner-greeting">
              <h1 className="ms-learner-name">
                {t('home.greeting')}, {student.displayName}!
              </h1>
              <div className="ms-learner-stats">
                <span className="ms-learner-star-pill" aria-label={`${totalStars} stars earned`}>
                  <Star size={16} fill="currentColor" aria-hidden="true" />
                  {totalStars} {totalStars === 1 ? t('home.star') : t('home.stars')}
                </span>

                {radiantComplete && (
                  <button
                    type="button"
                    className="ms-learner-top25-pill"
                    onClick={() => setStickerBookOpen(true)}
                    aria-label={
                      top25Rank
                        ? `Top 25 Rank ${top25Rank}, ${totalPoints} points`
                        : `Radiant, ${totalPoints} points`
                    }
                  >
                    <Award size={15} strokeWidth={2.3} aria-hidden="true" />
                    <span>
                      {top25Rank ? `Top #${top25Rank} · ` : 'Radiant · '}
                      {totalPoints} pts
                    </span>
                  </button>
                )}

                {syncStatus === 'offline' && (
                  <span
                    className="ms-learner-meta-pill ms-learner-meta-pill--pending"
                    role="status"
                  >
                    <CloudOff size={13} aria-hidden="true" />
                    {t('home.offline')}
                  </span>
                )}
                {syncStatus === 'pending' && (
                  <span
                    className="ms-learner-meta-pill ms-learner-meta-pill--pending"
                    role="status"
                  >
                    <CloudUpload size={13} aria-hidden="true" />
                    {pendingCount} waiting to sync
                  </span>
                )}

                {isSensoryLocked && (
                  <span
                    className="ms-learner-meta-pill"
                    title="Display settings are set by your teacher"
                  >
                    <Lock size={12} aria-hidden="true" />
                    {t('home.displayLocked')}
                  </span>
                )}
                <LivePingBadge enabled={showLivePing} />
              </div>
            </div>
          </div>

          <div className="ms-learner-header-actions" style={{ position: 'relative' }}>
            <div className="ms-learner-control-dock" role="toolbar" aria-label="Learner tools">
              <button
                type="button"
                className={`ms-hover-pill-btn ${stickerBookOpen ? 'ms-hover-pill-btn--active' : ''}`}
                title={t('home.openStickers')}
                aria-label={t('home.openStickers')}
                onClick={() => {
                  stopSpeech();
                  setSettingsMenuOpen(false);
                  setStickerBookOpen(true);
                }}
              >
                <Sparkles size={17} strokeWidth={2} aria-hidden="true" />
                <span className="ms-hover-pill-label">{t('home.stickersShort')}</span>
              </button>
              <button
                type="button"
                className={`ms-hover-pill-btn ${calmCornerOpen ? 'ms-hover-pill-btn--active' : ''}`}
                title={t('home.calmCorner')}
                aria-label={t('home.calmCorner')}
                onClick={() => {
                  stopSpeech();
                  setSettingsMenuOpen(false);
                  setCalmCornerOpen(true);
                }}
              >
                <Heart size={17} strokeWidth={2} aria-hidden="true" />
                <span className="ms-hover-pill-label">{t('home.calmCorner')}</span>
              </button>
              <button
                type="button"
                className="ms-hover-pill-btn"
                title="Whiteboard"
                aria-label="Whiteboard"
                onClick={() => {
                  stopSpeech();
                  setSettingsMenuOpen(false);
                  setWhiteboardOpen(true);
                }}
              >
                <PenTool size={17} strokeWidth={2} aria-hidden="true" />
                <span className="ms-hover-pill-label">Whiteboard</span>
              </button>
              {!isSensoryLocked && (
                <button
                  type="button"
                  className={`ms-hover-pill-btn ${backgroundPickerOpen ? 'ms-hover-pill-btn--active' : ''}`}
                  title="Background"
                  aria-label="Background"
                  aria-expanded={backgroundPickerOpen}
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    setDisplayDrawerOpen(false);
                    setBackgroundPickerOpen((prev) => !prev);
                  }}
                >
                  <Palette size={17} strokeWidth={2} aria-hidden="true" />
                  <span className="ms-hover-pill-label">Background</span>
                </button>
              )}
              <button
                type="button"
                className={`ms-hover-pill-btn ${isCalmMode ? 'ms-hover-pill-btn--calm-on' : ''}`}
                title={isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                aria-label={isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                aria-pressed={isCalmMode}
                onClick={toggleCalmMode}
              >
                <Wind size={17} strokeWidth={2} aria-hidden="true" />
                <span className="ms-hover-pill-label">
                  {isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}
                </span>
              </button>
              <button
                type="button"
                className={`ms-hover-pill-btn ${settingsMenuOpen || displayDrawerOpen ? 'ms-hover-pill-btn--active' : ''}`}
                title="Settings"
                aria-expanded={settingsMenuOpen}
                aria-haspopup="menu"
                aria-label="Parent and display settings"
                onClick={() => setSettingsMenuOpen((prev) => !prev)}
              >
                <Settings size={17} strokeWidth={2} aria-hidden="true" />
                <span className="ms-hover-pill-label">Settings</span>
              </button>
            </div>
            {settingsMenuOpen && (
              <div className="ms-learner-settings-popover" role="menu" aria-label="Settings menu">
                {!isSensoryLocked && (
                  <button
                    type="button"
                    role="menuitem"
                    className="ms-learner-menu-item"
                    onClick={() => {
                      setSettingsMenuOpen(false);
                      setBackgroundPickerOpen(false);
                      setDisplayDrawerOpen((prev) => !prev);
                    }}
                  >
                    <SlidersHorizontal size={16} aria-hidden="true" />
                    {t('home.displaySettings')}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showLivePing}
                  className="ms-learner-menu-item"
                  onClick={() => {
                    setShowLivePing(!showLivePing);
                    setSettingsMenuOpen(false);
                  }}
                >
                  <ActivityIcon size={16} aria-hidden="true" />
                  <span>{showLivePing ? 'Live Ping: On' : 'Live Ping: Off'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ms-learner-menu-item"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    setParentNoteStatus(null);
                    setParentNoteOpen(true);
                  }}
                >
                  <Heart size={16} aria-hidden="true" />
                  Note to Teacher
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ms-learner-menu-item ms-learner-menu-item--danger"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    setSignOutConfirmOpen(true);
                  }}
                >
                  <LogOut size={16} aria-hidden="true" />
                  {t('home.signOut')}
                </button>
              </div>
            )}
          </div>
        </header>

        {!isSensoryLocked && displayDrawerOpen && (
          <section className="ms-learner-sensory-drawer" aria-label={t('home.displaySettings')}>
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">{t('home.theme')}</span>
              <div className="ms-seg-track" role="group" aria-label={t('home.theme')}>
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="ms-seg-btn"
                    aria-pressed={resolvedTheme.theme === opt.value}
                    disabled={savingPref}
                    onClick={() => void handleThemeChange(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">{t('home.textSize')}</span>
              <div className="ms-seg-track" role="group" aria-label={t('home.textSize')}>
                {FONT_SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="ms-seg-btn"
                    aria-pressed={
                      Math.abs(resolvedTheme.sensoryConfig.visual.fontScale - opt.value) < 0.05
                    }
                    disabled={savingPref}
                    onClick={() => void handleFontScaleChange(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">{t('home.language')}</span>
              <div className="ms-seg-track" role="group" aria-label={t('home.language')}>
                {(['en', 'ms'] as AppLocale[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    className="ms-seg-btn"
                    aria-pressed={locale === code}
                    onClick={() => setLocale(code)}
                  >
                    {code === 'en' ? 'EN' : 'BM'}
                  </button>
                ))}
              </div>
            </div>
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">Live Ping</span>
              <div className="ms-seg-track" role="group" aria-label="Live Ping">
                <button
                  type="button"
                  className="ms-seg-btn"
                  aria-pressed={!showLivePing}
                  onClick={() => setShowLivePing(false)}
                >
                  Off
                </button>
                <button
                  type="button"
                  className="ms-seg-btn"
                  aria-pressed={showLivePing}
                  onClick={() => setShowLivePing(true)}
                >
                  On
                </button>
              </div>
            </div>
            <button
              type="button"
              className="ms-dock-icon-btn"
              title="Close display settings"
              aria-label="Close display settings"
              onClick={() => setDisplayDrawerOpen(false)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </section>
        )}

        {!isSensoryLocked && backgroundPickerOpen && (
          <section className="ms-bg-picker" aria-label="Choose your background">
            <div className="ms-bg-picker-head">
              <div className="ms-bg-picker-title-wrap">
                <Palette size={17} strokeWidth={2.2} aria-hidden="true" />
                <h2 className="ms-bg-picker-title">Choose Background</h2>
                {isCalmMode && (
                  <span className="ms-bg-picker-calm-note">
                    Calm Mode is on. Decorative backgrounds are paused until Calm Mode is off.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="ms-learner-action-btn ms-learner-action-btn--subtle"
                aria-label="Close background picker"
                onClick={() => setBackgroundPickerOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="ms-bg-picker-section">
              <span className="ms-bg-picker-group-label">Gradients</span>
              <div className="ms-bg-swatch-grid">
                {LEARNER_BACKGROUND_OPTIONS.filter((opt) => opt.kind !== 'scene').map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ms-bg-swatch-card ${selectedBackground === opt.id ? 'ms-bg-swatch-card--active' : ''}`}
                    aria-pressed={selectedBackground === opt.id}
                    onClick={() => void handleBackgroundChange(opt.id)}
                  >
                    <span
                      className="ms-bg-swatch-preview"
                      style={{ background: opt.previewCss }}
                      aria-hidden="true"
                    />
                    <span className="ms-bg-swatch-label">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="ms-bg-picker-section">
              <span className="ms-bg-picker-group-label">
                <ImageIcon size={13} aria-hidden="true" />
                <span>Illustrated Scenes</span>
              </span>
              <div className="ms-bg-swatch-grid ms-bg-swatch-grid--scenes">
                {LEARNER_BACKGROUND_OPTIONS.filter((opt) => opt.kind === 'scene').map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ms-bg-swatch-card ms-bg-swatch-card--scene ${selectedBackground === opt.id ? 'ms-bg-swatch-card--active' : ''}`}
                    aria-pressed={selectedBackground === opt.id}
                    onClick={() => void handleBackgroundChange(opt.id)}
                  >
                    <span
                      className="ms-bg-swatch-preview ms-bg-swatch-preview--scene"
                      style={{
                        backgroundColor: opt.previewCss,
                        backgroundImage: opt.imageUrl ? `url("${opt.imageUrl}")` : undefined,
                      }}
                      aria-hidden="true"
                    />
                    <span className="ms-bg-swatch-label">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        <main
          aria-labelledby="my-activities-heading"
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <div className="ms-learner-section-header">
            <h2 id="my-activities-heading" className="ms-learner-section-title">
              {t('home.myActivities')}
            </h2>
            {totalAssignedCount > 0 && (
              <span
                className="ms-duo-progress-pill"
                aria-label={`${completedCount} ${t('home.of')} ${totalAssignedCount} ${t('home.completed').toLowerCase()}`}
              >
                <CheckCircle2 size={15} strokeWidth={2.3} aria-hidden="true" />
                <span>
                  {completedCount}/{totalAssignedCount} {t('home.done')}
                </span>
              </span>
            )}
          </div>

          {!loading && !loadError && learningPathItems.length > 0 && (
            <section
              className="ms-duo-path-card ms-duo-surface"
              aria-label={t('home.learningPathAria')}
              data-testid="learner-learning-path"
            >
              <div className="ms-duo-path-head">
                <div>
                  <span className="ms-duo-path-kicker">{t('home.learningPath')}</span>
                  <span className="ms-duo-path-summary">
                    {completedCount} {t('home.of')} {totalAssignedCount}{' '}
                    {t('home.activitiesCompletedOf')}
                  </span>
                </div>
                <span className="ms-duo-path-pct ms-tabular">{pathProgressPct}%</span>
              </div>
              <div
                className="ms-duo-path-progress-track"
                role="progressbar"
                aria-label={t('home.learningPathProgress')}
                aria-valuenow={pathProgressPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="ms-duo-path-progress-fill"
                  style={{ width: `${pathProgressPct}%` }}
                />
              </div>
              <ol
                className={`ms-duo-path-rail ${isPathScrollable ? 'ms-duo-path-rail--scrollable' : ''}`}
                data-scrollable={isPathScrollable ? 'true' : 'false'}
              >
                {learningPathItems.map((item, idx) => {
                  const isDone = item.status === 'COMPLETED';
                  const isCurrent = nowItem?.id === item.id;
                  const stateLabel = isDone
                    ? t('home.pathReplay')
                    : isCurrent
                      ? t('home.pathCurrent')
                      : t('home.pathUpNext');
                  const ariaStatus = isDone ? t('home.pathCompletedReplay') : stateLabel;
                  return (
                    <li key={item.id} className="ms-duo-path-step">
                      <button
                        type="button"
                        className={`ms-duo-path-node ${
                          isDone
                            ? 'ms-duo-path-node--done'
                            : isCurrent
                              ? 'ms-duo-path-node--current'
                              : 'ms-duo-path-node--upcoming'
                        }`}
                        title={
                          isDone
                            ? `${t('home.pathReplay')} ${item.activity.title}`
                            : item.activity.title
                        }
                        aria-current={isCurrent ? 'step' : undefined}
                        aria-label={`${item.activity.title}: ${ariaStatus}`}
                        onClick={() => launchAssignment(item)}
                      >
                        <span className="ms-duo-path-circle" aria-hidden="true">
                          {isDone ? (
                            <CheckCircle2 size={24} strokeWidth={2.6} />
                          ) : isCurrent ? (
                            <Play size={22} fill="currentColor" />
                          ) : (
                            <span>{idx + 1}</span>
                          )}
                        </span>
                        <span className="ms-duo-path-label">
                          {t('home.step')} {idx + 1}
                        </span>
                        <span className="ms-duo-path-state">
                          {isDone && <RotateCcw size={11} strokeWidth={2.4} aria-hidden="true" />}
                          <span>{stateLabel}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {loading ? (
            <div className="ms-learner-empty" role="status" aria-busy="true">
              <p style={{ margin: 0, fontWeight: 600 }}>Loading your activities...</p>
            </div>
          ) : loadError ? (
            <div className="ms-learner-empty" role="alert">
              <p style={{ margin: 0, fontWeight: 600 }}>{loadError}</p>
              <button
                type="button"
                className="ms-learner-next-btn"
                onClick={() => void refreshData()}
              >
                Try Again
              </button>
            </div>
          ) : !nowItem ? (
            <div className="ms-learner-empty ms-duo-surface">
              <SparkBuddy pose="cheer" size={160} />
              <h3 className="ms-learner-empty-title">{t('home.allDone')}</h3>

              <div className="ms-learner-mood-row" role="group" aria-label="How are you feeling?">
                {MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="ms-learner-mood-btn ms-duo-btn-secondary"
                    aria-pressed={selectedMood === opt.value}
                    onClick={() => handleMoodSelect(opt.value)}
                  >
                    <CartoonArt motif={opt.motif} size={58} />
                    <span>{t(`mood.${opt.value}` as Parameters<typeof t>[0], opt.label)}</span>
                  </button>
                ))}
              </div>

              <span className="ms-learner-saved-badge" role="status">
                <CheckCircle2 size={13} aria-hidden="true" />
                {t('home.savedForTeacher')}
              </span>
            </div>
          ) : (
            <>
              {/* Duolingo-style Unit Banner */}
              <div className="ms-duo-unit-banner">
                <div className="ms-duo-unit-copy">
                  <span className="ms-duo-unit-kicker">
                    Step {Math.min(completedCount + 1, Math.max(1, totalAssignedCount))} of{' '}
                    {Math.max(1, totalAssignedCount)}
                  </span>
                  <span className="ms-duo-unit-sub">
                    {activeQueue.length === 1
                      ? '1 activity ready to play'
                      : `${activeQueue.length} activities queued`}
                  </span>
                </div>
                <div className="ms-duo-step-dots" aria-hidden="true">
                  {Array.from({ length: Math.min(6, Math.max(1, totalAssignedCount)) }).map(
                    (_, idx) => {
                      const isDone = idx < completedCount;
                      const isCurrent = idx === completedCount;
                      return (
                        <span
                          key={idx}
                          className={`ms-duo-step-dot ${isDone ? 'ms-duo-step-dot--done' : ''} ${isCurrent ? 'ms-duo-step-dot--current' : ''}`}
                        />
                      );
                    },
                  )}
                </div>
              </div>

              <article className="ms-learner-now-card ms-duo-surface" aria-label="Current activity">
                <ActivityCoverArt
                  activity={nowItem.activity}
                  className="ms-learner-now-cover"
                  decorative
                  wide
                />
                <div className="ms-learner-now-content">
                  <div className="ms-learner-card-badges">
                    <span className="ms-learner-badge ms-learner-badge--now">{t('home.now')}</span>
                    <span className="ms-learner-meta-pill">
                      <Clock size={12} aria-hidden="true" />~
                      {estimateDurationMinutes(nowItem.activity)} min
                    </span>
                    {nowItem.showTutorial && (
                      <span className="ms-learner-badge ms-learner-badge--tutorial">
                        <Video size={12} aria-hidden="true" />
                        Tutorial
                      </span>
                    )}
                    {draftResumeMap[nowItem.id] && (
                      <span className="ms-learner-badge ms-learner-badge--resume">
                        {t('home.continue')}
                      </span>
                    )}
                  </div>
                  <h3 className="ms-learner-now-title">{nowItem.activity.title}</h3>
                  {nowItem.activity.description && (
                    <p className="ms-learner-now-desc">{nowItem.activity.description}</p>
                  )}
                </div>
                <div className="ms-learner-now-actions">
                  {student.preferences.audioEnabled && (
                    <button
                      type="button"
                      className="ms-learner-action-btn ms-duo-audio-btn"
                      aria-label={`Read aloud ${nowItem.activity.title}`}
                      onClick={() =>
                        speakPrompt(
                          `${nowItem.activity.title}. ${nowItem.activity.description ?? ''}`,
                          student.preferences.audioEnabled,
                        )
                      }
                    >
                      <Volume2 size={26} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="ms-learner-start-btn ms-duo-btn-primary"
                    onClick={() => launchAssignment(nowItem)}
                  >
                    <Play size={26} fill="currentColor" aria-hidden="true" />
                    {draftResumeMap[nowItem.id] ? t('home.continue') : t('home.start')}
                  </button>
                </div>
              </article>

              {nextItems.length > 0 && (
                <div className="ms-learner-next-grid" aria-label="Next activities">
                  {nextItems.map((item, idx) => (
                    <article key={item.id} className="ms-learner-next-card ms-duo-surface">
                      <ActivityCoverArt
                        activity={item.activity}
                        className="ms-learner-next-cover"
                        decorative
                        wide
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="ms-learner-card-badges">
                          <span className="ms-duo-step-chip" aria-hidden="true">
                            {idx + 2}
                          </span>
                          <span className="ms-learner-badge ms-learner-badge--next">
                            {t('home.next')}
                          </span>
                          <span className="ms-learner-meta-pill">
                            <Clock size={12} aria-hidden="true" />~
                            {estimateDurationMinutes(item.activity)} min
                          </span>
                          {item.showTutorial && (
                            <span className="ms-learner-badge ms-learner-badge--tutorial">
                              <Video size={11} aria-hidden="true" />
                              Video
                            </span>
                          )}
                        </div>
                        <h3 className="ms-learner-next-title">{item.activity.title}</h3>
                      </div>
                      <button
                        type="button"
                        className="ms-learner-next-btn ms-duo-btn-secondary"
                        onClick={() => launchAssignment(item)}
                      >
                        <Play size={16} fill="currentColor" aria-hidden="true" />
                        {draftResumeMap[item.id] ? t('home.continue') : t('home.start')}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </main>

        <section className="ms-learner-info-grid" aria-label="Progress and encouragement">
          <div className="ms-learner-panel">
            <h3 className="ms-learner-panel-title">
              <Trophy size={18} aria-hidden="true" />
              {t('home.tokenBoard')}
            </h3>
            <TokenBoardTrack
              tokensEarned={tokenBoard.tokensEarned}
              targetTokens={tokenSlots}
              goalLabel={tokenBoard.goalLabel}
              size="lg"
            />
          </div>

          <div className="ms-learner-panel">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <h3 className="ms-learner-panel-title">
                <Heart size={18} aria-hidden="true" />
                {t('home.fromTeacher')}
              </h3>
              <button
                type="button"
                className="ms-learner-speak-btn"
                aria-label="Read teacher message aloud"
                onClick={() => speakPrompt(praiseText, student.preferences.audioEnabled)}
              >
                <Volume2 size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="ms-learner-praise-quote">{praiseText}</p>
            {latestPraise?.educatorName && (
              <p className="ms-learner-praise-meta">From {latestPraise.educatorName}</p>
            )}
          </div>
        </section>

        {schedules.length > 0 && schedules[0].items.length > 0 && (
          <section className="ms-learner-panel ms-duo-surface" aria-label="Daily routine">
            <h3 className="ms-learner-panel-title">{schedules[0].title}</h3>
            <div className="ms-duo-routine-track">
              {schedules[0].items.map((item, idx) => {
                const done = Boolean(checkedItems[item.id]);
                const stepLabel = item.label?.trim() || `Step ${idx + 1}`;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ms-duo-routine-step ${done ? 'ms-duo-routine-step--done' : ''}`}
                    aria-pressed={done}
                    onClick={() =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                  >
                    <span className="ms-duo-routine-node" aria-hidden="true">
                      {done ? <CheckCircle2 size={18} strokeWidth={2.5} /> : idx + 1}
                    </span>
                    <span className="ms-duo-routine-label">{stepLabel}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {whiteboardOpen && (
        <LearnerWhiteboardDrawer onClose={() => setWhiteboardOpen(false)}>
          <SectionErrorBoundary
            sectionName="Whiteboard"
            resetKey={`${student.id}:home`}
            onReset={() => setWhiteboardOpen(false)}
          >
            <Suspense
              fallback={
                <div className="ms-learner-modal-card" role="status">
                  Loading whiteboard...
                </div>
              }
            >
              <WhiteboardView
                mode="drawer"
                ownerAccountId={student.id}
                draftScopeKey={`learner:${student.id}:home`}
                contextLabel={`${student.displayName} · Whiteboard`}
                learnerTheme={resolvedTheme.theme}
                onCloseDrawer={() => setWhiteboardOpen(false)}
              />
            </Suspense>
          </SectionErrorBoundary>
        </LearnerWhiteboardDrawer>
      )}

      {stickerBookOpen && (
        <StickerBookModal
          student={student}
          initialSummary={rewardSummary ?? undefined}
          canEditPraise={false}
          onFavoriteBuddyChange={(code) => {
            setFavoriteBuddyCode(code);
            void persistLearnerVisual({ favoriteBuddy: code });
          }}
          onProfileFrameChange={(frameId) => {
            setProfileFrame(frameId);
            void persistLearnerVisual({ profileFrame: frameId });
          }}
          onClose={() => setStickerBookOpen(false)}
        />
      )}

      {calmCornerOpen && (
        <CalmCornerModal
          studentName={student.displayName}
          sensoryConfig={resolvedTheme.sensoryConfig}
          favoriteBuddyCode={favoriteBuddyCode}
          unlockedStickerCodes={STICKER_CATALOG.filter(
            (s) =>
              s.tier === 'bronze' &&
              (totalStars >= s.requiredStars || Boolean(rewardSummary?.badges.includes(s.code))),
          ).map((s) => s.code)}
          onResume={() => setCalmCornerOpen(false)}
        />
      )}

      {parentNoteOpen && (
        <ParentNoteDialog
          studentName={student.displayName}
          draft={parentNoteDraft}
          status={parentNoteStatus}
          error={parentNoteError}
          sending={parentNoteSending}
          onDraftChange={(val) => {
            setParentNoteDraft(val);
            if (parentNoteError) setParentNoteError(null);
            if (parentNoteStatus) setParentNoteStatus(null);
          }}
          onClose={() => {
            if (!parentNoteSending) {
              setParentNoteOpen(false);
              setParentNoteError(null);
            }
          }}
          onSend={async () => {
            if (parentNoteSending) return;
            const trimmed = parentNoteDraft.trim();
            if (!trimmed) return;
            if (trimmed.length > 320) {
              setParentNoteError('Please keep notes to 320 characters or fewer.');
              return;
            }
            setParentNoteSending(true);
            setParentNoteError(null);
            setParentNoteStatus(null);
            try {
              await learnerAuthService.sendCaregiverNote(trimmed);
              setParentNoteDraft((current) => (current.trim() === trimmed ? '' : current));
              setParentNoteStatus('Sent to teacher!');
            } catch {
              setParentNoteError('Could not send right now. Please try when online.');
            } finally {
              setParentNoteSending(false);
            }
          }}
        />
      )}

      {signOutConfirmOpen && (
        <SignOutConfirmDialog
          title={t('home.signOutConfirm')}
          description={t('home.signOutDesc')}
          stayLabel={t('home.stayHere')}
          signOutLabel={t('home.signOut')}
          onCancel={() => setSignOutConfirmOpen(false)}
          onConfirm={() => {
            setSignOutConfirmOpen(false);
            onLogout();
          }}
        />
      )}
    </div>
  );
}

function LearnerWhiteboardDrawer({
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
      className="ms-learner-wb-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Learner Whiteboard"
        className="ms-learner-wb-dialog"
      >
        {children}
      </div>
    </div>
  );
}

interface ParentNoteDialogProps {
  studentName: string;
  draft: string;
  status: string | null;
  error: string | null;
  sending: boolean;
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onSend: () => Promise<void>;
}

function ParentNoteDialog({
  studentName,
  draft,
  status,
  error,
  sending,
  onDraftChange,
  onClose,
  onSend,
}: ParentNoteDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({
    containerRef: dialogRef,
    onClose,
    closeDisabled: sending,
    initialFocusSelector: 'textarea',
  });

  const trimmedLength = draft.trim().length;

  return (
    <div
      className="ms-learner-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="parent-note-title"
        className="ms-learner-modal-card"
        style={{ textAlign: 'left' }}
      >
        <h2 id="parent-note-title" style={{ margin: 0, fontSize: '1.18rem' }}>
          Note to Teacher
        </h2>
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--lp-muted, #4b5873)' }}>
          Tip: Give {studentName} about 10 seconds to try before helping.
        </p>
        <textarea
          rows={3}
          value={draft}
          disabled={sending}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder="e.g. Had a good morning today and tried independently."
          style={{
            width: '100%',
            borderRadius: 12,
            border: '1.5px solid var(--lp-border, #dce4f5)',
            padding: 10,
            fontFamily: 'inherit',
            fontSize: '0.95rem',
            background: 'var(--lp-surface-2, #f4f7ff)',
            color: 'var(--lp-ink, #172033)',
          }}
        />
        <p
          style={{
            margin: 0,
            fontSize: '0.78rem',
            color: trimmedLength > 320 ? '#b91c1c' : 'var(--lp-muted, #4b5873)',
            textAlign: 'right',
          }}
        >
          {trimmedLength}/320
        </p>
        {error && (
          <p
            role="alert"
            style={{ margin: 0, fontSize: '0.86rem', color: '#b91c1c', fontWeight: 600 }}
          >
            {error}
          </p>
        )}
        {status && (
          <p
            role="status"
            style={{ margin: 0, fontSize: '0.86rem', color: '#15803d', fontWeight: 600 }}
          >
            {status}
          </p>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="ms-learner-action-btn"
            disabled={sending}
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="ms-learner-action-btn ms-learner-action-btn--accent"
            disabled={sending || trimmedLength === 0 || trimmedLength > 320}
            onClick={() => void onSend()}
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SignOutConfirmDialogProps {
  title: string;
  description: string;
  stayLabel: string;
  signOutLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

function SignOutConfirmDialog({
  title,
  description,
  stayLabel,
  signOutLabel,
  onCancel,
  onConfirm,
}: SignOutConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({
    containerRef: dialogRef,
    onClose: onCancel,
  });

  return (
    <div
      className="ms-learner-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="learner-signout-title"
        className="ms-learner-modal-card"
      >
        <h2 id="learner-signout-title" style={{ margin: 0, fontSize: '1.25rem' }}>
          {title}
        </h2>
        <p style={{ margin: 0, color: 'var(--lp-muted, #4b5873)', fontSize: '0.95rem' }}>
          {description}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 4 }}>
          <button type="button" className="ms-learner-action-btn" onClick={onCancel}>
            {stayLabel}
          </button>
          <button
            type="button"
            className="ms-learner-action-btn ms-learner-action-btn--danger"
            onClick={onConfirm}
          >
            {signOutLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
