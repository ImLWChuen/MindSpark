import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BatteryLow,
  BookOpen,
  Check,
  ClipboardCopy,
  Crown,
  Flame,
  Frame,
  Gift,
  Heart,
  Lightbulb,
  Lock,
  Moon,
  Palette,
  Pencil,
  Smile,
  Sparkles,
  Star,
  Trophy,
  Wind,
  X,
} from 'lucide-react';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type { Student } from '@shared/models/student.model.js';
import {
  getHighestUnlockedTier,
  getStickerTierMeta,
  getUnlockedStickers,
  hasCompletedRadiant,
  isProfileFrameUnlocked,
  PROFILE_FRAMES,
  RADIANT_COMPLETION_STARS,
  STICKER_CATALOG,
  STICKER_TIERS,
  type ProfileFrameId,
  type RadiantLeaderboardResponse,
  type StickerTierId,
} from '@shared/models/stickerCatalog.js';
import {
  DEFAULT_EDUCATOR_PRAISE,
  feedbackService,
  PRESET_EDUCATOR_PRAISES,
  PRESET_TOKEN_GOALS,
  type EducatorPraiseNote,
  type TokenBoardState,
} from '@service/feedback_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { useCalmMode } from '@ui/motion/index.js';
import { resolveLearnerTheme } from '@ui/learning_player/learnerTheme.js';
import { StickerArtwork, TierCrestIcon } from '@ui/learning_player/artwork/index.js';
import { DecoratedLearnerAvatar } from './ProfileFrameAvatar.js';
import { sensorySound } from './soundSynthesizer.js';
import { TokenBoardTrack } from './TokenBoardTrack.js';
import './RewardsFeedback.css';

export interface StickerBookModalProps {
  student: Student;
  initialSummary?: RewardSummary;
  canEditPraise?: boolean;
  onFavoriteBuddyChange?: (stickerCode: string) => void;
  onProfileFrameChange?: (frameId: ProfileFrameId) => void;
  onStudentUpdated?: (updated: Student) => void;
  onClose: () => void;
}

type ModalTab = 'stickers' | 'frames' | 'leaderboard' | 'praise' | 'insights';

function getRequiredStars(sticker: Record<string, unknown>): number {
  if (typeof sticker.requiredStars === 'number') return sticker.requiredStars;
  if (typeof sticker.starsRequired === 'number') return sticker.starsRequired;
  if (typeof sticker.threshold === 'number') return sticker.threshold;
  return 3;
}

