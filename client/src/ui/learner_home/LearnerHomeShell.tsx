import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CloudOff,
  CloudUpload,
  Heart,
  Lock,
  LogOut,
  Play,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  Wind,
} from 'lucide-react';
import type {
  Activity,
  AssignmentStatus,
  DifficultyLevel,
  ProgressionLevel,
  RewardSummary,
  SensoryVisualTheme,
  Student,
} from '@shared/models/index.js';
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
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  getOfflineAttemptQueue,
  getPausedSessionCheckpoint,
  OFFLINE_QUEUE_CHANGED_EVENT,
} from '@service/learning_engine/index.js';
import { useI18n, type AppLocale } from '@shared/i18n/index.js';
import { useCalmMode } from '@ui/motion/index.js';
import { useDialogFocus } from '@ui/motion/useDialogFocus.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import {
  ActivityCoverArt,
  CartoonArt,
  SparkBuddy,
  type MotifKey,
} from '@ui/learning_player/artwork/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { CalmCornerModal } from '@ui/learning_player/CalmCornerModal.js';
import { resolveLearnerTheme } from '@ui/learning_player/learnerTheme.js';
import { StickerBookModal } from '@ui/rewards_feedback/StickerBookModal.js';
import { TokenBoardTrack } from '@ui/rewards_feedback/TokenBoardTrack.js';
import { BuddyCompanion } from '@ui/rewards_feedback/BuddyCompanion.js';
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
  const [lionHappy, setLionHappy] = useState(false);
  const [displayDrawerOpen, setDisplayDrawerOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [parentNoteOpen, setParentNoteOpen] = useState(false);
  const [parentNoteDraft, setParentNoteDraft] = useState('');
  const [parentNoteStatus, setParentNoteStatus] = useState<string | null>(null);
  const [parentNoteError, setParentNoteError] = useState<string | null>(null);
  const [parentNoteSending, setParentNoteSending] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const { locale, setLocale, t } = useI18n();
  const { isCalmMode, toggleCalmMode } = useCalmMode();

  const resolvedTheme = useMemo(
    () => resolveLearnerTheme(student, { calmMode: isCalmMode }),
    [student, isCalmMode],
  );
  const isSensoryLocked = Boolean(student.preferences.sensoryLocked);
  const reduceMotion = resolvedTheme.isReducedMotion || !student.preferences.animationEnabled;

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
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError(null);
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
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not load your activities right now. Please try again.',
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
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
    const onOnline = () => refreshSyncBadge();
    const onOffline = () => refreshSyncBadge();
    const onQueueChanged = () => refreshSyncBadge();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
    return () => {
      currentEntry.abortTimer = window.setTimeout(() => {
        if (initialLoadRef.current === currentEntry) {
          currentEntry.controller.abort();
          initialLoadRef.current = null;
        }
      }, 0);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChanged);
      stopSpeech();
    };
  }, [refreshData, refreshSyncBadge, student.id]);

  useEffect(() => {
    if (isSensoryLocked) {
      setDisplayDrawerOpen(false);
    }
  }, [isSensoryLocked]);

  const activeQueue = useMemo(
    () => assignments.filter((a) => a.status !== 'COMPLETED').slice(0, 3),
    [assignments],
  );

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
  const tokenSlots = Math.max(1, tokenBoard.targetTokens || 5);
  const praiseText = latestPraise?.message || DEFAULT_EDUCATOR_PRAISE;
  const favoriteBuddy = useMemo(
    () =>
      favoriteBuddyCode
        ? (STICKER_CATALOG.find((s) => s.code === favoriteBuddyCode) ?? null)
        : null,
    [favoriteBuddyCode],
  );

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
      className="ms-learner-home ms-sensory-root"
      {...resolvedTheme.dataAttributes}
      style={resolvedTheme.cssVars}
    >
      <div className="ms-learner-home-inner">
        <header className="ms-learner-header">
          <div
            className="ms-calm-decorative"
            style={{ position: 'absolute', right: 18, top: 16, zIndex: 2 }}
          >
            <BuddyCompanion
              favoriteBuddyCode={favoriteBuddyCode}
              unlockedStickerCodes={STICKER_CATALOG.filter(
                (s) =>
                  s.series === 'starter' &&
                  (totalStars >= s.requiredStars ||
                    Boolean(rewardSummary?.badges.includes(s.code))),
              ).map((s) => s.code)}
              mood={lionHappy && !reduceMotion ? 'happy' : 'idle'}
              reduceMotion={reduceMotion}
              size={76}
              onClick={() => {
                if (reduceMotion || !favoriteBuddyCode) return;
                setLionHappy(true);
                window.setTimeout(() => setLionHappy(false), 550);
              }}
            />
          </div>
          <div className="ms-learner-identity">
            <LearnerAvatar
              studentId={student.id}
              displayName={student.displayName}
              avatarPreset={student.avatarEmoji}
              avatarColor={student.avatarColor}
              size={76}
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
                {favoriteBuddy && (
                  <span className="ms-learner-meta-pill" title={favoriteBuddy.name}>
                    <span aria-hidden="true">{favoriteBuddy.emoji}</span>
                    Buddy
                  </span>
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
              </div>
            </div>
          </div>

          <div className="ms-learner-header-actions" style={{ position: 'relative' }}>
            <button
              type="button"
              className={`ms-calm-toggle-btn ${isCalmMode ? 'ms-calm-toggle-btn--active' : ''}`}
              aria-pressed={isCalmMode}
              onClick={toggleCalmMode}
            >
              <Wind size={17} strokeWidth={2} aria-hidden="true" />
              <span>{isCalmMode ? 'Calm Mode: On' : 'Calm Mode'}</span>
            </button>
            <button
              type="button"
              className="ms-learner-action-btn ms-learner-action-btn--subtle"
              aria-expanded={settingsMenuOpen}
              aria-haspopup="menu"
              aria-label="Parent and display settings"
              onClick={() => setSettingsMenuOpen((prev) => !prev)}
            >
              <Settings size={19} aria-hidden="true" />
            </button>
            {settingsMenuOpen && (
              <div className="ms-learner-settings-popover" role="menu" aria-label="Settings menu">
                {!isSensoryLocked && (
                  <button
                    type="button"
                    role="menuitem"
                    className="ms-learner-menu-item"
                    onClick={() => {
                      setSettingsMenuOpen(false);
                      setDisplayDrawerOpen((prev) => !prev);
                    }}
                  >
                    <SlidersHorizontal size={16} aria-hidden="true" />
                    {t('home.displaySettings')}
                  </button>
                )}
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
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="ms-learner-chip-btn"
                  aria-pressed={resolvedTheme.theme === opt.value}
                  disabled={savingPref}
                  onClick={() => void handleThemeChange(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">{t('home.textSize')}</span>
              {FONT_SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="ms-learner-chip-btn"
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
            <div className="ms-learner-sensory-group">
              <span className="ms-learner-sensory-label">{t('home.language')}</span>
              {(['en', 'ms'] as AppLocale[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  className="ms-learner-chip-btn"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                >
                  {code === 'en' ? 'EN' : 'BM'}
                </button>
              ))}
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
          </div>

          {loading ? (
            <div className="ms-learner-empty" role="status" aria-busy="true">
              <p style={{ margin: 0, fontWeight: 600 }}>Loading your activities…</p>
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
            <div className="ms-learner-empty">
              <SparkBuddy pose="cheer" size={168} />
              <h3 className="ms-learner-empty-title">{t('home.allDone')}</h3>

              <div className="ms-learner-mood-row" role="group" aria-label="How are you feeling?">
                {MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="ms-learner-mood-btn"
                    aria-pressed={selectedMood === opt.value}
                    onClick={() => handleMoodSelect(opt.value)}
                  >
                    <CartoonArt motif={opt.motif} size={64} />
                    <span>{t(`mood.${opt.value}` as Parameters<typeof t>[0], opt.label)}</span>
                  </button>
                ))}
              </div>

              <div className="ms-learner-dual-exits">
                <button
                  type="button"
                  className="ms-learner-start-btn"
                  onClick={() => setStickerBookOpen(true)}
                >
                  <Sparkles size={20} aria-hidden="true" />
                  {t('home.openStickers')}
                </button>
                <button
                  type="button"
                  className="ms-learner-action-btn ms-learner-action-btn--lg"
                  onClick={() => setCalmCornerOpen(true)}
                >
                  <Wind size={20} aria-hidden="true" />
                  {t('home.calmCorner')}
                </button>
              </div>

              <span className="ms-learner-saved-badge" role="status">
                <CheckCircle2 size={13} aria-hidden="true" />
                {t('home.savedForTeacher')}
              </span>
            </div>
          ) : (
            <>
              <article className="ms-learner-now-card" aria-label="Current activity">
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
                      className="ms-learner-action-btn"
                      aria-label={`Read aloud ${nowItem.activity.title}`}
                      onClick={() =>
                        speakPrompt(
                          `${nowItem.activity.title}. ${nowItem.activity.description ?? ''}`,
                          student.preferences.audioEnabled,
                        )
                      }
                    >
                      <Volume2 size={28} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="ms-learner-start-btn"
                    onClick={() => launchAssignment(nowItem)}
                  >
                    <Play size={28} fill="currentColor" aria-hidden="true" />
                    {draftResumeMap[nowItem.id] ? t('home.continue') : t('home.start')}
                  </button>
                </div>
              </article>

              {nextItems.length > 0 && (
                <div className="ms-learner-next-grid" aria-label="Next activities">
                  {nextItems.map((item) => (
                    <article key={item.id} className="ms-learner-next-card">
                      <ActivityCoverArt
                        activity={item.activity}
                        className="ms-learner-next-cover"
                        decorative
                        wide
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="ms-learner-card-badges">
                          <span className="ms-learner-badge ms-learner-badge--next">
                            {t('home.next')}
                          </span>
                          <span className="ms-learner-meta-pill">
                            <Clock size={12} aria-hidden="true" />~
                            {estimateDurationMinutes(item.activity)} min
                          </span>
                        </div>
                        <h3 className="ms-learner-next-title">{item.activity.title}</h3>
                      </div>
                      <button
                        type="button"
                        className="ms-learner-next-btn"
                        onClick={() => launchAssignment(item)}
                      >
                        <Play size={16} aria-hidden="true" />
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
              <p className="ms-learner-praise-meta">— {latestPraise.educatorName}</p>
            )}
          </div>
        </section>

        {schedules.length > 0 && schedules[0].items.length > 0 && (
          <section className="ms-learner-panel" aria-label="Daily routine">
            <h3 className="ms-learner-panel-title">{schedules[0].title}</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {schedules[0].items.map((item) => {
                const done = Boolean(checkedItems[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="ms-learner-mood-btn"
                    aria-pressed={done}
                    onClick={() =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {stickerBookOpen && (
        <StickerBookModal
          student={student}
          initialSummary={rewardSummary ?? undefined}
          canEditPraise={false}
          onFavoriteBuddyChange={setFavoriteBuddyCode}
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
              s.series === 'starter' &&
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
