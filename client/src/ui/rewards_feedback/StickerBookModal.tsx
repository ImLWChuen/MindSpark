import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type { Student } from '@shared/models/student.model.js';
import { getUnlockedStickers, STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  feedbackService,
  PRESET_EDUCATOR_PRAISES,
  PRESET_TOKEN_GOALS,
  type EducatorPraiseNote,
  type TokenBoardState,
} from '@service/feedback_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { sensorySound } from './soundSynthesizer.js';

export interface StickerBookModalProps {
  student: Student;
  initialSummary?: RewardSummary;
  canEditPraise?: boolean;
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
  onStudentUpdated,
  onClose,
}: StickerBookModalProps) {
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
    const saved = feedbackService.setFavoriteBuddy(student.id, stickerCode);
    setFavoriteBuddyCode(saved);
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
  const allBaseUnlocked = STICKER_CATALOG.every(
    (s) => summary.badges.includes(s.code) || unlockedByStars.has(s.code),
  );
  const goldenStars = Math.max(0, summary.totalStars - 18);
  const goldenUnlockedCount = Math.min(STICKER_CATALOG.length, Math.floor(goldenStars / 3));

  const goalCompleted = tokenBoard.tokensEarned >= tokenBoard.targetTokens;
  const activeSticker = STICKER_CATALOG.find((s) => s.code === selectedStickerCode) ?? null;
  const activeStickerUnlocked = activeSticker
    ? summary.badges.includes(activeSticker.code) || unlockedByStars.has(activeSticker.code)
    : false;
  const hasWellbeingAlert = metrics.suggestCalmMode || moodInsights.recentFatigueAlert;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${student.displayName}'s Sticker Book`}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1100,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.18)',
          border: '1px solid #E2E8F0',
          padding: '1.5rem',
        }}
      >
        {/* Clean Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: '#0F172A' }}>
              📘 {student.displayName}&apos;s Rewards &amp; Progress
            </h2>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                flexWrap: 'wrap',
                marginTop: '0.35rem',
                fontSize: '0.86rem',
                color: '#475569',
              }}
            >
              <span
                style={{
                  backgroundColor: '#FEF3C7',
                  color: '#92400E',
                  padding: '0.15rem 0.6rem',
                  borderRadius: '999px',
                  fontWeight: 700,
                }}
              >
                {summary.totalStars} ⭐ Stars
              </span>
              <span
                style={{
                  backgroundColor: '#FFEDD5',
                  color: '#9A3412',
                  padding: '0.15rem 0.6rem',
                  borderRadius: '999px',
                  fontWeight: 700,
                }}
              >
                🔥 {practiceStreak.totalDays} Brave{' '}
                {practiceStreak.totalDays === 1 ? 'Day' : 'Days'}
              </span>
              {allBaseUnlocked && (
                <span
                  style={{
                    backgroundColor: '#FEF9C3',
                    color: '#854D0E',
                    padding: '0.15rem 0.6rem',
                    borderRadius: '999px',
                    fontWeight: 700,
                  }}
                >
                  👑 Golden Tier ({goldenUnlockedCount}/{STICKER_CATALOG.length})
                </span>
              )}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            style={{
              minHeight: '42px',
              padding: '0 1rem',
              borderRadius: '12px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              color: '#334155',
              fontWeight: 700,
              fontSize: '0.9rem',
              cursor: 'pointer',
            }}
          >
            Close ✕
          </button>
        </div>

        {/* Segmented Tab Bar (Only shown when Educator opens modal) */}
        {canEditPraise && (
          <div
            role="tablist"
            aria-label="Rewards and Insights Sections"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '0.4rem',
              backgroundColor: '#F1F5F9',
              padding: '0.3rem',
              borderRadius: '14px',
              marginBottom: '1.1rem',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stickers'}
              onClick={() => setActiveTab('stickers')}
              style={{
                minHeight: '38px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: activeTab === 'stickers' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'stickers' ? '#0F172A' : '#64748B',
                fontWeight: 700,
                fontSize: '0.85rem',
                boxShadow: activeTab === 'stickers' ? '0 1px 3px rgba(15,23,42,0.1)' : 'none',
                cursor: 'pointer',
              }}
            >
              🎨 Stickers &amp; Goal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'praise'}
              onClick={() => setActiveTab('praise')}
              style={{
                minHeight: '38px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: activeTab === 'praise' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'praise' ? '#0F172A' : '#64748B',
                fontWeight: 700,
                fontSize: '0.85rem',
                boxShadow: activeTab === 'praise' ? '0 1px 3px rgba(15,23,42,0.1)' : 'none',
                cursor: 'pointer',
              }}
            >
              💌 Encouragement
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'insights'}
              onClick={() => setActiveTab('insights')}
              style={{
                minHeight: '38px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: activeTab === 'insights' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'insights' ? '#0F172A' : '#64748B',
                fontWeight: 700,
                fontSize: '0.85rem',
                boxShadow: activeTab === 'insights' ? '0 1px 3px rgba(15,23,42,0.1)' : 'none',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              📊 Mood &amp; Insights
              {hasWellbeingAlert && (
                <span
                  aria-label="Attention needed"
                  style={{
                    display: 'inline-block',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: '#EF4444',
                    marginLeft: '6px',
                  }}
                />
              )}
            </button>
          </div>
        )}

        {/* TAB 1: STICKERS & TOKEN BOARD */}
        {(!canEditPraise || activeTab === 'stickers') && (
          <div>
            {/* Compact Token Board Bar */}
            <div
              style={{
                backgroundColor: goalCompleted ? '#ECFDF5' : '#F8FAFC',
                border: goalCompleted ? '1.5px solid #10B981' : '1px solid #E2E8F0',
                borderRadius: '16px',
                padding: '0.85rem 1rem',
                marginBottom: '1rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: goalCompleted ? '#065F46' : '#64748B',
                    }}
                  >
                    FIRST-THEN GOAL ({tokenBoard.tokensEarned}/{tokenBoard.targetTokens} TOKENS)
                    {tokenBoard.goalsCompletedCount > 0 &&
                      ` • 🏆 ${tokenBoard.goalsCompletedCount} Claimed`}
                  </div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: '0.96rem',
                      color: '#0F172A',
                      marginTop: '2px',
                    }}
                  >
                    {goalCompleted
                      ? `🎉 Ready to Claim: ${tokenBoard.goalLabel}`
                      : `Then: ${tokenBoard.goalLabel}`}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  {Array.from({ length: tokenBoard.targetTokens }).map((_, idx) => {
                    const filled = idx < tokenBoard.tokensEarned;
                    return (
                      <span
                        key={idx}
                        aria-hidden="true"
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '0.82rem',
                          backgroundColor: filled
                            ? goalCompleted
                              ? '#10B981'
                              : '#2563EB'
                            : '#FFFFFF',
                          color: filled ? '#FFFFFF' : '#94A3B8',
                          border: filled ? 'none' : '1.5px solid #CBD5E1',
                        }}
                      >
                        {filled ? '★' : idx + 1}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Action buttons for Token Board */}
              <div
                style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}
              >
                {goalCompleted && (
                  <button
                    type="button"
                    onClick={handleClaimReward}
                    style={{
                      minHeight: '34px',
                      padding: '0 0.85rem',
                      borderRadius: '10px',
                      border: 'none',
                      backgroundColor: '#059669',
                      color: '#FFFFFF',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🎁 Claim Reward
                  </button>
                )}
                {canEditPraise && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingGoal((prev) => !prev)}
                      style={{
                        minHeight: '32px',
                        padding: '0 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        backgroundColor: '#FFFFFF',
                        color: '#334155',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {editingGoal ? 'Hide Goal Options' : '✏️ Change Goal'}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetTokens}
                      style={{
                        minHeight: '32px',
                        padding: '0 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        backgroundColor: '#FFFFFF',
                        color: '#64748B',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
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
                    borderTop: '1px dashed #CBD5E1',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.4rem',
                      marginBottom: '0.5rem',
                    }}
                  >
                    {PRESET_TOKEN_GOALS.map((goal) => (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => handleSelectTokenGoal(goal)}
                        style={{
                          minHeight: '32px',
                          padding: '0.2rem 0.65rem',
                          borderRadius: '999px',
                          border:
                            tokenBoard.goalLabel === goal
                              ? '1.5px solid #2563EB'
                              : '1px solid #CBD5E1',
                          backgroundColor: tokenBoard.goalLabel === goal ? '#EFF6FF' : '#FFFFFF',
                          color: tokenBoard.goalLabel === goal ? '#1D4ED8' : '#334155',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {goal}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={handleCustomGoalSubmit}
                    style={{ display: 'flex', gap: '0.4rem' }}
                  >
                    <input
                      type="text"
                      value={customGoal}
                      onChange={(e) => setCustomGoal(e.target.value)}
                      placeholder="Custom reward (e.g., 🚂 3 mins Train Video)"
                      maxLength={60}
                      style={{
                        flex: 1,
                        minHeight: '34px',
                        padding: '0.2rem 0.65rem',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        fontSize: '0.8rem',
                      }}
                    />
                    <button
                      type="submit"
                      style={{
                        minHeight: '34px',
                        padding: '0 0.85rem',
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: '#2563EB',
                        color: '#FFFFFF',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Learner's Educator Note Banner (shown cleanly for students) */}
            {!canEditPraise && (
              <div
                style={{
                  backgroundColor: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: '14px',
                  padding: '0.7rem 0.95rem',
                  marginBottom: '0.9rem',
                  fontSize: '0.92rem',
                  fontWeight: 700,
                  color: '#78350F',
                }}
              >
                💌{' '}
                {praiseNote
                  ? praiseNote.message
                  : '🌟 Keep going at your own pace — you are doing great!'}
              </div>
            )}

            {/* Selected Sticker Spotlight */}
            {activeSticker && (
              <div
                style={{
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '14px',
                  padding: '0.65rem 0.9rem',
                  marginBottom: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span style={{ fontSize: '1.85rem' }}>{activeSticker.emoji}</span>
                  <div>
                    <div style={{ fontWeight: 800, color: '#1E3A8A', fontSize: '0.92rem' }}>
                      {activeSticker.name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#334155' }}>
                      {activeStickerUnlocked
                        ? activeSticker.description
                        : `Collect more stars to unlock ${activeSticker.name}!`}
                    </div>
                  </div>
                </div>

                {activeStickerUnlocked && (
                  <button
                    type="button"
                    onClick={() =>
                      handleChooseFavoriteBuddy(activeSticker.code, activeSticker.name)
                    }
                    style={{
                      minHeight: '34px',
                      padding: '0 0.8rem',
                      borderRadius: '999px',
                      border: '1px solid #2563EB',
                      backgroundColor:
                        favoriteBuddyCode === activeSticker.code ? '#2563EB' : '#FFFFFF',
                      color: favoriteBuddyCode === activeSticker.code ? '#FFFFFF' : '#1D4ED8',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {favoriteBuddyCode === activeSticker.code
                      ? '★ My Learning Buddy'
                      : '⭐ Set as My Buddy'}
                  </button>
                )}
              </div>
            )}

            {/* Clean 3x2 Sticker Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.75rem',
              }}
            >
              {STICKER_CATALOG.map((sticker, index) => {
                const required = getRequiredStars(sticker as unknown as Record<string, unknown>);
                const unlocked =
                  summary.badges.includes(sticker.code) || unlockedByStars.has(sticker.code);
                const isGolden = allBaseUnlocked && index < goldenUnlockedCount;
                const starsLeft = Math.max(0, required - summary.totalStars);
                const isSelected = selectedStickerCode === sticker.code;
                const isBuddy = favoriteBuddyCode === sticker.code;

                return (
                  <button
                    key={sticker.code}
                    type="button"
                    onClick={() => handleStickerCardClick(sticker, unlocked, isGolden, starsLeft)}
                    style={{
                      position: 'relative',
                      borderRadius: '16px',
                      border: isSelected
                        ? '2px solid #2563EB'
                        : isGolden
                          ? '2px solid #F59E0B'
                          : unlocked
                            ? '1.5px solid #10B981'
                            : '1.5px dashed #CBD5E1',
                      backgroundColor: isGolden ? '#FFFBEB' : unlocked ? '#F0FDF4' : '#F8FAFC',
                      padding: '0.85rem 0.65rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    {isBuddy && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '6px',
                          right: '8px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          color: '#1D4ED8',
                        }}
                      >
                        ★ Buddy
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: '2.2rem',
                        filter: unlocked ? 'none' : 'grayscale(100%) opacity(0.35)',
                        marginBottom: '0.25rem',
                      }}
                      aria-hidden="true"
                    >
                      {sticker.emoji}
                    </div>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.92rem' }}>
                      {isGolden ? `👑 ${sticker.name}` : sticker.name}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748B', marginTop: '0.15rem' }}>
                      {sticker.description}
                    </div>
                    <div
                      style={{
                        marginTop: '0.45rem',
                        display: 'inline-block',
                        padding: '0.18rem 0.6rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        backgroundColor: isGolden ? '#FDE68A' : unlocked ? '#DCFCE7' : '#E2E8F0',
                        color: isGolden ? '#92400E' : unlocked ? '#166534' : '#475569',
                      }}
                    >
                      {isGolden
                        ? '👑 Golden Sparkle'
                        : unlocked
                          ? '✓ Unlocked'
                          : `${starsLeft} more ⭐`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: EDUCATOR ENCOURAGEMENT NOTE */}
        {canEditPraise && activeTab === 'praise' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div
              style={{
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '16px',
                padding: '0.9rem 1rem',
              }}
            >
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#92400E' }}>
                CURRENT MESSAGE SHOWN TO {student.displayName.toUpperCase()}
              </div>
              <div
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 700,
                  color: '#78350F',
                  marginTop: '4px',
                }}
              >
                {praiseNote
                  ? praiseNote.message
                  : '🌟 Keep going at your own pace — you are doing great!'}
              </div>
            </div>

            <div>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#334155',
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
                    style={{
                      minHeight: '40px',
                      padding: '0.4rem 0.85rem',
                      borderRadius: '12px',
                      border:
                        praiseNote?.message === preset
                          ? '1.5px solid #D97706'
                          : '1px solid #E2E8F0',
                      backgroundColor: praiseNote?.message === preset ? '#FEF3C7' : '#FFFFFF',
                      color: '#0F172A',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCustomPraiseSubmit} style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                value={customPraise}
                onChange={(e) => setCustomPraise(e.target.value)}
                placeholder={`Write a personal note for ${student.displayName}...`}
                maxLength={120}
                style={{
                  flex: 1,
                  minHeight: '40px',
                  padding: '0 0.8rem',
                  borderRadius: '12px',
                  border: '1px solid #CBD5E1',
                  fontSize: '0.85rem',
                }}
              />
              <button
                type="submit"
                style={{
                  minHeight: '40px',
                  padding: '0 1rem',
                  borderRadius: '12px',
                  border: 'none',
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Send Note
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: MOOD, INSIGHTS & SENSORY INTERVENTION */}
        {canEditPraise && activeTab === 'insights' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {/* 3-Card Mood Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.65rem' }}>
              <div
                style={{
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '14px',
                  padding: '0.75rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.5rem' }}>😊</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#166534' }}>
                  {moodInsights.happyCount}
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#15803D' }}>Happy</div>
              </div>
              <div
                style={{
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '14px',
                  padding: '0.75rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.5rem' }}>😌</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#1E40AF' }}>
                  {moodInsights.calmCount}
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#1D4ED8' }}>Calm</div>
              </div>
              <div
                style={{
                  backgroundColor: moodInsights.recentFatigueAlert ? '#FEF2F2' : '#FFFBEB',
                  border: moodInsights.recentFatigueAlert
                    ? '1.5px solid #FCA5A5'
                    : '1px solid #FDE68A',
                  borderRadius: '14px',
                  padding: '0.75rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.5rem' }}>😮‍💨</div>
                <div
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 800,
                    color: moodInsights.recentFatigueAlert ? '#B91C1C' : '#92400E',
                  }}
                >
                  {moodInsights.tiredCount}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: moodInsights.recentFatigueAlert ? '#B91C1C' : '#B45309',
                  }}
                >
                  Tired
                </div>
              </div>
            </div>

            {/* Focus & Persistence Summary */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '14px',
                padding: '0.85rem 1rem',
                display: 'flex',
                justifyContent: 'space-around',
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                  {metrics.completedSessions}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748B', fontWeight: 600 }}>
                  Completed
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                  {metrics.firstTryFocusRate}%
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748B', fontWeight: 600 }}>
                  First-Try Focus
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                  {metrics.persistenceRate}%
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748B', fontWeight: 600 }}>
                  Persistence
                </div>
              </div>
            </div>

            {/* Alerts & Well-being Tips */}
            {metrics.suggestCalmMode && (
              <div
                style={{
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: '12px',
                  padding: '0.75rem 0.95rem',
                  color: '#991B1B',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                ⚠️ Sensory Guard Alert: High retry friction or early exits detected recently.
                {isCalmMode
                  ? ' Calm Mode is active.'
                  : ` Consider enabling Calm Mode for ${student.displayName}.`}
              </div>
            )}
            {moodInsights.pacingTip && (
              <div
                style={{
                  backgroundColor: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: '12px',
                  padding: '0.75rem 0.95rem',
                  color: '#92400E',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                💡 Well-being Tip: {moodInsights.pacingTip}
              </div>
            )}
            {calmModeError && (
              <div
                role="alert"
                style={{
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: '12px',
                  padding: '0.65rem 0.9rem',
                  color: '#991B1B',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                }}
              >
                {calmModeError}
              </div>
            )}

            {/* Action Footer: Calm Mode + Copy Parent Update */}
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
              {hasWellbeingAlert && !isCalmMode && (
                <button
                  type="button"
                  disabled={enablingCalmMode}
                  onClick={() => void handleEnableCalmMode()}
                  style={{
                    flex: 1,
                    minHeight: '42px',
                    padding: '0 1rem',
                    borderRadius: '12px',
                    border: 'none',
                    backgroundColor: '#0F172A',
                    color: '#FFFFFF',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {enablingCalmMode ? 'Updating...' : '🌙 Turn On Calm Mode'}
                </button>
              )}
              {isCalmMode && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '0 0.85rem',
                    minHeight: '42px',
                    borderRadius: '12px',
                    backgroundColor: '#F1F5F9',
                    color: '#334155',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                  }}
                >
                  🌙 Calm Mode Active
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyParentUpdate()}
                style={{
                  flex: 1,
                  minHeight: '42px',
                  padding: '0 1rem',
                  borderRadius: '12px',
                  border: '1px solid #CBD5E1',
                  backgroundColor: copiedParentNote ? '#DCFCE7' : '#FFFFFF',
                  color: copiedParentNote ? '#166534' : '#0F172A',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {copiedParentNote ? '✓ Copied Parent Update!' : '📋 Copy Parent Update'}
              </button>
            </div>

            {parentNoteFallbackText && (
              <div
                style={{
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '12px',
                  padding: '0.75rem',
                  display: 'grid',
                  gap: '0.4rem',
                }}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400E' }}>
                  Clipboard access is unavailable in this browser — select and copy the update
                  below:
                </div>
                <textarea
                  readOnly
                  rows={5}
                  value={parentNoteFallbackText}
                  onFocus={(e) => e.currentTarget.select()}
                  style={{
                    width: '100%',
                    padding: '0.5rem',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.78rem',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
