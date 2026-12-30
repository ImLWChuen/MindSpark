import { useEffect, useRef, useState } from 'react';
import { Check, Circle, Heart, RotateCcw, Sparkles, Wind } from 'lucide-react';
import type { SensoryConfig } from '@shared/models/index.js';
import { BuddyCompanion } from '@ui/rewards_feedback/BuddyCompanion.js';

export interface CalmCornerModalProps {
  studentName: string;
  sensoryConfig: SensoryConfig;
  favoriteBuddyCode: string | null;
  unlockedStickerCodes: string[];
  onResume: (durationSeconds: number) => void;
}

type CalmActivityTab = 'breathing' | 'bubbles';
const BREATH_PHASES = ['Breathe In…', 'Hold Gently…', 'Breathe Out…'] as const;

export function CalmCornerModal({
  studentName,
  sensoryConfig,
  favoriteBuddyCode,
  unlockedStickerCodes,
  onResume,
}: CalmCornerModalProps) {
  const [activityTab, setActivityTab] = useState<CalmActivityTab>('breathing');
  const [countdownMinutes, setCountdownMinutes] = useState<1 | 2 | 3>(1);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [breathIndex, setBreathIndex] = useState<number>(0);
  const [poppedBubbles, setPoppedBubbles] = useState<Set<number>>(() => new Set());
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const reduceMotion = sensoryConfig.visual.reduceMotion;

  // Move focus into dialog, trap Tab/Shift+Tab inside modal, and restore prior focus on close
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const getFocusable = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    const focusables = getFocusable();
    (focusables[0] ?? container)?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  useEffect(() => {
    setSecondsLeft(countdownMinutes * 60);
  }, [countdownMinutes]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const breathTimer = window.setInterval(() => {
      setBreathIndex((prev) => (prev + 1) % BREATH_PHASES.length);
    }, 4000);
    return () => window.clearInterval(breathTimer);
  }, []);

  function toggleBubble(idx: number) {
    setPoppedBubbles((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const breathLabel = BREATH_PHASES[breathIndex];

  return (
    <div
      className="ms-calm-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calm-corner-title"
      data-testid="calm-corner-modal"
    >
      <div className="ms-calm-dialog" ref={dialogRef} tabIndex={-1}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <BuddyCompanion
              favoriteBuddyCode={favoriteBuddyCode}
              unlockedStickerCodes={unlockedStickerCodes}
              mood="calm"
              reduceMotion={reduceMotion}
              size={112}
            />
            <span className="lp-type-pill">
              <Heart size={14} aria-hidden="true" /> Calm Corner
            </span>
            <h2 id="calm-corner-title" style={{ margin: '6px 0 4px' }}>
              Take a peaceful breather, {studentName}
            </h2>
            <p style={{ margin: 0, color: 'var(--lp-muted, #485569)', fontSize: '0.9rem' }}>
              Your lesson timer is paused and your progress is safely saved. Return whenever you
              feel ready.
            </p>
          </div>
          <div
            aria-label="Calm timer"
            style={{
              fontWeight: 700,
              fontSize: '1.25rem',
              padding: '8px 14px',
              borderRadius: '12px',
              background: 'var(--lp-accent-soft, #E8F9FF)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {mm}:{ss}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            marginTop: '14px',
            justifyContent: 'space-between',
          }}
        >
          <div
            role="tablist"
            aria-label="Calm Corner activities"
            style={{ display: 'flex', gap: '8px' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'breathing'}
              className={`btn ${activityTab === 'breathing' ? 'btn-primary' : ''}`}
              onClick={() => setActivityTab('breathing')}
            >
              <Wind size={16} aria-hidden="true" />
              <span>Guided Breathing</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'bubbles'}
              className={`btn ${activityTab === 'bubbles' ? 'btn-primary' : ''}`}
              onClick={() => setActivityTab('bubbles')}
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>Tactile Bubbles</span>
            </button>
          </div>

          <div role="group" aria-label="Countdown length" style={{ display: 'flex', gap: '6px' }}>
            {([1, 2, 3] as const).map((min) => (
              <button
                key={min}
                type="button"
                className={`btn ${countdownMinutes === min ? 'btn-primary' : ''}`}
                aria-pressed={countdownMinutes === min}
                onClick={() => setCountdownMinutes(min)}
              >
                {min} min
              </button>
            ))}
          </div>
        </div>

        {activityTab === 'breathing' ? (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <div
              className={`ms-breathing-circle ${
                !reduceMotion && breathIndex === 0
                  ? 'ms-breathing-circle--inhale'
                  : !reduceMotion && breathIndex === 2
                    ? 'ms-breathing-circle--exhale'
                    : ''
              }`}
              aria-live="polite"
            >
              {breathLabel}
            </div>
            <p style={{ margin: '8px 0 0', color: 'var(--lp-muted, #485569)', fontSize: '0.9rem' }}>
              {reduceMotion
                ? 'Reduced motion is active. Follow the calm text rhythm at your own pace.'
                : 'Follow the gentle circle: breathe in for 4, hold for 4, breathe out for 4.'}
            </p>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <div className="ms-bubble-grid" role="group" aria-label="Silent tactile bubble grid">
              {Array.from({ length: 16 }, (_, idx) => {
                const popped = poppedBubbles.has(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`ms-bubble-btn ${popped ? 'ms-bubble-btn--popped' : ''}`}
                    aria-pressed={popped}
                    aria-label={`Bubble ${idx + 1}${popped ? ', popped' : ''}`}
                    onClick={() => toggleBubble(idx)}
                  >
                    {popped ? (
                      <Check size={20} strokeWidth={2.8} aria-hidden="true" />
                    ) : (
                      <Circle size={20} strokeWidth={2} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => setPoppedBubbles(new Set())}
              style={{ marginTop: '6px' }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reset Bubbles</span>
            </button>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '18px',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '0.85rem', color: 'var(--lp-muted, #485569)' }}>
            {secondsLeft === 0
              ? 'Countdown complete. Resume whenever you feel ready.'
              : `Break time: ${elapsedSeconds}s`}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onResume(Math.max(1, elapsedSeconds))}
          >
            Resume Learning
          </button>
        </div>
      </div>
    </div>
  );
}
