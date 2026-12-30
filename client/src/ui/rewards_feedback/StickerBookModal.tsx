import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BatteryLow,
  BookOpen,
  Check,
  ClipboardCopy,
  Crown,
  Flame,
  Gift,
  Heart,
  Lightbulb,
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
  getUnlockedStickers,
  STICKER_CATALOG,
  STICKER_SERIES,
  type StickerSeriesId,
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
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { resolveLearnerTheme } from '@ui/learning_player/learnerTheme.js';
import { StickerArtwork } from '@ui/learning_player/artwork/index.js';
import { sensorySound } from './soundSynthesizer.js';
import { TokenBoardTrack } from './TokenBoardTrack.js';
import './RewardsFeedback.css';

export interface StickerBookModalProps {
  student: Student;
  initialSummary?: RewardSummary;
  canEditPraise?: boolean;
  onFavoriteBuddyChange?: (stickerCode: string) => void;
  onStudentUpdated?: (updated: Student) => void;
  onClose: () => void;
}

type ModalTab = 'stickers' | 'praise' | 'insights';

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
  onStudentUpdated,
  onClose,
}: StickerBookModalProps) {
  const [activeSeries, setActiveSeries] = useState<StickerSeriesId>('starter');
  const resolvedTheme = resolveLearnerTheme(student);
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

  const { celebrationSoundEnabled, rewardsEnabled } = student.preferences;
  const isCalmMode = calmModeEnabledLocal;
  const canPlayAudio = rewardsEnabled && celebrationSoundEnabled && !isCalmMode;
  const metrics = feedbackService.getResilienceMetrics(student.id);
  const practiceStreak = feedbackService.getPracticeStreak(student.id);
  const moodInsights = feedbackService.getMoodInsights(student.id);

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
    if (!unlockedByStars.has(stickerCode) && !summary.badges.includes(stickerCode)) return;
    const saved = feedbackService.setFavoriteBuddy(student.id, stickerCode);
    setFavoriteBuddyCode(saved);
    onFavoriteBuddyChange?.(saved);
    sensorySound.playGentleTap(canPlayAudio);
    if (canPlayAudio) {
      speakPrompt(`${stickerName} is now your learning buddy!`, true);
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
    isGolden: boolean,
    starsLeft: number,
  ) {
    setSelectedStickerCode(sticker.code);
    if (unlocked) {
      sensorySound.playGentleTap(canPlayAudio);
      if (canPlayAudio) {
        const prefix = isGolden ? 'Golden Sparkle ' : '';
        speakPrompt(
          `${prefix}${sticker.name}! ${sticker.description}. You earned this sticker!`,
          true,
        );
      }
    } else if (canPlayAudio) {
      speakPrompt(`${sticker.name}. Collect ${starsLeft} more stars to unlock!`, true);
    }
  }

  const unlockedByStars = new Set(getUnlockedStickers(summary.totalStars).map((s) => s.code));
  const starterStickers = STICKER_CATALOG.filter((s) => s.series === 'starter');
  const goldenStickers = STICKER_CATALOG.filter((s) => s.series === 'golden');
  const unlockedCount = starterStickers.filter(
    (s) => summary.badges.includes(s.code) || unlockedByStars.has(s.code),
  ).length;
  const allBaseUnlocked = unlockedCount === starterStickers.length;
  const goldenUnlockedCount = goldenStickers.filter(
    (s) =>
      summary.badges.includes(s.code) ||
      summary.totalStars >= getRequiredStars(s as unknown as Record<string, unknown>),
  ).length;

  const goalCompleted = tokenBoard.tokensEarned >= tokenBoard.targetTokens;
  const activeSticker = STICKER_CATALOG.find((s) => s.code === selectedStickerCode) ?? null;
  const activeStickerUnlocked = activeSticker
    ? summary.badges.includes(activeSticker.code) ||
      summary.totalStars >= activeSticker.requiredStars
    : false;
  const canBeBuddy = Boolean(
    activeSticker &&
    activeStickerUnlocked &&
    ['DINO_BUDDY', 'HAPPY_LION'].includes(activeSticker.code),
  );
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
              {allBaseUnlocked && (
                <span className="sb-meta-pill sb-meta-pill--gold">
                  <Crown size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>
                    Golden Tier ({goldenUnlockedCount}/{goldenStickers.length})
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

        {/* Segmented Tab Bar (Only shown when Educator opens modal) */}
        {canEditPraise && (
          <div role="tablist" aria-label="Rewards and Insights Sections" className="sb-tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stickers'}
              onClick={() => setActiveTab('stickers')}
              className={`sb-tab-btn ${activeTab === 'stickers' ? 'sb-tab-btn--active' : ''}`}
            >
              <Palette size={15} strokeWidth={2} aria-hidden="true" />
              <span>Stickers &amp; Goal</span>
            </button>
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
              {hasWellbeingAlert && <span aria-label="Attention needed" className="sb-alert-dot" />}
            </button>
          </div>
        )}

        {/* TAB 1: STICKERS & TOKEN BOARD */}
        {(!canEditPraise || activeTab === 'stickers') && (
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
                    size={48}
                    locked={!activeStickerUnlocked}
                  />
                  <div>
                    <div className="sb-spotlight-name">{activeSticker.name}</div>
                    <div className="sb-spotlight-desc">
                      {activeStickerUnlocked
                        ? activeSticker.description
                        : `Collect more stars to unlock ${activeSticker.name}!`}
                    </div>
                  </div>
                </div>

                {canBeBuddy && (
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

            {/* Series Tabs (defaults to Starter Friends so existing tests stay green) */}
            <div
              role="tablist"
              aria-label="Sticker series"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}
            >
              {STICKER_SERIES.map((series) => {
                const selected = activeSeries === series.id;
                return (
                  <button
                    key={series.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveSeries(series.id)}
                    className={`rf-small-btn ${selected ? 'rf-small-btn--accent' : ''}`}
                    style={{ fontSize: '0.8rem', padding: '5px 10px' }}
                  >
                    {series.label}
                  </button>
                );
              })}
            </div>

            {/* 3x2 Sticker Grid */}
            <div className="sb-sticker-grid">
              {STICKER_CATALOG.filter((sticker) => sticker.series === activeSeries).map(
                (sticker) => {
                  const required = getRequiredStars(sticker as unknown as Record<string, unknown>);
                  const unlocked =
                    summary.badges.includes(sticker.code) || summary.totalStars >= required;
                  const isGolden = activeSeries === 'golden';
                  const starsLeft = Math.max(0, required - summary.totalStars);
                  const isSelected = selectedStickerCode === sticker.code;
                  const isBuddy = favoriteBuddyCode === sticker.code;

                  return (
                    <button
                      key={sticker.code}
                      type="button"
                      onClick={() => handleStickerCardClick(sticker, unlocked, isGolden, starsLeft)}
                      className={`sb-sticker-card ${
                        isGolden
                          ? 'sb-sticker-card--golden'
                          : unlocked
                            ? 'sb-sticker-card--unlocked'
                            : 'sb-sticker-card--locked'
                      } ${isSelected ? 'sb-sticker-card--selected' : ''}`}
                    >
                      {isBuddy && (
                        <span className="sb-buddy-tag">
                          <Star
                            size={11}
                            strokeWidth={2.2}
                            fill="currentColor"
                            aria-hidden="true"
                          />
                          <span>Buddy</span>
                        </span>
                      )}
                      <StickerArtwork code={sticker.code} size={56} locked={!unlocked} />
                      <div className="ms-icon-inline sb-sticker-name">
                        {isGolden && <Crown size={14} strokeWidth={2.2} aria-hidden="true" />}
                        <span>{sticker.name}</span>
                      </div>
                      <div className="sb-sticker-desc">{sticker.description}</div>
                      <div
                        className={`sb-sticker-status ${
                          isGolden
                            ? 'sb-sticker-status--golden'
                            : unlocked
                              ? 'sb-sticker-status--unlocked'
                              : ''
                        }`}
                      >
                        {isGolden ? (
                          <>
                            <Crown size={12} strokeWidth={2.2} aria-hidden="true" />
                            <span>Golden Sparkle</span>
                          </>
                        ) : unlocked ? (
                          <>
                            <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                            <span>Unlocked</span>
                          </>
                        ) : (
                          <>
                            <span>{starsLeft} more</span>
                            <Star
                              size={12}
                              strokeWidth={2}
                              fill="currentColor"
                              aria-hidden="true"
                            />
                          </>
                        )}
                      </div>
                    </button>
                  );
                },
              )}
            </div>

            {activeSeries === 'starter' && (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--lp-border, #dce4f5)',
                  background: 'var(--lp-surface-2, #f4f7ff)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {allBaseUnlocked ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                      ✨ Golden Tier Unlocked!
                    </span>
                    <button
                      type="button"
                      className="rf-small-btn rf-small-btn--accent"
                      onClick={() => setActiveSeries('golden')}
                    >
                      Open Golden Tier
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: 'var(--lp-muted, #4b5873)',
                      }}
                    >
                      <span>
                        {unlockedCount} / {starterStickers.length} Starter Friends collected
                      </span>
                      <span>Unlock Golden Tier at 18 ⭐</span>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: 'var(--lp-border, #dce4f5)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(
                            100,
                            starterStickers.length > 0
                              ? Math.round((unlockedCount / starterStickers.length) * 100)
                              : 0,
                          )}%`,
                          background: 'var(--lp-accent, #2563eb)',
                          borderRadius: 999,
                          transition: 'width 200ms ease',
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: EDUCATOR ENCOURAGEMENT NOTE */}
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
