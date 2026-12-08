import { useEffect, useRef } from 'react';
import type { Student } from '@shared/models/student.model.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import type { InstantCelebrationData } from '@service/feedback_service/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';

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

export function RewardCelebrationModal({
  student,
  celebration,
  onOpenStickerBook,
  onClose,
}: RewardCelebrationModalProps) {
  const { rewardsEnabled, animationEnabled, celebrationSoundEnabled } = student.preferences;
  const isCalmMode = !animationEnabled;
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!rewardsEnabled || !celebrationSoundEnabled || isCalmMode) return;
    const starText =
      celebration.starsEarned > 0
        ? `You earned ${celebration.starsEarned} ${celebration.starsEarned === 1 ? 'star' : 'stars'}!`
        : '';
    speakPrompt(
      `Well done, ${student.displayName}! ${celebration.feedback.spokenMessage} ${starText}`,
      celebrationSoundEnabled,
    );
    return () => stopSpeech();
  }, [
    rewardsEnabled,
    celebrationSoundEnabled,
    isCalmMode,
    student.displayName,
    celebration.starsEarned,
    celebration.feedback.spokenMessage,
  ]);

  useEffect(() => {
    if (!rewardsEnabled) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const dialogEl = dialogRef.current;
    const getFocusable = (): HTMLElement[] => {
      if (!dialogEl) return [];
      return Array.from(
        dialogEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    };

    const focusables = getFocusable();
    if (focusables.length > 0) {
      focusables[0].focus();
    } else {
      dialogEl?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [rewardsEnabled, onClose]);

  if (!rewardsEnabled) {
    return null;
  }

  const nextSticker =
    STICKER_CATALOG.find(
      (s) =>
        getRequiredStars(s as unknown as Record<string, unknown>) > celebration.summary.totalStars,
    ) ?? null;

  const unlockedItems = STICKER_CATALOG.filter((s) =>
    celebration.newlyUnlockedStickers.includes(s.code),
  );

  const nextTarget = nextSticker
    ? getRequiredStars(nextSticker as unknown as Record<string, unknown>)
    : celebration.summary.totalStars;
  const progressRatio = nextSticker
    ? Math.min(100, Math.round((celebration.summary.totalStars / Math.max(1, nextTarget)) * 100))
    : 100;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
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
        padding: '1.25rem',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '92vh',
          overflowY: 'auto',
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          border: '3px solid #2563EB',
          padding: '1.75rem',
          textAlign: 'center',
          boxShadow: isCalmMode ? 'none' : '0 20px 45px rgba(37, 99, 235, 0.25)',
          transition: isCalmMode ? 'none' : 'transform 220ms ease-out',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '0.35rem 0.9rem',
            borderRadius: '999px',
            backgroundColor: isCalmMode ? '#F1F5F9' : '#DBEAFE',
            color: '#1E3A8A',
            fontWeight: 700,
            fontSize: '0.85rem',
            marginBottom: '0.75rem',
          }}
        >
          {isCalmMode ? 'Calm Mode • Personal Feedback' : '✨ Great Job • Personal Feedback'}
        </div>

        <h2
          style={{
            margin: '0 0 0.75rem',
            fontSize: '1.7rem',
            color: '#0F172A',
            fontWeight: 800,
          }}
        >
          Well Done, {student.displayName}!
        </h2>

        {/* Personalized Completion Feedback Card */}
        <div
          style={{
            backgroundColor: '#F0F9FF',
            border: '2px solid #BAE6FD',
            borderRadius: '16px',
            padding: '0.95rem 1rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ fontSize: '1.6rem', marginBottom: '0.25rem' }}>
            {celebration.feedback.icon}
          </div>
          <div style={{ fontWeight: 800, color: '#0369A1', fontSize: '1.1rem' }}>
            {celebration.feedback.title}
          </div>
          <p style={{ margin: '0.3rem 0 0.65rem', color: '#334155', fontSize: '0.95rem' }}>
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
                {badge.icon} {badge.label}
              </span>
            ))}
          </div>
        </div>

        {/* Earned Stars Box */}
        {celebration.starsEarned > 0 && (
          <div
            style={{
              backgroundColor: '#FEF9C3',
              border: '2px solid #FACC15',
              borderRadius: '18px',
              padding: '0.9rem',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontSize: '2.1rem', letterSpacing: '0.2rem' }} aria-hidden="true">
              {'⭐'.repeat(celebration.starsEarned)}
            </div>
            <div
              style={{
                fontSize: '1.1rem',
                fontWeight: 800,
                color: '#854D0E',
                marginTop: '0.25rem',
              }}
            >
              +{celebration.starsEarned} {celebration.starsEarned === 1 ? 'Star' : 'Stars'} Earned!
            </div>
            <div style={{ fontSize: '0.9rem', color: '#713F12', marginTop: '0.2rem' }}>
              Your Personal Total: <strong>{celebration.summary.totalStars} Stars</strong>
            </div>
          </div>
        )}

        {/* Newly Unlocked Sticker Highlight */}
        {unlockedItems.length > 0 && (
          <div
            style={{
              backgroundColor: '#ECFDF5',
              border: '2px solid #10B981',
              borderRadius: '18px',
              padding: '0.9rem',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontWeight: 800, color: '#065F46', marginBottom: '0.35rem' }}>
              🎉 New Sticker Unlocked!
            </div>
            {unlockedItems.map((sticker) => (
              <div
                key={sticker.code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.6rem',
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  color: '#064E3B',
                }}
              >
                <span style={{ fontSize: '1.9rem' }}>{sticker.emoji}</span>
                <span>{sticker.name}</span>
              </div>
            ))}
          </div>
        )}

        {/* Next Personal Milestone */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '14px',
            padding: '0.8rem 1rem',
            marginBottom: '1rem',
            textAlign: 'left',
          }}
        >
          {nextSticker ? (
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  color: '#334155',
                  marginBottom: '0.4rem',
                }}
              >
                <span>
                  Next Sticker: {nextSticker.emoji} {nextSticker.name}
                </span>
                <span>
                  {celebration.summary.totalStars} / {nextTarget} ⭐
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: '12px',
                  backgroundColor: '#E2E8F0',
                  borderRadius: '999px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${progressRatio}%`,
                    height: '100%',
                    backgroundColor: '#2563EB',
                    borderRadius: '999px',
                  }}
                />
              </div>
            </>
          ) : (
            <div style={{ fontWeight: 700, color: '#0F172A', textAlign: 'center' }}>
              🏆 Amazing! You unlocked every sticker in your collection!
            </div>
          )}
        </div>

        {celebration.isProvisional && (
          <p style={{ fontSize: '0.82rem', color: '#64748B', margin: '0 0 0.85rem' }}>
            Saved offline — will sync automatically when connected.
          </p>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onOpenStickerBook}
            style={{
              flex: 1,
              minHeight: '64px',
              borderRadius: '16px',
              border: '2px solid #2563EB',
              backgroundColor: '#EFF6FF',
              color: '#1D4ED8',
              fontSize: '1.05rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            📘 My Sticker Book
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              minHeight: '64px',
              borderRadius: '16px',
              border: 'none',
              backgroundColor: '#2563EB',
              color: '#FFFFFF',
              fontSize: '1.05rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Continue ✓
          </button>
        </div>
      </div>
    </div>
  );
}
