import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Crown,
  Flame,
  Gift,
  Hand,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
} from 'lucide-react';
import type { Student } from '@shared/models/student.model.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  feedbackService,
  PRESET_TOKEN_GOALS,
  type InstantCelebrationData,
  type LearnerMood,
  type TokenBoardState,
} from '@service/feedback_service/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';
import { resolveLearnerTheme } from '@ui/learning_player/learnerTheme.js';
import {
  CelebrationHeroArtwork,
  EmotionArtwork,
  StickerArtwork,
} from '@ui/learning_player/artwork/index.js';
import { sensorySound } from './soundSynthesizer.js';
import './RewardsFeedback.css';

export interface RewardCelebrationModalProps {
  student: Student;
  celebration: InstantCelebrationData;
  onOpenStickerBook: () => void;
  onClose: () => void;
}

function getRequiredStars(sticker: Record<string, unknown>): number {
  if (typeof sticker.requiredStars === 'number') return sticker.requiredStars;
  if (typeof sticker.starsRequired === 'number') return sticker.starsRequired;
  if (typeof sticker.threshold === 'number') return sticker.threshold;
  return 3;
}

const MOOD_OPTIONS: Array<{
  mood: LearnerMood;
  label: string;
  response: string;
}> = [
  {
    mood: 'HAPPY',
    label: 'Happy',
    response: 'Great to hear! Learning feels good when you go at your own pace.',
  },
  {
    mood: 'CALM',
    label: 'Calm',
    response: 'Calm and steady! Your peaceful focus is wonderful.',
  },
  {
    mood: 'TIRED',
    label: 'Tired',
    response: 'It is okay to feel tired. Take one slow breath with the circle below.',
  },
  {
    mood: 'FRUSTRATED',
    label: 'Frustrated',
    response: 'Thank you for sharing honestly. You worked hard and can take a gentle breather.',
  },
  {
    mood: 'NEED_A_BREAK',
    label: 'Need a break',
    response: 'Good idea! Take a restful break in Calm Corner whenever you are ready.',
  },
];

