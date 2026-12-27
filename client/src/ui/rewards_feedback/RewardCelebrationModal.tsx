import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BatteryLow,
  BookOpen,
  Check,
  CloudRain,
  Crown,
  Flame,
  Gift,
  Hand,
  PauseCircle,
  Smile,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  Wind,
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
import { sensorySound } from './soundSynthesizer.js';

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
    response: 'Yay! Learning feels great when you go at your own pace.',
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

function MoodVectorIcon({ mood }: { mood: LearnerMood }) {
  if (mood === 'HAPPY')
    return <Smile size={24} strokeWidth={2} color="#15803D" aria-hidden="true" />;
  if (mood === 'CALM') return <Wind size={24} strokeWidth={2} color="#1D4ED8" aria-hidden="true" />;
  if (mood === 'FRUSTRATED')
    return <CloudRain size={24} strokeWidth={2} color="#9333EA" aria-hidden="true" />;
  if (mood === 'NEED_A_BREAK')
    return <PauseCircle size={24} strokeWidth={2} color="#0369A1" aria-hidden="true" />;
  return <BatteryLow size={24} strokeWidth={2} color="#B45309" aria-hidden="true" />;
}

export function RewardCelebrationModal({
  student,
  celebration,
  onOpenStickerBook,
  onClose,
}: RewardCelebrationModalProps) {
  const { rewardsEnabled, animationEnabled, celebrationSoundEnabled } = student.preferences;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCalmMode = !animationEnabled;
  const isReducedMotion = isCalmMode || prefersReducedMotion;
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

  // Enforce required mood check-in policy on Escape and trap Tab inside dialog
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
    if (selectedMood !== 'TIRED') return;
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
    // Only update local selection; record once on Continue to prevent duplicate history entries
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
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '92vh',
          overflowY: 'auto',
          backgroundColor: '#FFFFFF',
          borderRadius: '28px',
          border: '3px solid #2563EB',
          padding: '1.5rem 1.75rem',
          textAlign: 'center',
          boxShadow: isReducedMotion ? 'none' : '0 24px 50px rgba(37, 99, 235, 0.22)',
        }}
      >
        {/* Top Navigation & Step Indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            marginBottom: '0.85rem',
          }}
        >
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="ms-icon-inline"
              style={{
                minHeight: '36px',
                padding: '0.2rem 0.75rem',
                borderRadius: '999px',
                border: '1px solid #CBD5E1',
                backgroundColor: '#F8FAFC',
                color: '#334155',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span
              className="ms-icon-inline"
              style={{
                padding: '0.28rem 0.8rem',
                borderRadius: '999px',
                backgroundColor: isCalmMode ? '#F1F5F9' : '#EFF6FF',
                color: '#1E3A8A',
                fontWeight: 700,
                fontSize: '0.8rem',
              }}
            >
              {isCalmMode ? (
                'Calm Mode'
              ) : (
                <>
                  <Flame size={14} strokeWidth={2.2} color="#EA580C" aria-hidden="true" />
                  <span>
                    {practiceStreak.totalDays} Brave{' '}
                    {practiceStreak.totalDays === 1 ? 'Day' : 'Days'}
                  </span>
                </>
              )}
            </span>
          )}

          {/* Clean 2-Step Progress Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span
              style={{
                width: step === 1 ? '22px' : '8px',
                height: '8px',
                borderRadius: '999px',
                backgroundColor: step === 1 ? '#2563EB' : '#CBD5E1',
                transition: isReducedMotion ? 'none' : 'all 200ms ease',
              }}
            />
            <span
              style={{
                width: step === 2 ? '22px' : '8px',
                height: '8px',
                borderRadius: '999px',
                backgroundColor: step === 2 ? '#2563EB' : '#CBD5E1',
                transition: isReducedMotion ? 'none' : 'all 200ms ease',
              }}
            />
          </div>

          {step === 1 && shouldSpeak ? (
            <button
              type="button"
              onClick={handleReplayPraise}
              className="ms-icon-inline"
              style={{
                minHeight: '36px',
                padding: '0.2rem 0.75rem',
                borderRadius: '999px',
                border: '1.5px solid #2563EB',
                backgroundColor: '#EFF6FF',
                color: '#1D4ED8',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <Volume2 size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Replay Praise</span>
            </button>
          ) : (
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748B' }}>
              Step {step} of 2
            </span>
          )}
        </div>

        {/* ==================== STEP 1: CELEBRATE EFFORT & REWARDS ==================== */}
        {step === 1 && (
          <>
            {favoriteBuddy && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.22rem 0.75rem',
                  borderRadius: '999px',
                  backgroundColor: '#FEF3C7',
                  color: '#92400E',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  marginBottom: '0.35rem',
                }}
              >
                <span>{favoriteBuddy.emoji}</span>
                <span>{favoriteBuddy.name} is cheering for you!</span>
              </div>
            )}

            <h2
              style={{
                margin: '0 0 0.85rem',
                fontSize: '1.75rem',
                color: '#0F172A',
                fontWeight: 800,
              }}
            >
              Well Done, {student.displayName}!
            </h2>

            {unlockedItems.length > 0 && (
              <div
                style={{
                  backgroundColor: '#ECFDF5',
                  border: '2px solid #10B981',
                  borderRadius: '18px',
                  padding: '0.75rem 1rem',
                  marginBottom: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  className="ms-icon-inline"
                  style={{ fontWeight: 800, color: '#065F46', fontSize: '0.95rem' }}
                >
                  <Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />
                  <span>New Sticker Unlocked!</span>
                </span>
                {unlockedItems.map((sticker) => (
                  <span
                    key={sticker.code}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '1.1rem',
                      fontWeight: 800,
                      color: '#064E3B',
                      backgroundColor: '#D1FAE5',
                      padding: '0.25rem 0.75rem',
                      borderRadius: '999px',
                    }}
                  >
                    <span style={{ fontSize: '1.5rem' }}>{sticker.emoji}</span>
                    <span>{sticker.name}</span>
                  </span>
                ))}
              </div>
            )}

            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '2px solid #E2E8F0',
                borderRadius: '22px',
                padding: '1.1rem 1.2rem',
                marginBottom: '1.15rem',
              }}
            >
              {celebration.starsEarned > 0 && (
                <button
                  type="button"
                  onClick={handleStarCardTap}
                  title="Tap to chime your stars!"
                  style={{
                    width: '100%',
                    backgroundColor: '#FEF9C3',
                    border: '2px solid #FACC15',
                    borderRadius: '16px',
                    padding: '0.85rem',
                    marginBottom: '0.9rem',
                    cursor: 'pointer',
                    transform: starBounce ? 'scale(1.03)' : 'scale(1)',
                    transition: isReducedMotion ? 'none' : 'transform 180ms ease-out',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                    }}
                    aria-hidden="true"
                  >
                    {Array.from({ length: celebration.starsEarned }).map((_, starIdx) => (
                      <Star
                        key={starIdx}
                        size={30}
                        strokeWidth={2}
                        fill="#EAB308"
                        color="#CA8A04"
                      />
                    ))}
                  </div>
                  <div
                    style={{
                      fontSize: '1.15rem',
                      fontWeight: 800,
                      color: '#854D0E',
                      marginTop: '0.25rem',
                    }}
                  >
                    +{celebration.starsEarned} {celebration.starsEarned === 1 ? 'Star' : 'Stars'}{' '}
                    Earned!
                  </div>
                  <div style={{ fontSize: '0.88rem', color: '#713F12', marginTop: '0.15rem' }}>
                    Your Personal Total: <strong>{celebration.summary.totalStars} Stars</strong>
                  </div>
                </button>
              )}

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  backgroundColor: '#E0F2FE',
                  color: '#0369A1',
                  marginBottom: '0.35rem',
                }}
                aria-hidden="true"
              >
                <Award size={22} strokeWidth={2} />
              </div>
              <div style={{ fontWeight: 800, color: '#0369A1', fontSize: '1.15rem' }}>
                {celebration.feedback.title}
              </div>
              <p style={{ margin: '0.3rem 0 0.7rem', color: '#334155', fontSize: '0.94rem' }}>
                {celebration.feedback.message}
              </p>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: '0.45rem',
                }}
              >
                {celebration.feedback.effortBadges.map((badge) => (
                  <span
                    key={badge.label}
                    className="ms-icon-inline"
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      borderRadius: '999px',
                      padding: '0.25rem 0.7rem',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: '#0F172A',
                    }}
                  >
                    <Sparkles size={13} strokeWidth={2.2} color="#0066CC" aria-hidden="true" />
                    <span>{badge.label}</span>
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={onOpenStickerBook}
                className="ms-icon-inline"
                style={{
                  flex: 1,
                  minHeight: '62px',
                  borderRadius: '16px',
                  border: '2px solid #2563EB',
                  backgroundColor: '#EFF6FF',
                  color: '#1D4ED8',
                  fontSize: '1.02rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <BookOpen size={19} strokeWidth={2.2} aria-hidden="true" />
                <span>Sticker Book</span>
              </button>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={handleGoToStep2}
                className="ms-icon-inline"
                style={{
                  flex: 1.2,
                  minHeight: '62px',
                  borderRadius: '16px',
                  border: 'none',
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  fontSize: '1.02rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <span>Next: Check-In</span>
                <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        {/* ==================== STEP 2: CALM MOOD CHECK-IN & TOKEN REDEMPTION ==================== */}
        {step === 2 && (
          <>
            <h2
              style={{
                margin: '0 0 0.25rem',
                fontSize: '1.5rem',
                color: '#0F172A',
                fontWeight: 800,
              }}
            >
              How Do You Feel, {student.displayName}?
            </h2>
            <p style={{ margin: '0 0 0.8rem', fontSize: '0.86rem', color: '#475569' }}>
              Tap one face to finish your activity
            </p>

            {/* Part A: Required Gentle Mood Check-In & 4s Breathing Guide */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: showMoodNudge ? '2.5px solid #2563EB' : '2px solid #E2E8F0',
                borderRadius: '20px',
                padding: '0.95rem',
                marginBottom: '0.85rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: '0.55rem',
                }}
              >
                {MOOD_OPTIONS.map((opt, index) => {
                  const active = selectedMood === opt.mood;
                  return (
                    <button
                      key={opt.mood}
                      ref={index === 0 ? firstMoodBtnRef : undefined}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectMood(opt)}
                      style={{
                        minHeight: '64px',
                        minWidth: '96px',
                        flex: '1 1 30%',
                        padding: '0.45rem 0.55rem',
                        borderRadius: '16px',
                        border: active ? '2.5px solid #2563EB' : '1.5px solid #CBD5E1',
                        backgroundColor: active ? '#DBEAFE' : '#FFFFFF',
                        color: '#0F172A',
                        fontSize: '0.88rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.2rem',
                      }}
                    >
                      <MoodVectorIcon mood={opt.mood} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {showMoodNudge && !selectedMood && (
                <div
                  role="status"
                  className="ms-icon-inline"
                  style={{
                    marginTop: '0.6rem',
                    padding: '0.38rem 0.75rem',
                    borderRadius: '12px',
                    backgroundColor: '#DBEAFE',
                    color: '#1E3A8A',
                    fontSize: '0.84rem',
                    fontWeight: 800,
                  }}
                >
                  <Hand size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>Please tap Happy, Calm, or Tired above first!</span>
                </div>
              )}

              {activeMoodObj && (
                <div
                  style={{
                    marginTop: '0.7rem',
                    paddingTop: '0.6rem',
                    borderTop: '1px dashed #CBD5E1',
                    fontSize: '0.86rem',
                    color: '#334155',
                    fontWeight: 600,
                  }}
                >
                  <div>{activeMoodObj.response}</div>
                  {(selectedMood === 'TIRED' ||
                    selectedMood === 'FRUSTRATED' ||
                    selectedMood === 'NEED_A_BREAK') && (
                    <div
                      style={{
                        marginTop: '0.45rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        padding: '0.32rem 0.9rem',
                        borderRadius: '999px',
                        backgroundColor: '#E0F2FE',
                        color: '#0369A1',
                        fontWeight: 800,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          backgroundColor: '#0284C7',
                          transform:
                            !isReducedMotion && breathPhase === 'INHALE'
                              ? 'scale(1.25)'
                              : 'scale(0.85)',
                          transition: isReducedMotion ? 'none' : 'transform 3.8s ease-in-out',
                        }}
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

            {/* Part B: Unified "What's Next" Card + Interactive Token Redemption Ritual */}
            <div
              style={{
                backgroundColor: goalCompleted ? '#ECFDF5' : '#F5F3FF',
                border: goalCompleted ? '2px solid #10B981' : '2px solid #DDD6FE',
                borderRadius: '20px',
                padding: '0.9rem 1.05rem',
                marginBottom: '1rem',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: goalCompleted ? '#065F46' : '#5B21B6',
                  marginBottom: '0.35rem',
                }}
              >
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
                <div style={{ marginBottom: '0.7rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      color: '#1E1B4B',
                      marginBottom: '0.4rem',
                    }}
                  >
                    <span className="ms-icon-inline">
                      {goalCompleted && (
                        <Sparkles size={15} strokeWidth={2.2} color="#059669" aria-hidden="true" />
                      )}
                      <span>
                        {goalCompleted
                          ? `5/5 Tokens Full! ${effectiveTokenBoard.goalLabel}`
                          : `First-Then: ${effectiveTokenBoard.goalLabel}`}
                      </span>
                    </span>
                    <span className="ms-tabular">
                      {effectiveTokenBoard.tokensEarned} / {effectiveTokenBoard.targetTokens}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    {Array.from({ length: effectiveTokenBoard.targetTokens }).map((_, idx) => {
                      const filled = idx < effectiveTokenBoard.tokensEarned;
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
                            fontSize: '0.84rem',
                            backgroundColor: filled ? '#10B981' : '#FFFFFF',
                            color: filled ? '#FFFFFF' : '#7C3AED',
                            border: filled ? '2px solid #059669' : '2px solid #7C3AED',
                          }}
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
                        className="ms-icon-inline"
                        style={{
                          marginLeft: 'auto',
                          minHeight: '38px',
                          padding: '0.25rem 0.85rem',
                          borderRadius: '12px',
                          border: 'none',
                          backgroundColor: '#059669',
                          color: '#FFFFFF',
                          fontSize: '0.82rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        <Gift size={15} strokeWidth={2.2} aria-hidden="true" />
                        <span>Claim My Reward!</span>
                      </button>
                    )}
                  </div>

                  {justClaimedReward && (
                    <div
                      style={{
                        marginTop: '0.55rem',
                        paddingTop: '0.5rem',
                        borderTop: '1px dashed #A7F3D0',
                      }}
                    >
                      <div
                        className="ms-icon-inline"
                        style={{
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          color: '#065F46',
                          marginBottom: '0.35rem',
                        }}
                      >
                        <Sparkles size={14} strokeWidth={2.2} aria-hidden="true" />
                        <span>Reward Claimed! Pick your next goal:</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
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
                            style={{
                              minHeight: '32px',
                              padding: '0.18rem 0.6rem',
                              borderRadius: '999px',
                              border: '1px solid #7C3AED',
                              backgroundColor: '#FFFFFF',
                              color: '#4C1D95',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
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
                <div style={{ paddingTop: '0.55rem', borderTop: '1px dashed #C4B5FD' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      color: '#334155',
                      marginBottom: '0.3rem',
                    }}
                  >
                    <span>
                      Next Sticker: {nextSticker.emoji} {nextSticker.name}
                    </span>
                    <span className="ms-icon-inline ms-tabular">
                      <span>
                        {celebration.summary.totalStars} / {nextTarget}
                      </span>
                      <Star
                        size={14}
                        strokeWidth={2}
                        fill="#EAB308"
                        color="#CA8A04"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: '10px',
                      backgroundColor: '#E2E8F0',
                      borderRadius: '999px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${progressRatio}%`,
                        height: '100%',
                        backgroundColor: '#7C3AED',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div style={{ paddingTop: '0.55rem', borderTop: '1px dashed #C4B5FD' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      color: '#78350F',
                      marginBottom: '0.3rem',
                    }}
                  >
                    <span className="ms-icon-inline">
                      <Crown size={15} strokeWidth={2.2} color="#D97706" aria-hidden="true" />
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
                            fill="#EAB308"
                            color="#CA8A04"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: '10px',
                      backgroundColor: '#FDE68A',
                      borderRadius: '999px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${progressRatio}%`,
                        height: '100%',
                        backgroundColor: '#D97706',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Step 2 Primary & Skip Actions */}
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'stretch' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  minHeight: '58px',
                  padding: '0 1rem',
                  borderRadius: '16px',
                  border: '1.5px solid #CBD5E1',
                  backgroundColor: '#FFFFFF',
                  color: '#334155',
                  fontSize: '0.94rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Skip
              </button>
              <button
                type="button"
                aria-disabled={!selectedMood}
                aria-label={selectedMood ? 'Continue ✓' : undefined}
                onClick={handleStep2Continue}
                className="ms-icon-inline"
                style={{
                  flex: 1,
                  minHeight: '58px',
                  borderRadius: '16px',
                  border: selectedMood ? 'none' : '2px solid #93C5FD',
                  backgroundColor: selectedMood ? '#2563EB' : '#EFF6FF',
                  color: selectedMood ? '#FFFFFF' : '#1E40AF',
                  fontSize: '1rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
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
