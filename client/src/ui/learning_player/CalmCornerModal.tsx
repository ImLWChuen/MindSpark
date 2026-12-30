import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Car,
  Check,
  Circle,
  Heart,
  MousePointerClick,
  PawPrint,
  RotateCcw,
  Sparkles,
  Utensils,
  Wind,
} from 'lucide-react';
import type { SensoryConfig } from '@shared/models/index.js';
import { useCalmMode } from '@ui/motion/index.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import { StickerArtwork } from './artwork/RewardArtwork.js';

export interface CalmCornerModalProps {
  studentName: string;
  sensoryConfig: SensoryConfig;
  favoriteBuddyCode: string | null;
  unlockedStickerCodes: string[];
  onResume: (durationSeconds: number) => void;
}

type CalmActivityTab = 'breathing' | 'bubbles' | 'clicker';
type ClickerCategory = 'animal' | 'vehicle' | 'food';

interface ClickerItem {
  id: string;
  label: string;
  category: ClickerCategory;
  kind: 'avatar' | 'sticker' | 'vehicle_svg';
  presetId?: string;
  color?: string;
  stickerCode?: string;
}

const CLICKER_ITEMS: readonly ClickerItem[] = [
  // Cute Animals
  {
    id: 'bunny',
    label: 'Bunny',
    category: 'animal',
    kind: 'avatar',
    presetId: 'bunny',
    color: '#E0EAFF',
  },
  { id: 'dino', label: 'Dino', category: 'animal', kind: 'sticker', stickerCode: 'DINO_BUDDY' },
  { id: 'lion', label: 'Lion', category: 'animal', kind: 'sticker', stickerCode: 'HAPPY_LION' },
  {
    id: 'panda',
    label: 'Panda',
    category: 'animal',
    kind: 'avatar',
    presetId: 'panda',
    color: '#ECFDF5',
  },
  // Cute Vehicles
  {
    id: 'rocket',
    label: 'Rocket',
    category: 'vehicle',
    kind: 'sticker',
    stickerCode: 'SPACE_ROCKET',
  },
  {
    id: 'firetruck',
    label: 'Fire Truck',
    category: 'vehicle',
    kind: 'sticker',
    stickerCode: 'FIRE_TRUCK',
  },
  { id: 'car', label: 'Little Car', category: 'vehicle', kind: 'vehicle_svg' },
  { id: 'boat', label: 'Sailboat', category: 'vehicle', kind: 'vehicle_svg' },
  // Cute Food
  {
    id: 'apple',
    label: 'Apple',
    category: 'food',
    kind: 'avatar',
    presetId: 'apple',
    color: '#FEF2F2',
  },
  {
    id: 'berry',
    label: 'Berry',
    category: 'food',
    kind: 'avatar',
    presetId: 'berry',
    color: '#FDF2F8',
  },
  {
    id: 'cupcake',
    label: 'Cupcake',
    category: 'food',
    kind: 'avatar',
    presetId: 'cupcake',
    color: '#F5F3FF',
  },
  {
    id: 'melon',
    label: 'Melon',
    category: 'food',
    kind: 'avatar',
    presetId: 'melon',
    color: '#ECFDF5',
  },
];

const BREATH_PHASES = ['Breathe In...', 'Hold Gently...', 'Breathe Out...'] as const;