export function RewardCelebrationModal({
  student,
  celebration,
  onOpenStickerBook,
  onClose,
}: RewardCelebrationModalProps) {
  const { rewardsEnabled, animationEnabled, celebrationSoundEnabled } = student.preferences;
  const resolvedTheme = resolveLearnerTheme(student);
  const isCalmMode = !animationEnabled;
  const isReducedMotion = resolvedTheme.isReducedMotion;
  // OS reduced motion disables animations only; learner celebration sound follows learner preferences.
  const shouldSpeak = rewardsEnabled && celebrationSoundEnabled && !isCalmMode;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const firstMoodBtnRef = useRef<HTMLButtonElement | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [starBounce, setStarBounce] = useState(false);
  const [selectedMood, setSelectedMood] = useState<LearnerMood | null>(null);
  const [showMoodNudge, setShowMoodNudge] = useState(false);
  const [breathPhase, setBreathPhase] = useState<'INHALE' | 'EXHALE'>('INHALE');
  const [tokenBoard, setTokenBoard] = useState<TokenBoardState>(celebration.tokenBoard);
  const [justClaimedReward, setJustClaimedReward] = useState(false);

  const spokenFullText = (() => {
    const starText =
      celebration.starsEarned > 0
        ? `You earned ${celebration.starsEarned} ${celebration.starsEarned === 1 ? 'star' : 'stars'}!`
        : '';
    return `Well done, ${student.displayName}! ${celebration.feedback.spokenMessage} ${starText}`;
  })();

  // Move keyboard focus safely after step controls mount
  useEffect(() => {
    if (!rewardsEnabled) return;
    if (step === 1) {
      primaryBtnRef.current?.focus();
    } else if (step === 2) {
      firstMoodBtnRef.current?.focus();
    }
  }, [rewardsEnabled, step]);

  // Enforce gentle check-in policy on Escape and trap Tab inside dialog
  useEffect(() => {
    if (!rewardsEnabled) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (step === 1) {
          setStep(2);
          setShowMoodNudge(false);
          return;
        }
        if (!selectedMood) {
          setShowMoodNudge(true);
          return;
        }
        feedbackService.recordLearnerMood(student.id, selectedMood);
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
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rewardsEnabled, step, selectedMood, student.id, onClose]);

  useEffect(() => {
    if (!shouldSpeak) {
      stopSpeech();
      return;
    }
    if (celebration.newlyUnlockedStickers.length > 0) {
      sensorySound.playStickerUnlockChime(true);
    } else if (celebration.starsEarned > 0) {
      sensorySound.playStarChime(true);
    }
    speakPrompt(spokenFullText, true);
    return () => stopSpeech();
  }, [
    shouldSpeak,
    spokenFullText,
    celebration.newlyUnlockedStickers.length,
    celebration.starsEarned,
  ]);

  useEffect(() => {
    if (
      selectedMood !== 'TIRED' &&
      selectedMood !== 'FRUSTRATED' &&
      selectedMood !== 'NEED_A_BREAK'
    ) {
      return;
    }
    const timer = setInterval(() => {
      setBreathPhase((prev) => (prev === 'INHALE' ? 'EXHALE' : 'INHALE'));
    }, 4000);
    return () => clearInterval(timer);
  }, [selectedMood]);

  if (!rewardsEnabled) {
    return null;
  }

  function handleReplayPraise() {
    if (!shouldSpeak) return;
    sensorySound.playStarChime(true);
    speakPrompt(spokenFullText, true);
  }

  function handleStarCardTap() {
    if (!isReducedMotion) {
      setStarBounce(true);
      setTimeout(() => setStarBounce(false), 260);
    }
    sensorySound.playGentleTap(shouldSpeak);
  }

  function handleGoToStep2() {
    setStep(2);
    setShowMoodNudge(false);
    sensorySound.playGentleTap(shouldSpeak);
    if (shouldSpeak) {
      speakPrompt(
        'How do you feel after finishing? Choose Happy, Calm, Tired, Frustrated, or Need a break, or skip.',
        true,
      );
    }
  }

  function handleSelectMood(option: (typeof MOOD_OPTIONS)[number]) {
    setSelectedMood(option.mood);
    setShowMoodNudge(false);
    sensorySound.playGentleTap(shouldSpeak);
    if (shouldSpeak) {
      speakPrompt(option.response, true);
    }
  }

  function handleClaimTokenReward(nextGoal?: string) {
    const updated = feedbackService.claimTokenBoardReward(student.id, nextGoal);
    setTokenBoard(updated);
    setJustClaimedReward(true);
    sensorySound.playStickerUnlockChime(shouldSpeak);
    if (shouldSpeak) {
      speakPrompt(`Reward claimed! Enjoy ${tokenBoard.goalLabel}!`, true);
    }
  }

  function handleStep2Continue() {
    if (!selectedMood) {
      setShowMoodNudge(true);
      sensorySound.playGentleTap(shouldSpeak);
      if (shouldSpeak) {
        speakPrompt('Please tap Happy, Calm, or Tired first!', true);
      }
      return;
    }
    feedbackService.recordLearnerMood(student.id, selectedMood);
    onClose();
  }

  const nextSticker =
    STICKER_CATALOG.find(
      (s) =>
        getRequiredStars(s as unknown as Record<string, unknown>) > celebration.summary.totalStars,
    ) ?? null;

  const unlockedItems = STICKER_CATALOG.filter((s) =>
    celebration.newlyUnlockedStickers.includes(s.code),
  );

  const favoriteBuddy =
    STICKER_CATALOG.find((s) => s.code === celebration.favoriteBuddyCode) ?? null;

  // Golden Sparkle progression once all 6 base stickers (18 stars) are unlocked
  const maxBaseStars = 18;
  const goldenStars = Math.max(0, celebration.summary.totalStars - maxBaseStars);
  const goldenRank = Math.min(STICKER_CATALOG.length, Math.floor(goldenStars / 3));
  const nextGoldenTarget = (goldenRank + 1) * 3;
  const goldenProgressRatio =
    goldenRank >= STICKER_CATALOG.length
      ? 100
      : Math.min(100, Math.round((goldenStars / Math.max(1, nextGoldenTarget)) * 100));

  const nextTarget = nextSticker
    ? getRequiredStars(nextSticker as unknown as Record<string, unknown>)
    : celebration.summary.totalStars;
  const progressRatio = nextSticker
    ? Math.min(100, Math.round((celebration.summary.totalStars / Math.max(1, nextTarget)) * 100))
    : goldenProgressRatio;

  const { practiceStreak } = celebration;
  const latestBoard = feedbackService.getTokenBoard(student.id);
  const effectiveTokenBoard =
    latestBoard.tokensEarned !== tokenBoard.tokensEarned ? latestBoard : tokenBoard;
  const goalCompleted = effectiveTokenBoard.tokensEarned >= effectiveTokenBoard.targetTokens;
  const activeMoodObj = MOOD_OPTIONS.find((m) => m.mood === selectedMood) ?? null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Celebration for ${student.displayName}`}
      data-testid="reward-celebration-modal"
      className="ms-sensory-root rf-overlay"
      {...resolvedTheme.dataAttributes}
      style={resolvedTheme.cssVars}
    >
      <div className="rf-dialog">
        {/* Top Navigation & Step Indicator */}
        <div className="rf-topbar">
          {step === 2 ? (
            <button type="button" onClick={() => setStep(1)} className="rf-small-btn">
              <ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span className="rf-pill-badge">
              {isCalmMode ? (
                'Calm Mode'
              ) : (
                <>
                  <Flame size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>
                    {practiceStreak.totalDays} Brave{' '}
                    {practiceStreak.totalDays === 1 ? 'Day' : 'Days'}
                  </span>
                </>
              )}
            </span>
          )}

          <div className="rf-step-dots" aria-hidden="true">
            <span className={`rf-step-dot ${step === 1 ? 'rf-step-dot--active' : ''}`} />
            <span className={`rf-step-dot ${step === 2 ? 'rf-step-dot--active' : ''}`} />
          </div>

          {step === 1 && shouldSpeak ? (
            <button
              type="button"
              onClick={handleReplayPraise}
              className="rf-small-btn rf-small-btn--accent"
            >
              <Volume2 size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>Replay Praise</span>
            </button>
          ) : (
            <span className="rf-step-label">Step {step} of 2</span>
          )}
        </div>

        {/* ==================== STEP 1: CELEBRATE EFFORT & REWARDS ==================== */}
        {step === 1 && (
          <>
            <div className="rf-hero-banner">
              <div className="rf-hero-art">
                <CelebrationHeroArtwork tier={resolvedTheme.tier} size={112} />
              </div>

              {favoriteBuddy && (
                <div className="rf-buddy-pill">
                  <StickerArtwork code={favoriteBuddy.code} size={26} />
                  <span>{favoriteBuddy.name} is cheering for you!</span>
                </div>
              )}

              <h2 className="rf-title">Well Done, {student.displayName}!</h2>
            </div>

            {unlockedItems.length > 0 && (
              <div className="rf-sticker-spotlight">
                <span className="rf-sticker-spotlight-heading">
                  <Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />
                  <span>New Sticker Unlocked!</span>
                </span>
                <div className="rf-sticker-unlock-row">
                  {unlockedItems.map((sticker) => (
                    <span key={sticker.code} className="rf-sticker-unlock-chip">
                      <StickerArtwork code={sticker.code} size={56} />
                      <span>{sticker.name}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="rf-summary-panel">
              {celebration.starsEarned > 0 && (
                <button
                  type="button"
                  onClick={handleStarCardTap}
                  title="Tap to chime your stars"
                  className={`rf-star-card ${starBounce ? 'rf-star-card--bounce' : ''}`}
                >
                  <div className="rf-star-left">
                    <div className="rf-star-icons" aria-hidden="true">
                      {Array.from({ length: celebration.starsEarned }).map((_, starIdx) => (
                        <Star
                          key={starIdx}
                          size={28}
                          strokeWidth={2}
                          fill="var(--lp-gold-star, #f59e0b)"
                          color="var(--lp-gold-star, #f59e0b)"
                        />
                      ))}
                    </div>
                    <div>
                      <div className="rf-star-earned">
                        +{celebration.starsEarned}{' '}
                        {celebration.starsEarned === 1 ? 'Star' : 'Stars'} Earned!
                      </div>
                      <div className="rf-star-total">
                        Your Personal Total: <strong>{celebration.summary.totalStars} Stars</strong>
                      </div>
                    </div>
                  </div>
                  <span className="rf-star-total-pill ms-tabular">
                    {celebration.summary.totalStars} Total
                  </span>
                </button>
              )}

              <div className="rf-achievement-card">
                <div className="rf-award-icon" aria-hidden="true">
                  <Award size={22} strokeWidth={2.2} />
                </div>
                <div className="rf-achievement-title">{celebration.feedback.title}</div>
                <p className="rf-achievement-msg">{celebration.feedback.message}</p>

                <div className="rf-badge-list">
                  {celebration.feedback.effortBadges.map((badge) => (
                    <span key={badge.label} className="rf-effort-badge">
                      <Sparkles size={13} strokeWidth={2.2} aria-hidden="true" />
                      <span>{badge.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="rf-actions">
              <button
                type="button"
                onClick={onOpenStickerBook}
                className="rf-btn rf-btn--secondary"
              >
                <BookOpen size={19} strokeWidth={2.2} aria-hidden="true" />
                <span>Sticker Book</span>
              </button>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={handleGoToStep2}
                className="rf-btn rf-btn--primary"
              >
                <span>Next: Check-In</span>
                <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        {/* ==================== STEP 2: CALM EMOTIONAL CHECK-IN & NEXT JOURNEY ==================== */}
        {step === 2 && (
          <>
            <h2 className="rf-title">How Do You Feel, {student.displayName}?</h2>
            <p className="rf-subtitle">Tap how you feel or skip when ready</p>

            {/* Part A: Illustrated Emotional Check-In Cards */}
            <div className={`rf-mood-box ${showMoodNudge ? 'rf-mood-box--nudge' : ''}`}>
              <div className="rf-mood-grid" role="group" aria-label="Emotional check-in options">
                {MOOD_OPTIONS.map((opt, index) => {
                  const active = selectedMood === opt.mood;
                  return (
                    <button
                      key={opt.mood}
                      ref={index === 0 ? firstMoodBtnRef : undefined}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectMood(opt)}
                      className={`rf-mood-card rf-mood-card--${opt.mood.toLowerCase()} ${
                        active ? 'rf-mood-card--selected' : ''
                      }`}
                    >
                      {active && (
                        <span className="rf-mood-check" aria-hidden="true">
                          <Check size={13} strokeWidth={3} />
                        </span>
                      )}
                      <EmotionArtwork mood={opt.mood} size={58} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {showMoodNudge && !selectedMood && (
                <div role="status" className="rf-mood-nudge">
                  <Hand size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>Please tap Happy, Calm, or Tired above first!</span>
                </div>
              )}

              {activeMoodObj && (
                <div className="rf-mood-response">
                  <div>{activeMoodObj.response}</div>
                  {(selectedMood === 'TIRED' ||
                    selectedMood === 'FRUSTRATED' ||
                    selectedMood === 'NEED_A_BREAK') && (
                    <div className="rf-breath-pill">
                      <span
                        aria-hidden="true"
                        className={`rf-breath-orb ${
                          !isReducedMotion && breathPhase === 'INHALE'
                            ? 'rf-breath-orb--inhale'
                            : 'rf-breath-orb--exhale'
                        }`}
                      />
                      <span>
                        {breathPhase === 'INHALE'
                          ? 'Breathe In Slowly (4s)...'
                          : 'Breathe Out Gently (4s)...'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Part B: Compact Next Journey Progress & Token Goal */}
            <div className={`rf-journey-card ${goalCompleted ? 'rf-journey-card--complete' : ''}`}>
              <div className="rf-journey-head">
                <span className="ms-icon-inline">
                  <Target size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>What&apos;s Next on Your Journey</span>
                </span>
                {effectiveTokenBoard.goalsCompletedCount > 0 && (
                  <span className="ms-icon-inline">
                    <Trophy size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>{effectiveTokenBoard.goalsCompletedCount} Goals Claimed</span>
                  </span>
                )}
              </div>

              {celebration.starsEarned > 0 && (
                <div>
                  <div className="rf-token-header">
                    <span className="ms-icon-inline">
                      {goalCompleted && <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" />}
                      <span>
                        {goalCompleted
                          ? `${effectiveTokenBoard.targetTokens}/${effectiveTokenBoard.targetTokens} Tokens Full! ${effectiveTokenBoard.goalLabel}`
                          : `First-Then: ${effectiveTokenBoard.goalLabel}`}
                      </span>
                    </span>
                    <span className="ms-tabular">
                      {effectiveTokenBoard.tokensEarned} / {effectiveTokenBoard.targetTokens}
                    </span>
                  </div>

                  <div className="rf-token-row">
                    {Array.from({ length: effectiveTokenBoard.targetTokens }).map((_, idx) => {
                      const filled = idx < effectiveTokenBoard.tokensEarned;
                      return (
                        <span
                          key={idx}
                          aria-hidden="true"
                          className={`rf-token-dot ${
                            filled
                              ? goalCompleted
                                ? 'rf-token-dot--done'
                                : 'rf-token-dot--filled'
                              : ''
                          }`}
                        >
                          {filled ? (
                            <Star size={14} strokeWidth={2.2} fill="currentColor" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                      );
                    })}

                    {goalCompleted && (
                      <button
                        type="button"
                        onClick={() => handleClaimTokenReward()}
                        className="rf-btn rf-btn--success"
                        style={{ marginLeft: 'auto' }}
                      >
                        <Gift size={15} strokeWidth={2.2} aria-hidden="true" />
                        <span>Claim My Reward!</span>
                      </button>
                    )}
                  </div>

                  {justClaimedReward && (
                    <div style={{ marginTop: '0.6rem' }}>
                      <div
                        className="ms-icon-inline"
                        style={{
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          marginBottom: '0.35rem',
                        }}
                      >
                        <Sparkles size={14} strokeWidth={2.2} aria-hidden="true" />
                        <span>Reward Claimed! Pick your next goal:</span>
                      </div>
                      <div className="rf-chip-row">
                        {PRESET_TOKEN_GOALS.map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              const next = feedbackService.updateTokenBoardGoal(
                                student.id,
                                g,
                                false,
                              );
                              setTokenBoard(next);
                              setJustClaimedReward(false);
                            }}
                            className="rf-chip-btn"
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {nextSticker ? (
                <div className="rf-next-sticker">
                  <StickerArtwork code={nextSticker.code} size={44} locked />
                  <div className="rf-next-sticker-body">
                    <div className="rf-next-sticker-row">
                      <span>Next Sticker: {nextSticker.name}</span>
                      <span className="ms-icon-inline ms-tabular">
                        <span>
                          {celebration.summary.totalStars} / {nextTarget}
                        </span>
                        <Star
                          size={14}
                          strokeWidth={2}
                          fill="var(--lp-gold-star, #eab308)"
                          color="var(--lp-gold-ink, #713f12)"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                    <div className="rf-progress-track">
                      <div className="rf-progress-fill" style={{ width: `${progressRatio}%` }} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rf-next-sticker">
                  <div className="rf-next-sticker-body">
                    <div className="rf-next-sticker-row">
                      <span className="ms-icon-inline">
                        <Crown size={15} strokeWidth={2.2} aria-hidden="true" />
                        <span>
                          Golden Sparkle Stickers ({goldenRank}/{STICKER_CATALOG.length})
                        </span>
                      </span>
                      <span className="ms-icon-inline ms-tabular">
                        {goldenRank >= STICKER_CATALOG.length ? (
                          'All Golden Mastered!'
                        ) : (
                          <>
                            <span>
                              {goldenStars} / {nextGoldenTarget} Bonus
                            </span>
                            <Star
                              size={14}
                              strokeWidth={2}
                              fill="var(--lp-gold-star, #eab308)"
                              color="var(--lp-gold-ink, #713f12)"
                              aria-hidden="true"
                            />
                          </>
                        )}
                      </span>
                    </div>
                    <div className="rf-progress-track">
                      <div
                        className="rf-progress-fill rf-progress-fill--gold"
                        style={{ width: `${progressRatio}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2 Primary & Skip Actions */}
            <div className="rf-actions">
              <button type="button" onClick={onClose} className="rf-btn rf-btn--skip">
                Skip
              </button>
              <button
                type="button"
                aria-disabled={!selectedMood}
                aria-label={selectedMood ? 'Continue ✓' : undefined}
                onClick={handleStep2Continue}
                className={`rf-btn ${selectedMood ? 'rf-btn--primary' : 'rf-btn--muted-primary'}`}
              >
                {selectedMood ? (
                  <>
                    <span>Continue</span>
                    <Check size={18} strokeWidth={2.6} aria-hidden="true" />
                  </>
                ) : (
                  'Tap How You Feel Above to Continue'
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