export function StickerBookModal({
  student,
  initialSummary,
  canEditPraise = false,
  onFavoriteBuddyChange,
  onProfileFrameChange,
  onStudentUpdated,
  onClose,
}: StickerBookModalProps) {
  const [activeTier, setActiveTier] = useState<StickerTierId>('bronze');
  const [activeTab, setActiveTab] = useState<ModalTab>('stickers');
  const [editingGoal, setEditingGoal] = useState(false);

  const [summary, setSummary] = useState<RewardSummary>(
    () => initialSummary ?? feedbackService.getCachedSummary(student.id),
  );
  const [praiseNote, setPraiseNote] = useState<EducatorPraiseNote | null>(() =>
    feedbackService.getEducatorPraise(student.id),
  );
  const [tokenBoard, setTokenBoard] = useState<TokenBoardState>(() =>
    feedbackService.getTokenBoard(student.id),
  );
  const [favoriteBuddyCode, setFavoriteBuddyCode] = useState<string | null>(() =>
    feedbackService.getFavoriteBuddy(student.id),
  );
  const [profileFrame, setProfileFrame] = useState<ProfileFrameId>(() =>
    feedbackService.getProfileFrame(student.id),
  );
  const [leaderboard, setLeaderboard] = useState<RadiantLeaderboardResponse | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [customPraise, setCustomPraise] = useState('');
  const [customGoal, setCustomGoal] = useState('');
  const [selectedStickerCode, setSelectedStickerCode] = useState<string | null>(null);
  const [copiedParentNote, setCopiedParentNote] = useState(false);
  const [parentNoteFallbackText, setParentNoteFallbackText] = useState<string | null>(null);
  const [calmModeEnabledLocal, setCalmModeEnabledLocal] = useState(
    !student.preferences.animationEnabled,
  );
  const [calmModeError, setCalmModeError] = useState<string | null>(null);
  const [enablingCalmMode, setEnablingCalmMode] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const { isCalmMode: globalCalmMode, setCalmMode: setGlobalCalmMode } = useCalmMode();
  const resolvedTheme = resolveLearnerTheme(student, { calmMode: globalCalmMode });
  const { celebrationSoundEnabled, rewardsEnabled } = student.preferences;
  const isCalmMode = globalCalmMode || calmModeEnabledLocal;
  const canPlayAudio = rewardsEnabled && celebrationSoundEnabled && !isCalmMode;
  const metrics = feedbackService.getResilienceMetrics(student.id);
  const practiceStreak = feedbackService.getPracticeStreak(student.id);
  const moodInsights = feedbackService.getMoodInsights(student.id);
  const radiantComplete = hasCompletedRadiant(summary.totalStars, summary.badges);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      stopSpeech();
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    void feedbackService.fetchStudentSummary(student.id).then((fresh) => {
      if (active) setSummary(fresh);
    });
    const unsubscribe = feedbackService.subscribeSummaryChanges((updated) => {
      if (active && updated.studentId === student.id) {
        setSummary(updated);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [student.id]);

  // Fetch the Top 25 Hall of Stars leaderboard ONLY once Radiant is finished
  useEffect(() => {
    if (!radiantComplete) {
      setLeaderboard(null);
      if (activeTab === 'leaderboard') {
        setActiveTab('stickers');
      }
      return;
    }
    const controller = new AbortController();
    setLoadingLeaderboard(true);
    void feedbackService
      .fetchRadiantLeaderboard(student.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLeaderboard(res);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingLeaderboard(false);
        }
      });
    return () => controller.abort();
  }, [radiantComplete, student.id, activeTab]);

  async function handleEnableCalmMode() {
    if (enablingCalmMode || isCalmMode) return;
    setEnablingCalmMode(true);
    setCalmModeError(null);
    const nextPrefs = {
      ...student.preferences,
      animationEnabled: false,
      celebrationSoundEnabled: false,
    };
    try {
      const updatedPrefs = await profileService.updateStudentPreferences(student.id, nextPrefs);
      setCalmModeEnabledLocal(true);
      setGlobalCalmMode(true);
      onStudentUpdated?.({
        ...student,
        preferences: updatedPrefs,
      });
    } catch (err) {
      setCalmModeError(
        err instanceof Error ? err.message : 'Unable to save Calm Mode right now. Please retry.',
      );
    } finally {
      setEnablingCalmMode(false);
    }
  }

  function handleSelectPraise(text: string) {
    const saved = feedbackService.saveEducatorPraise(student.id, text);
    if (saved) setPraiseNote(saved);
  }

  function handleCustomPraiseSubmit(e: FormEvent) {
    e.preventDefault();
    if (!customPraise.trim()) return;
    handleSelectPraise(customPraise.slice(0, 120));
    setCustomPraise('');
  }

  function handleSelectTokenGoal(goal: string) {
    const updated = feedbackService.updateTokenBoardGoal(student.id, goal, false);
    setTokenBoard(updated);
    setEditingGoal(false);
  }

  function handleCustomGoalSubmit(e: FormEvent) {
    e.preventDefault();
    if (!customGoal.trim()) return;
    handleSelectTokenGoal(customGoal.slice(0, 60));
    setCustomGoal('');
  }

  function handleResetTokens() {
    const reset = feedbackService.updateTokenBoardGoal(student.id, tokenBoard.goalLabel, true);
    setTokenBoard(reset);
  }

  function handleClaimReward() {
    const claimed = feedbackService.claimTokenBoardReward(student.id);
    setTokenBoard(claimed);
    sensorySound.playStickerUnlockChime(canPlayAudio);
    if (canPlayAudio) {
      speakPrompt(`Reward claimed! Enjoy ${tokenBoard.goalLabel}!`, true);
    }
  }

  function handleChooseFavoriteBuddy(stickerCode: string, stickerName: string) {
    const saved = feedbackService.setFavoriteBuddy(student.id, stickerCode);
    setFavoriteBuddyCode(saved);
    onFavoriteBuddyChange?.(saved);
    sensorySound.playGentleTap(canPlayAudio);
    if (canPlayAudio) {
      speakPrompt(`${stickerName} is now your learning buddy!`, true);
    }
  }

  function handleEquipFrame(frameId: ProfileFrameId, label: string) {
    const saved = feedbackService.setProfileFrame(student.id, frameId);
    setProfileFrame(saved);
    onProfileFrameChange?.(saved);
    sensorySound.playGentleTap(canPlayAudio);
    if (canPlayAudio) {
      speakPrompt(`${label} equipped on your profile!`, true);
    }
  }

  async function handleCopyParentUpdate() {
    const text = feedbackService.buildParentTakeHomeNote(student.id, student.displayName);
    setParentNoteFallbackText(null);
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      setCopiedParentNote(false);
      setParentNoteFallbackText(text);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedParentNote(true);
      setTimeout(() => setCopiedParentNote(false), 2500);
    } catch {
      setCopiedParentNote(false);
      setParentNoteFallbackText(text);
    }
  }

  function handleStickerCardClick(
    sticker: (typeof STICKER_CATALOG)[number],
    unlocked: boolean,
    starsLeft: number,
  ) {
    setSelectedStickerCode(sticker.code);
    if (unlocked) {
      sensorySound.playGentleTap(canPlayAudio);
      if (canPlayAudio) {
        speakPrompt(`${sticker.name}! ${sticker.description}. You earned this sticker!`, true);
      }
    } else if (canPlayAudio) {
      speakPrompt(`${sticker.name}. Collect ${starsLeft} more stars to unlock!`, true);
    }
  }

  const unlockedByStars = useMemo(
    () => new Set(getUnlockedStickers(summary.totalStars).map((s) => s.code)),
    [summary.totalStars],
  );
  const badgeSet = useMemo(() => new Set(summary.badges), [summary.badges]);

  const isStickerUnlocked = (code: string) => badgeSet.has(code) || unlockedByStars.has(code);

  const tierProgressMap = useMemo(() => {
    const map = new Map<StickerTierId, { unlocked: number; total: number }>();
    for (const tier of STICKER_TIERS) {
      const stickersInTier = STICKER_CATALOG.filter((s) => s.tier === tier.id);
      const unlocked = stickersInTier.filter((s) => isStickerUnlocked(s.code)).length;
      map.set(tier.id, { unlocked, total: stickersInTier.length });
    }
    return map;
  }, [badgeSet, unlockedByStars]);

  const standardTiers = useMemo(() => STICKER_TIERS.filter((t) => !t.group), []);
  const iridescentTiers = useMemo(() => STICKER_TIERS.filter((t) => t.group === 'Iridescent'), []);

  const activeTierMeta = getStickerTierMeta(activeTier);
  const visibleStickers = useMemo(
    () => STICKER_CATALOG.filter((s) => s.tier === activeTier),
    [activeTier],
  );
  const activeTierCounts = tierProgressMap.get(activeTier) ?? { unlocked: 0, total: 6 };
  const nextTierIndex = STICKER_TIERS.findIndex((t) => t.id === activeTier) + 1;
  const nextTierMeta = nextTierIndex < STICKER_TIERS.length ? STICKER_TIERS[nextTierIndex] : null;
  const activeTierCompleted =
    activeTierCounts.total > 0 && activeTierCounts.unlocked >= activeTierCounts.total;

  const highestTierId = getHighestUnlockedTier(summary.totalStars);
  const highestTier = getStickerTierMeta(highestTierId ?? 'bronze');
  const highestTierCounts = tierProgressMap.get(highestTier.id) ?? { unlocked: 0, total: 6 };
  const top25Rank = leaderboard?.unlocked ? leaderboard.currentLearnerRank : null;
  const currentPoints = leaderboard?.currentLearnerPoints ?? summary.totalPoints ?? 0;

  const goalCompleted = tokenBoard.tokensEarned >= tokenBoard.targetTokens;
  const activeSticker = STICKER_CATALOG.find((s) => s.code === selectedStickerCode) ?? null;
  const activeStickerUnlocked = activeSticker ? isStickerUnlocked(activeSticker.code) : false;
  const hasWellbeingAlert = metrics.suggestCalmMode || moodInsights.recentFatigueAlert;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${student.displayName}'s Sticker Book`}
      data-testid="sticker-book-modal"
      className="ms-sensory-root rf-overlay sb-overlay"
      {...resolvedTheme.dataAttributes}
      style={resolvedTheme.cssVars}
    >
      <div className="rf-dialog sb-dialog">
        {/* Clean Header */}
        <div className="sb-header">
          <div>
            <h2 className="ms-icon-inline sb-title">
              <BookOpen size={22} strokeWidth={2.2} aria-hidden="true" />
              <span>{student.displayName}&apos;s Rewards &amp; Progress</span>
            </h2>
            <div className="sb-meta-row">
              <span className="sb-meta-pill sb-meta-pill--gold">
                <Star
                  size={14}
                  strokeWidth={2}
                  fill="var(--lp-gold-star, #eab308)"
                  color="var(--lp-gold-ink, #713f12)"
                  aria-hidden="true"
                />
                <span>{summary.totalStars} Stars</span>
              </span>
              <span className="sb-meta-pill">
                <Flame size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>
                  {practiceStreak.totalDays} Brave {practiceStreak.totalDays === 1 ? 'Day' : 'Days'}
                </span>
              </span>
              <span className={`sb-meta-pill sb-meta-pill--tier-${highestTier.id}`}>
                <TierCrestIcon tier={highestTier.id} size={15} />
                <span>
                  {highestTier.label} ({highestTierCounts.unlocked}/{highestTierCounts.total})
                </span>
              </span>
              {radiantComplete && (
                <span className="sb-meta-pill sb-meta-pill--top25">
                  <Award size={14} strokeWidth={2.3} aria-hidden="true" />
                  <span>
                    {top25Rank ? `Top #${top25Rank} · ` : 'Radiant · '}
                    {currentPoints} pts
                  </span>
                </span>
              )}
            </div>
          </div>

          <button ref={closeBtnRef} type="button" onClick={onClose} className="rf-small-btn">
            <span>Close</span>
            <X size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label="Rewards and Profile Sections"
          className="sb-tablist sb-tablist--flex"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stickers'}
            onClick={() => setActiveTab('stickers')}
            className={`sb-tab-btn ${activeTab === 'stickers' ? 'sb-tab-btn--active' : ''}`}
          >
            <Palette size={15} strokeWidth={2} aria-hidden="true" />
            <span>{canEditPraise ? 'Stickers & Goal' : 'Stickers'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'frames'}
            onClick={() => setActiveTab('frames')}
            className={`sb-tab-btn ${activeTab === 'frames' ? 'sb-tab-btn--active' : ''}`}
          >
            <Frame size={15} strokeWidth={2} aria-hidden="true" />
            <span>Profile Frame</span>
          </button>
          {radiantComplete && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'leaderboard'}
              onClick={() => setActiveTab('leaderboard')}
              className={`sb-tab-btn sb-tab-btn--top25 ${activeTab === 'leaderboard' ? 'sb-tab-btn--active' : ''}`}
            >
              <Trophy size={15} strokeWidth={2.1} aria-hidden="true" />
              <span>Top 25</span>
            </button>
          )}
          {canEditPraise && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'praise'}
                onClick={() => setActiveTab('praise')}
                className={`sb-tab-btn ${activeTab === 'praise' ? 'sb-tab-btn--active' : ''}`}
              >
                <Heart size={15} strokeWidth={2} aria-hidden="true" />
                <span>Encouragement</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'insights'}
                onClick={() => setActiveTab('insights')}
                className={`sb-tab-btn ${activeTab === 'insights' ? 'sb-tab-btn--active' : ''}`}
              >
                <BarChart3 size={15} strokeWidth={2} aria-hidden="true" />
                <span>Mood &amp; Insights</span>
                {hasWellbeingAlert && (
                  <span aria-label="Attention needed" className="sb-alert-dot" />
                )}
              </button>
            </>
          )}
        </div>

        {/* TAB 1: STICKERS & TOKEN BOARD */}
        {activeTab === 'stickers' && (
          <div>
            {/* Compact Token Board Bar */}
            <div className={`rf-journey-card ${goalCompleted ? 'rf-journey-card--complete' : ''}`}>
              <div className="rf-journey-head">
                <span className="ms-icon-inline">
                  <span>
                    FIRST-THEN GOAL ({tokenBoard.tokensEarned}/{tokenBoard.targetTokens} TOKENS)
                  </span>
                  {tokenBoard.goalsCompletedCount > 0 && (
                    <span className="ms-icon-inline">
                      <span aria-hidden="true">•</span>
                      <Trophy size={13} strokeWidth={2.2} aria-hidden="true" />
                      <span>{tokenBoard.goalsCompletedCount} Claimed</span>
                    </span>
                  )}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                }}
              >
                <div className="ms-icon-inline" style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                  {goalCompleted && <Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />}
                  <span>
                    {goalCompleted
                      ? `Ready to Claim: ${tokenBoard.goalLabel}`
                      : `Then: ${tokenBoard.goalLabel}`}
                  </span>
                </div>

                <TokenBoardTrack
                  tokensEarned={tokenBoard.tokensEarned}
                  targetTokens={tokenBoard.targetTokens}
                  size="sm"
                />
              </div>

              {/* Action buttons for Token Board */}
              <div
                style={{ display: 'flex', gap: '0.5rem', marginTop: '0.7rem', flexWrap: 'wrap' }}
              >
                {goalCompleted && (
                  <button
                    type="button"
                    onClick={handleClaimReward}
                    className="rf-btn rf-btn--success"
                  >
                    <Gift size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>Claim Reward</span>
                  </button>
                )}
                {canEditPraise && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingGoal((prev) => !prev)}
                      className="rf-small-btn"
                    >
                      {editingGoal ? (
                        'Hide Goal Options'
                      ) : (
                        <>
                          <Pencil size={13} strokeWidth={2} aria-hidden="true" />
                          <span>Change Goal</span>
                        </>
                      )}
                    </button>
                    <button type="button" onClick={handleResetTokens} className="rf-small-btn">
                      Reset Tokens
                    </button>
                  </>
                )}
              </div>

              {/* Collapsible Goal Picker */}
              {canEditPraise && editingGoal && (
                <div
                  style={{
                    marginTop: '0.75rem',
                    paddingTop: '0.7rem',
                    borderTop: '1.5px dashed var(--lp-border-strong, #cfc4ae)',
                  }}
                >
                  <div className="rf-chip-row" style={{ marginBottom: '0.55rem' }}>
                    {PRESET_TOKEN_GOALS.map((goal) => (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => handleSelectTokenGoal(goal)}
                        className={`rf-chip-btn ${
                          tokenBoard.goalLabel === goal ? 'rf-chip-btn--active' : ''
                        }`}
                      >
                        {goal}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={handleCustomGoalSubmit}
                    style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}
                  >
                    <input
                      type="text"
                      value={customGoal}
                      onChange={(e) => setCustomGoal(e.target.value)}
                      placeholder="Custom reward (e.g., 3 mins Train Video)"
                      maxLength={60}
                      className="sb-input"
                    />
                    <button type="submit" className="rf-small-btn rf-small-btn--accent">
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Learner's Educator Note Banner */}
            {!canEditPraise && (
              <div className="ms-icon-inline sb-note-banner">
                <Heart size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>{praiseNote ? praiseNote.message : DEFAULT_EDUCATOR_PRAISE}</span>
              </div>
            )}

            {/* Selected Sticker Spotlight */}
            {activeSticker && (
              <div className="sb-spotlight">
                <div className="sb-spotlight-info">
                  <StickerArtwork
                    code={activeSticker.code}
                    tier={activeSticker.tier}
                    size={50}
                    locked={!activeStickerUnlocked}
                  />
                  <div>
                    <div className="sb-spotlight-name">{activeSticker.name}</div>
                    <div className="sb-spotlight-desc">
                      {activeStickerUnlocked
                        ? activeSticker.description
                        : `Collect ${Math.max(0, activeSticker.requiredStars - summary.totalStars)} more stars to unlock ${activeSticker.name}!`}
                    </div>
                  </div>
                </div>

                {activeStickerUnlocked && (
                  <button
                    type="button"
                    onClick={() =>
                      handleChooseFavoriteBuddy(activeSticker.code, activeSticker.name)
                    }
                    className={`rf-small-btn ${
                      favoriteBuddyCode === activeSticker.code ? 'rf-small-btn--accent' : ''
                    }`}
                  >
                    <Star
                      size={13}
                      strokeWidth={2.2}
                      fill={favoriteBuddyCode === activeSticker.code ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                    <span>
                      {favoriteBuddyCode === activeSticker.code
                        ? 'My Learning Buddy'
                        : 'Set as My Buddy'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Duolingo-Inspired 8-Tier League Ribbon */}
            <div className="sb-tier-ribbon" role="tablist" aria-label="Sticker tiers">
              {standardTiers.map((tier) => {
                const selected = activeTier === tier.id;
                const progress = tierProgressMap.get(tier.id) ?? { unlocked: 0, total: 6 };
                const tierLocked = summary.totalStars < tier.minStars && progress.unlocked === 0;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTier(tier.id)}
                    className={`sb-tier-pill sb-tier-pill--${tier.id} ${selected ? 'sb-tier-pill--active' : ''} ${tierLocked ? 'sb-tier-pill--locked' : ''}`}
                  >
                    <TierCrestIcon tier={tier.id} size={18} />
                    <span>{tier.shortLabel}</span>
                    {tierLocked ? (
                      <Lock size={11} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <span className="sb-tier-pill-count">
                        {progress.unlocked}/{progress.total}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="sb-iridescent-group" aria-label="Iridescent tiers">
                <span className="sb-iridescent-group-label">Iridescent</span>
                <div className="sb-iridescent-group-btns">
                  {iridescentTiers.map((tier) => {
                    const selected = activeTier === tier.id;
                    const progress = tierProgressMap.get(tier.id) ?? { unlocked: 0, total: 6 };
                    const tierLocked =
                      summary.totalStars < tier.minStars && progress.unlocked === 0;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActiveTier(tier.id)}
                        className={`sb-tier-pill sb-tier-pill--${tier.id} ${selected ? 'sb-tier-pill--active' : ''} ${tierLocked ? 'sb-tier-pill--locked' : ''}`}
                      >
                        <TierCrestIcon tier={tier.id} size={18} />
                        <span>{tier.shortLabel}</span>
                        {tierLocked ? (
                          <Lock size={11} strokeWidth={2.2} aria-hidden="true" />
                        ) : (
                          <span className="sb-tier-pill-count">
                            {progress.unlocked}/{progress.total}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Active Tier Banner */}
            <div className={`sb-tier-banner sb-tier-banner--${activeTier}`}>
              <div className="sb-tier-banner-left">
                <TierCrestIcon tier={activeTier} size={26} />
                <div>
                  <div className="sb-tier-banner-title">
                    {activeTierMeta.label} Tier · {activeTierMeta.subtitle}
                  </div>
                  <div className="sb-tier-banner-sub">{activeTierMeta.unlockHint}</div>
                </div>
              </div>
              <span className="sb-tier-banner-badge">
                {activeTierCounts.unlocked} / {activeTierCounts.total}
              </span>
            </div>

            {/* 3x2 Tier-Styled Sticker Grid */}
            <div className="sb-sticker-grid">
              {visibleStickers.map((sticker) => {
                const required = getRequiredStars(sticker as unknown as Record<string, unknown>);
                const unlocked = isStickerUnlocked(sticker.code);
                const starsLeft = Math.max(0, required - summary.totalStars);
                const isSelected = selectedStickerCode === sticker.code;
                const isBuddy = favoriteBuddyCode === sticker.code;

                return (
                  <button
                    key={sticker.code}
                    type="button"
                    onClick={() => handleStickerCardClick(sticker, unlocked, starsLeft)}
                    className={`sb-sticker-card ${
                      unlocked
                        ? `sb-sticker-card--unlocked sb-sticker-card--tier-${sticker.tier}`
                        : 'sb-sticker-card--locked'
                    } ${isSelected ? 'sb-sticker-card--selected' : ''}`}
                  >
                    {isBuddy && (
                      <span className="sb-buddy-tag">
                        <Star size={11} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                        <span>Buddy</span>
                      </span>
                    )}
                    <StickerArtwork
                      code={sticker.code}
                      tier={sticker.tier}
                      size={58}
                      locked={!unlocked}
                    />
                    <div className="ms-icon-inline sb-sticker-name">
                      {(sticker.tier === 'gold' ||
                        sticker.tier === 'crimson' ||
                        sticker.tier === 'ascendant' ||
                        sticker.tier === 'radiant') &&
                        unlocked && <Crown size={13} strokeWidth={2.2} aria-hidden="true" />}
                      <span>{sticker.name}</span>
                    </div>
                    <div className="sb-sticker-desc">{sticker.description}</div>
                    <div
                      className={`sb-sticker-status ${
                        unlocked ? `sb-sticker-status--tier-${sticker.tier}` : ''
                      }`}
                    >
                      {unlocked ? (
                        <>
                          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                          <span>{activeTierMeta.shortLabel}</span>
                        </>
                      ) : (
                        <>
                          <span>{starsLeft} more</span>
                          <Star size={12} strokeWidth={2} fill="currentColor" aria-hidden="true" />
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tier Progression Footer */}
            <div className="sb-tier-footer">
              {radiantComplete && activeTier === 'radiant' ? (
                <div className="sb-tier-footer-row">
                  <span className="sb-tier-footer-strong">
                    Radiant Mastered! Keep collecting points to climb the Top 25.
                  </span>
                  <button
                    type="button"
                    className="rf-small-btn rf-small-btn--accent"
                    onClick={() => setActiveTab('leaderboard')}
                  >
                    <Trophy size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>Open Top 25</span>
                  </button>
                </div>
              ) : activeTierCompleted && nextTierMeta ? (
                <div className="sb-tier-footer-row">
                  <span className="sb-tier-footer-strong">
                    {activeTierMeta.label} Complete! Ready for {nextTierMeta.label}?
                  </span>
                  <button
                    type="button"
                    className="rf-small-btn rf-small-btn--accent"
                    onClick={() => setActiveTier(nextTierMeta.id)}
                  >
                    <TierCrestIcon tier={nextTierMeta.id} size={15} />
                    <span>Open {nextTierMeta.shortLabel}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="sb-tier-footer-meta">
                    <span>
                      {activeTierCounts.unlocked} / {activeTierCounts.total} {activeTierMeta.label}{' '}
                      stickers collected
                    </span>
                    <span>
                      {nextTierMeta
                        ? `Unlock ${nextTierMeta.shortLabel} at ${nextTierMeta.minStars} ⭐`
                        : `Complete Radiant at ${RADIANT_COMPLETION_STARS} ⭐ to unlock Top 25`}
                    </span>
                  </div>
                  <div className="sb-tier-progress-track">
                    <div
                      className={`sb-tier-progress-fill sb-tier-progress-fill--${activeTier}`}
                      style={{
                        width: `${Math.min(100, Math.round((activeTierCounts.unlocked / Math.max(1, activeTierCounts.total)) * 100))}%`,
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PROFILE FRAME DECORATION STUDIO */}
        {activeTab === 'frames' && (
          <div className="sb-frames-panel" data-testid="profile-frames-panel">
            <div className="sb-frame-preview-hero">
              <DecoratedLearnerAvatar
                studentId={student.id}
                displayName={student.displayName}
                avatarPreset={student.avatarEmoji}
                avatarColor={student.avatarColor}
                size={96}
                frameId={profileFrame}
                favoriteBuddyCode={favoriteBuddyCode}
                top25Rank={top25Rank}
              />
              <div className="sb-frame-preview-copy">
                <div className="sb-frame-preview-kicker">PROFILE SHOWCASE</div>
                <div className="sb-frame-preview-name">{student.displayName}</div>
                <div className="sb-frame-preview-meta">
                  Frame:{' '}
                  <strong>
                    {PROFILE_FRAMES.find((f) => f.id === profileFrame)?.label ?? 'Classic'}
                  </strong>
                  {favoriteBuddyCode
                    ? ' · Decked-out Buddy active'
                    : ' · Pick a Sticker Buddy in Stickers tab'}
                </div>
                {top25Rank && (
                  <div className="sb-frame-top25-callout">
                    <Award size={14} strokeWidth={2.4} aria-hidden="true" />
                    <span>Top 25 Champion Medal #{top25Rank} displayed on your profile!</span>
                  </div>
                )}
              </div>
            </div>

            <div className="sb-frame-grid">
              {PROFILE_FRAMES.map((frame) => {
                const unlocked = isProfileFrameUnlocked(frame.id, summary.totalStars, top25Rank);
                const equipped = profileFrame === frame.id;
                const lockHint = frame.requiresTop25
                  ? 'Finish Radiant & rank in Top 25'
                  : `Unlock at ${frame.requiredStars} ⭐`;

                return (
                  <button
                    key={frame.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleEquipFrame(frame.id, frame.label)}
                    className={`sb-frame-card ${equipped ? 'sb-frame-card--equipped' : ''} ${!unlocked ? 'sb-frame-card--locked' : ''}`}
                    aria-pressed={equipped}
                  >
                    <DecoratedLearnerAvatar
                      studentId={student.id}
                      displayName={student.displayName}
                      avatarPreset={student.avatarEmoji}
                      avatarColor={student.avatarColor}
                      size={48}
                      frameId={frame.id}
                      top25Rank={frame.id === 'top25' ? (top25Rank ?? 1) : null}
                    />
                    <div className="sb-frame-card-title">{frame.label}</div>
                    <div className="sb-frame-card-desc">{frame.description}</div>
                    <div
                      className={`sb-frame-card-pill ${
                        equipped
                          ? 'sb-frame-card-pill--equipped'
                          : unlocked
                            ? 'sb-frame-card-pill--ready'
                            : ''
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                          <span>Equipped</span>
                        </>
                      ) : unlocked ? (
                        <span>Equip Frame</span>
                      ) : (
                        <>
                          <Lock size={11} strokeWidth={2.2} aria-hidden="true" />
                          <span>{lockHint}</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: TOP 25 RADIANT LEADERBOARD (ONLY SHOWN AFTER COMPLETING RADIANT) */}
        {radiantComplete && activeTab === 'leaderboard' && (
          <div className="sb-leaderboard-panel" data-testid="radiant-top25-leaderboard">
            <div className="sb-leaderboard-hero">
              <div className="sb-leaderboard-hero-left">
                <span className="sb-leaderboard-medal-icon" aria-hidden="true">
                  <Trophy size={24} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="sb-leaderboard-title">Radiant Top 25 Hall of Stars</div>
                  <div className="sb-leaderboard-sub">
                    For learners who finished Iridescent: Radiant ({RADIANT_COMPLETION_STARS}+ ⭐)
                    and keep collecting points.
                  </div>
                </div>
              </div>
              <div className="sb-leaderboard-my-points">
                <span className="sb-leaderboard-my-pts-val">{currentPoints} pts</span>
                <span className="sb-leaderboard-my-pts-rank">
                  {top25Rank ? `Medal #${top25Rank}` : 'Radiant Finisher'}
                </span>
              </div>
            </div>

            {loadingLeaderboard && !leaderboard ? (
              <div className="sb-leaderboard-empty">Loading Top 25 rankings...</div>
            ) : leaderboard && leaderboard.entries.length > 0 ? (
              <ol className="sb-leaderboard-list">
                {leaderboard.entries.map((entry) => {
                  const isPodium = entry.rank <= 3;
                  return (
                    <li
                      key={entry.studentId}
                      className={`sb-leaderboard-row ${entry.isCurrentLearner ? 'sb-leaderboard-row--me' : ''} ${isPodium ? `sb-leaderboard-row--rank-${entry.rank}` : ''}`}
                    >
                      <span
                        className={`sb-rank-medal ${isPodium ? `sb-rank-medal--${entry.rank}` : ''}`}
                        aria-label={`Rank ${entry.rank}`}
                      >
                        {isPodium ? (
                          <Crown size={14} strokeWidth={2.4} aria-hidden="true" />
                        ) : (
                          <Award size={13} strokeWidth={2.3} aria-hidden="true" />
                        )}
                        <span>#{entry.rank}</span>
                      </span>

                      <LearnerAvatar
                        studentId={entry.studentId}
                        displayName={entry.displayName}
                        avatarPreset={entry.avatarEmoji}
                        avatarColor={entry.avatarColor}
                        size={36}
                      />

                      <div className="sb-leaderboard-name-col">
                        <div className="sb-leaderboard-name">
                          <span>{entry.displayName}</span>
                          {entry.isCurrentLearner && <span className="sb-you-pill">You</span>}
                        </div>
                        <div className="sb-leaderboard-stars">{entry.totalStars} ⭐ · Radiant</div>
                      </div>

                      <div className="sb-leaderboard-points-pill">
                        <span>{entry.totalPoints}</span>
                        <span className="sb-leaderboard-points-unit">pts</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="sb-leaderboard-empty">
                You reached Radiant! Keep completing activities to collect points and climb the Top
                25.
              </div>
            )}
          </div>
        )}

        {/* TAB 4: EDUCATOR ENCOURAGEMENT NOTE */}
        {canEditPraise && activeTab === 'praise' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="sb-note-banner" style={{ marginBottom: 0 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, opacity: 0.9 }}>
                CURRENT MESSAGE SHOWN TO {student.displayName.toUpperCase()}
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '4px' }}>
                {praiseNote ? praiseNote.message : DEFAULT_EDUCATOR_PRAISE}
              </div>
            </div>

            <div>
              <div
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  marginBottom: '0.45rem',
                }}
              >
                Quick Praise Presets
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.45rem' }}>
                {PRESET_EDUCATOR_PRAISES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPraise(preset)}
                    className={`sb-preset-btn ${
                      praiseNote?.message === preset ? 'sb-preset-btn--active' : ''
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleCustomPraiseSubmit}
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
            >
              <input
                type="text"
                value={customPraise}
                onChange={(e) => setCustomPraise(e.target.value)}
                placeholder={`Write a personal note for ${student.displayName}...`}
                maxLength={120}
                className="sb-input"
              />
              <button type="submit" className="rf-small-btn rf-small-btn--accent">
                Send Note
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: MOOD, INSIGHTS & SENSORY INTERVENTION */}
        {canEditPraise && activeTab === 'insights' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="sb-insights-grid">
              <div className="sb-stat-card">
                <div style={{ marginBottom: '4px' }}>
                  <Smile size={24} strokeWidth={2} aria-hidden="true" />
                </div>
                <div className="sb-stat-val">{moodInsights.happyCount}</div>
                <div className="sb-stat-lbl">Happy</div>
              </div>
              <div className="sb-stat-card">
                <div style={{ marginBottom: '4px' }}>
                  <Wind size={24} strokeWidth={2} aria-hidden="true" />
                </div>
                <div className="sb-stat-val">{moodInsights.calmCount}</div>
                <div className="sb-stat-lbl">Calm</div>
              </div>
              <div
                className={`sb-stat-card ${
                  moodInsights.recentFatigueAlert ? 'sb-stat-card--warn' : ''
                }`}
              >
                <div style={{ marginBottom: '4px' }}>
                  <BatteryLow size={24} strokeWidth={2} aria-hidden="true" />
                </div>
                <div className="sb-stat-val">{moodInsights.tiredCount}</div>
                <div className="sb-stat-lbl">Tired</div>
              </div>
            </div>

            <div className="sb-metrics-bar">
              <div>
                <div className="sb-stat-val">{metrics.completedSessions}</div>
                <div className="sb-stat-lbl">Completed</div>
              </div>
              <div>
                <div className="sb-stat-val">{metrics.firstTryFocusRate}%</div>
                <div className="sb-stat-lbl">First-Try Focus</div>
              </div>
              <div>
                <div className="sb-stat-val">{metrics.persistenceRate}%</div>
                <div className="sb-stat-lbl">Persistence</div>
              </div>
            </div>

            {metrics.suggestCalmMode && (
              <div className="ms-icon-inline sb-alert-box">
                <AlertTriangle size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>
                  Sensory Guard Alert: High retry friction or early exits detected recently.
                  {isCalmMode
                    ? ' Calm Mode is active.'
                    : ` Consider enabling Calm Mode for ${student.displayName}.`}
                </span>
              </div>
            )}
            {moodInsights.pacingTip && (
              <div className="ms-icon-inline sb-alert-box">
                <Lightbulb size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Well-being Tip: {moodInsights.pacingTip}</span>
              </div>
            )}
            {calmModeError && (
              <div role="alert" className="sb-alert-box">
                {calmModeError}
              </div>
            )}

            <div className="rf-actions">
              {hasWellbeingAlert && !isCalmMode && (
                <button
                  type="button"
                  disabled={enablingCalmMode}
                  onClick={() => void handleEnableCalmMode()}
                  className="rf-btn rf-btn--primary"
                >
                  <Moon size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{enablingCalmMode ? 'Updating...' : 'Turn On Calm Mode'}</span>
                </button>
              )}
              {isCalmMode && (
                <span className="rf-pill-badge">
                  <Moon size={15} strokeWidth={2} aria-hidden="true" />
                  <span>Calm Mode Active</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyParentUpdate()}
                className="rf-btn rf-btn--secondary"
              >
                {copiedParentNote ? (
                  <>
                    <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                    <span>Copied Parent Update!</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy size={16} strokeWidth={2} aria-hidden="true" />
                    <span>Copy Parent Update</span>
                  </>
                )}
              </button>
            </div>

            {parentNoteFallbackText && (
              <div className="rf-journey-card" style={{ marginBottom: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.45rem' }}>
                  Clipboard access is unavailable in this browser. Select and copy the update below:
                </div>
                <textarea
                  readOnly
                  rows={5}
                  value={parentNoteFallbackText}
                  onFocus={(e) => e.currentTarget.select()}
                  className="sb-input"
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