function ClickerIllustration({ item, size }: { item: ClickerItem; size: number }) {
  if (item.kind === 'sticker' && item.stickerCode) {
    return <StickerArtwork code={item.stickerCode} size={size} />;
  }
  if (item.kind === 'avatar' && item.presetId) {
    return (
      <LearnerAvatar
        studentId={`clicker-${item.id}`}
        displayName={item.label}
        avatarPreset={item.presetId}
        avatarColor={item.color ?? '#DBEAFE'}
        size={size}
        shape="circle"
      />
    );
  }
  if (item.id === 'car') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="#E0F2FE" stroke="#7DD3FC" strokeWidth="1.5" />
        <path d="M14 36C14 32.5 16.5 30 20 30H44C47.5 30 50 32.5 50 36V42H14V36Z" fill="#3B82F6" />
        <path d="M21 30L25 22H39L43 30H21Z" fill="#60A5FA" />
        <rect x="25" y="24" width="6" height="5" rx="1.5" fill="#E0F2FE" />
        <rect x="33" y="24" width="6" height="5" rx="1.5" fill="#E0F2FE" />
        <circle cx="22" cy="43" r="5" fill="#334155" />
        <circle cx="22" cy="43" r="2" fill="#E2E8F0" />
        <circle cx="42" cy="43" r="5" fill="#334155" />
        <circle cx="42" cy="43" r="2" fill="#E2E8F0" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#EFF6FF" stroke="#93C5FD" strokeWidth="1.5" />
      <path d="M31 15V38H18L31 15Z" fill="#8B5CF6" />
      <path d="M33 20V38H45L33 20Z" fill="#38BDF8" />
      <path d="M16 40H48L44 47H20L16 40Z" fill="#F59E0B" />
      <path
        d="M14 50C19 48 25 48 32 50C39 52 45 52 50 50"
        stroke="#60A5FA"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface ClickerBurst {
  id: number;
}

const BURST_PARTICLES: ReadonlyArray<{
  dx: string;
  dy: string;
  color: string;
  shape: 'star' | 'heart' | 'dot';
  delay: string;
}> = [
  { dx: '-56px', dy: '-44px', color: '#60A5FA', shape: 'star', delay: '0ms' },
  { dx: '56px', dy: '-46px', color: '#A78BFA', shape: 'heart', delay: '20ms' },
  { dx: '-68px', dy: '6px', color: '#34D399', shape: 'dot', delay: '10ms' },
  { dx: '68px', dy: '8px', color: '#FBBF24', shape: 'star', delay: '30ms' },
  { dx: '-42px', dy: '52px', color: '#F472B6', shape: 'heart', delay: '25ms' },
  { dx: '46px', dy: '50px', color: '#38BDF8', shape: 'dot', delay: '15ms' },
];

export function CalmCornerModal({ studentName, sensoryConfig, onResume }: CalmCornerModalProps) {
  const { isCalmMode } = useCalmMode();
  const [activityTab, setActivityTab] = useState<CalmActivityTab>('breathing');
  const [countdownMinutes, setCountdownMinutes] = useState<1 | 2 | 3>(1);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [breathIndex, setBreathIndex] = useState<number>(0);
  const [poppedBubbles, setPoppedBubbles] = useState<Set<number>>(() => new Set());

  // Gentle Animal / Vehicle / Food Clicker state
  const [clickerCategory, setClickerCategory] = useState<ClickerCategory>('animal');
  const [selectedItemId, setSelectedItemId] = useState<string>('bunny');
  const [tapCount, setTapCount] = useState<number>(0);
  const [bursts, setBursts] = useState<ClickerBurst[]>([]);
  const burstIdRef = useRef<number>(0);
  const cleanupTimersRef = useRef<number[]>([]);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const reduceMotion = sensoryConfig.visual.reduceMotion;
  const suppressClickerEffects = isCalmMode;

  const categoryItems = CLICKER_ITEMS.filter((item) => item.category === clickerCategory);
  const selectedItem =
    CLICKER_ITEMS.find((item) => item.id === selectedItemId) ??
    categoryItems[0] ??
    CLICKER_ITEMS[0];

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
      for (const timer of cleanupTimersRef.current) {
        window.clearTimeout(timer);
      }
      cleanupTimersRef.current = [];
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

  function handleSelectCategory(next: ClickerCategory) {
    setClickerCategory(next);
    const first = CLICKER_ITEMS.find((item) => item.category === next);
    if (first) setSelectedItemId(first.id);
  }

  function handleClickerTap() {
    setTapCount((prev) => prev + 1);
    if (suppressClickerEffects) return;
    const id = ++burstIdRef.current;
    setBursts((prev) => [...prev.slice(-4), { id }]);
    const timer = window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
      cleanupTimersRef.current = cleanupTimersRef.current.filter((t) => t !== timer);
    }, 620);
    cleanupTimersRef.current.push(timer);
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
            style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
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
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'clicker'}
              className={`btn ${activityTab === 'clicker' ? 'btn-primary' : ''}`}
              onClick={() => setActivityTab('clicker')}
            >
              <MousePointerClick size={16} aria-hidden="true" />
              <span>Gentle Clicker</span>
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
        ) : activityTab === 'bubbles' ? (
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
        ) : (
          <div className="ms-clicker-stage">
            <div className="ms-clicker-categories" role="group" aria-label="Clicker categories">
              <button
                type="button"
                className={`ms-clicker-cat-btn ${clickerCategory === 'animal' ? 'ms-clicker-cat-btn--active' : ''}`}
                aria-pressed={clickerCategory === 'animal'}
                onClick={() => handleSelectCategory('animal')}
              >
                <PawPrint size={15} aria-hidden="true" />
                <span>Animals</span>
              </button>
              <button
                type="button"
                className={`ms-clicker-cat-btn ${clickerCategory === 'vehicle' ? 'ms-clicker-cat-btn--active' : ''}`}
                aria-pressed={clickerCategory === 'vehicle'}
                onClick={() => handleSelectCategory('vehicle')}
              >
                <Car size={15} aria-hidden="true" />
                <span>Vehicles</span>
              </button>
              <button
                type="button"
                className={`ms-clicker-cat-btn ${clickerCategory === 'food' ? 'ms-clicker-cat-btn--active' : ''}`}
                aria-pressed={clickerCategory === 'food'}
                onClick={() => handleSelectCategory('food')}
              >
                <Utensils size={15} aria-hidden="true" />
                <span>Food</span>
              </button>
            </div>

            <div className="ms-clicker-picker" role="group" aria-label="Choose a character to tap">
              {categoryItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ms-clicker-choice ${selectedItem.id === item.id ? 'ms-clicker-choice--active' : ''}`}
                  aria-pressed={selectedItem.id === item.id}
                  onClick={() => setSelectedItemId(item.id)}
                >
                  <ClickerIllustration item={item} size={36} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="ms-clicker-center">
              <div
                key={`counter-${tapCount}`}
                className={`ms-clicker-counter ${tapCount > 0 && !suppressClickerEffects ? 'ms-clicker-counter--pop' : ''}`}
                aria-live="polite"
                data-testid="clicker-counter"
              >
                <strong className="ms-tabular">{tapCount}</strong>
                <span>{tapCount === 1 ? 'tap' : 'taps'}</span>
              </div>

              <div className="ms-clicker-pad-wrap">
                {!suppressClickerEffects &&
                  bursts.map((burst) => (
                    <div key={burst.id} className="ms-clicker-burst" aria-hidden="true">
                      <span className="ms-clicker-ripple" />
                      <span className="ms-clicker-plus-one">+1</span>
                      {BURST_PARTICLES.map((p, idx) => (
                        <span
                          key={idx}
                          className="ms-clicker-particle"
                          style={
                            {
                              '--dx': p.dx,
                              '--dy': p.dy,
                              color: p.color,
                              animationDelay: p.delay,
                            } as CSSProperties
                          }
                        >
                          {p.shape === 'star' ? (
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                              <path d="M8 1L9.9 5.5L14.8 6L11.1 9.2L12.2 14L8 11.4L3.8 14L4.9 9.2L1.2 6L6.1 5.5L8 1Z" />
                            </svg>
                          ) : p.shape === 'heart' ? (
                            <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
                              <path d="M8 14S2 10.2 2 5.6C2 3.5 3.6 2 5.5 2C6.7 2 7.6 2.6 8 3.4C8.4 2.6 9.3 2 10.5 2C12.4 2 14 3.5 14 5.6C14 10.2 8 14 8 14Z" />
                            </svg>
                          ) : (
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
                              <circle cx="5" cy="5" r="4.5" />
                            </svg>
                          )}
                        </span>
                      ))}
                    </div>
                  ))}

                <button
                  type="button"
                  className="ms-clicker-pad"
                  aria-label={`Tap ${selectedItem.label}. Current count ${tapCount}`}
                  onClick={handleClickerTap}
                >
                  <span
                    key={`bob-${tapCount}`}
                    className={`ms-clicker-avatar-bob ${tapCount > 0 && !suppressClickerEffects ? 'ms-clicker-avatar-bob--active' : ''}`}
                  >
                    <ClickerIllustration item={selectedItem} size={98} />
                  </span>
                </button>
              </div>

              <button
                type="button"
                className="btn"
                onClick={() => {
                  setTapCount(0);
                  setBursts([]);
                }}
                disabled={tapCount === 0}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset Counter</span>
              </button>
            </div>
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
