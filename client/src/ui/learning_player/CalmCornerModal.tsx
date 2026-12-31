import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Car,
  Check,
  Heart,
  Hexagon,
  MousePointerClick,
  PawPrint,
  RotateCcw,
  Sparkles,
  Square,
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
type BreathShape = 'square' | 'polygon';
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

interface BoxBreathPhase {
  id: 'inhale' | 'hold' | 'exhale' | 'rest';
  label: string;
  shortLabel: string;
  accent: string;
  accentDark: string;
  softBg: string;
}

const BOX_BREATH_PHASES: readonly BoxBreathPhase[] = [
  {
    id: 'inhale',
    label: 'Breathe In',
    shortLabel: 'Inhale',
    accent: '#1CB0F6',
    accentDark: '#1899D6',
    softBg: '#E6F7FF',
  },
  {
    id: 'hold',
    label: 'Hold Gently',
    shortLabel: 'Hold',
    accent: '#A855F7',
    accentDark: '#7E22CE',
    softBg: '#F4EBFF',
  },
  {
    id: 'exhale',
    label: 'Breathe Out',
    shortLabel: 'Exhale',
    accent: '#58CC02',
    accentDark: '#46A302',
    softBg: '#EAFFDA',
  },
  {
    id: 'rest',
    label: 'Calm Rest',
    shortLabel: 'Rest',
    accent: '#FF9600',
    accentDark: '#D97706',
    softBg: '#FFF4DC',
  },
];

const PHASE_DURATION_MS = 4000;
const FULL_CYCLE_MS = PHASE_DURATION_MS * BOX_BREATH_PHASES.length;

// 4 corners for Box Breathing square inside 220x220 viewBox
const SQUARE_VERTICES: readonly [number, number][] = [
  [32, 32],
  [188, 32],
  [188, 188],
  [32, 188],
];

// 6 vertices for Polygon (Hexagon) Breathing inside 220x220 viewBox (top point up)
const HEXAGON_VERTICES: readonly [number, number][] = Array.from({ length: 6 }, (_, i) => {
  const angleRad = ((-90 + i * 60) * Math.PI) / 180;
  return [
    Number((110 + 82 * Math.cos(angleRad)).toFixed(2)),
    Number((110 + 82 * Math.sin(angleRad)).toFixed(2)),
  ] as [number, number];
});

function interpolatePolygonPoint(
  vertices: readonly [number, number][],
  normalizedProgress: number,
): { x: number; y: number } {
  const n = vertices.length;
  const wrapped = ((normalizedProgress % 1) + 1) % 1;
  const scaled = wrapped * n;
  const edgeIdx = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const [x1, y1] = vertices[edgeIdx];
  const [x2, y2] = vertices[(edgeIdx + 1) % n];
  return {
    x: x1 + (x2 - x1) * t,
    y: y1 + (y2 - y1) * t,
  };
}

function buildPolygonPointsAttr(vertices: readonly [number, number][]): string {
  return vertices.map(([x, y]) => `${x},${y}`).join(' ');
}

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
  { dx: '-58px', dy: '-46px', color: '#1CB0F6', shape: 'star', delay: '0ms' },
  { dx: '58px', dy: '-48px', color: '#CE82FF', shape: 'heart', delay: '20ms' },
  { dx: '-72px', dy: '6px', color: '#58CC02', shape: 'dot', delay: '10ms' },
  { dx: '72px', dy: '8px', color: '#FFC800', shape: 'star', delay: '30ms' },
  { dx: '-44px', dy: '54px', color: '#FF4B4B', shape: 'heart', delay: '25ms' },
  { dx: '48px', dy: '52px', color: '#FF9600', shape: 'dot', delay: '15ms' },
];

const BUBBLE_ROW_THEMES = ['sky', 'green', 'gold', 'purple'] as const;

export function CalmCornerModal({ studentName, sensoryConfig, onResume }: CalmCornerModalProps) {
  const { isCalmMode } = useCalmMode();
  const [activityTab, setActivityTab] = useState<CalmActivityTab>('breathing');
  const [breathShape, setBreathShape] = useState<BreathShape>('square');
  const [countdownMinutes, setCountdownMinutes] = useState<1 | 2 | 3>(1);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [breathElapsedMs, setBreathElapsedMs] = useState<number>(0);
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
  const suppressMotion = reduceMotion || isCalmMode;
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

  // Box / Polygon breathing clock: smooth rAF tracing when motion is enabled, gentle 1s steps when reduced
  useEffect(() => {
    if (activityTab !== 'breathing') return;
    const startedAt = performance.now();

    if (suppressMotion) {
      const interval = window.setInterval(() => {
        setBreathElapsedMs((prev) => prev + 1000);
      }, 1000);
      return () => window.clearInterval(interval);
    }

    let rafId = 0;
    const tick = (now: number) => {
      setBreathElapsedMs(now - startedAt);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activityTab, suppressMotion, breathShape]);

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

  // Box / Polygon breathing calculations
  const cycleElapsed = breathElapsedMs % FULL_CYCLE_MS;
  const breathCycleNumber = Math.floor(breathElapsedMs / FULL_CYCLE_MS) + 1;
  const breathIndex = Math.floor(cycleElapsed / PHASE_DURATION_MS) % BOX_BREATH_PHASES.length;
  const phaseProgress = (cycleElapsed % PHASE_DURATION_MS) / PHASE_DURATION_MS;
  const phaseSecondsLeft = Math.max(1, 4 - Math.floor((cycleElapsed % PHASE_DURATION_MS) / 1000));
  const activePhase = BOX_BREATH_PHASES[breathIndex];

  const cycleProgress = suppressMotion
    ? (breathIndex + 0.5) / BOX_BREATH_PHASES.length
    : cycleElapsed / FULL_CYCLE_MS;

  const vertices = breathShape === 'square' ? SQUARE_VERTICES : HEXAGON_VERTICES;
  const tracerPoint = interpolatePolygonPoint(vertices, cycleProgress);

  // Compute approximate perimeter for animated dash stroke
  const perimeter = breathShape === 'square' ? 156 * 4 : 6 * 82;
  const activeDashOffset = perimeter * (1 - cycleProgress);

  // Gentle breathing scale for interior fill (disabled when reduceMotion / Calm Mode is active)
  const breathScale = suppressMotion
    ? 1
    : activePhase.id === 'inhale'
      ? 0.92 + 0.14 * phaseProgress
      : activePhase.id === 'hold'
        ? 1.06
        : activePhase.id === 'exhale'
          ? 1.06 - 0.14 * phaseProgress
          : 0.92;

  const poppedCount = poppedBubbles.size;
  const poppedPct = Math.round((poppedCount / 16) * 100);
  const clickerMilestone =
    tapCount >= 20
      ? 'Super calm rhythm!'
      : tapCount >= 10
        ? '10+ gentle taps!'
        : tapCount >= 5
          ? 'Nice steady pace!'
          : null;

  return (
    <div
      className="ms-calm-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calm-corner-title"
      data-testid="calm-corner-modal"
    >
      <div className="ms-calm-dialog ms-calm-dialog--duo" ref={dialogRef} tabIndex={-1}>
        <div className="ms-calm-head">
          <div className="ms-calm-head-copy">
            <span className="ms-calm-badge">
              <Heart size={14} strokeWidth={2.4} aria-hidden="true" />
              <span>Calm Corner</span>
            </span>
            <h2 id="calm-corner-title" className="ms-calm-title">
              Take a peaceful breather, {studentName}
            </h2>
            <p className="ms-calm-sub">
              Your lesson timer is paused and your progress is safely saved. Return whenever you
              feel ready.
            </p>
          </div>
          <div className="ms-calm-timer-pill" aria-label="Calm timer">
            {mm}:{ss}
          </div>
        </div>

        <div className="ms-calm-controls-row">
          <div role="tablist" aria-label="Calm Corner activities" className="ms-calm-tabs">
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'breathing'}
              className={`ms-calm-tab ms-calm-tab--blue ${
                activityTab === 'breathing' ? 'ms-calm-tab--active' : ''
              }`}
              onClick={() => setActivityTab('breathing')}
            >
              <Wind size={16} strokeWidth={2.4} aria-hidden="true" />
              <span>Guided Breathing</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'bubbles'}
              className={`ms-calm-tab ms-calm-tab--green ${
                activityTab === 'bubbles' ? 'ms-calm-tab--active' : ''
              }`}
              onClick={() => setActivityTab('bubbles')}
            >
              <Sparkles size={16} strokeWidth={2.4} aria-hidden="true" />
              <span>Tactile Bubbles</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activityTab === 'clicker'}
              className={`ms-calm-tab ms-calm-tab--purple ${
                activityTab === 'clicker' ? 'ms-calm-tab--active' : ''
              }`}
              onClick={() => setActivityTab('clicker')}
            >
              <MousePointerClick size={16} strokeWidth={2.4} aria-hidden="true" />
              <span>Gentle Clicker</span>
            </button>
          </div>

          <div role="group" aria-label="Countdown length" className="ms-calm-duration-group">
            {([1, 2, 3] as const).map((min) => (
              <button
                key={min}
                type="button"
                className={`ms-calm-dur-btn ${
                  countdownMinutes === min ? 'ms-calm-dur-btn--active' : ''
                }`}
                aria-pressed={countdownMinutes === min}
                onClick={() => setCountdownMinutes(min)}
              >
                {min} min
              </button>
            ))}
          </div>
        </div>

        {activityTab === 'breathing' ? (
          <div className="ms-box-breath-stage" data-testid="box-breathing-stage">
            <div className="ms-box-breath-top-bar">
              <div className="ms-breath-shape-toggle" role="group" aria-label="Breathing shape">
                <button
                  type="button"
                  className={`ms-breath-shape-btn ${
                    breathShape === 'square' ? 'ms-breath-shape-btn--active' : ''
                  }`}
                  aria-pressed={breathShape === 'square'}
                  onClick={() => {
                    setBreathShape('square');
                    setBreathElapsedMs(0);
                  }}
                >
                  <Square size={15} strokeWidth={2.4} aria-hidden="true" />
                  <span>Square Box</span>
                </button>
                <button
                  type="button"
                  className={`ms-breath-shape-btn ${
                    breathShape === 'polygon' ? 'ms-breath-shape-btn--active' : ''
                  }`}
                  aria-pressed={breathShape === 'polygon'}
                  onClick={() => {
                    setBreathShape('polygon');
                    setBreathElapsedMs(0);
                  }}
                >
                  <Hexagon size={15} strokeWidth={2.4} aria-hidden="true" />
                  <span>Polygon</span>
                </button>
              </div>
              <span className="ms-breath-cycle-pill ms-tabular">Cycle {breathCycleNumber}</span>
            </div>

            <div className="ms-box-breath-visual">
              <svg
                className="ms-box-breath-svg"
                viewBox="0 0 220 220"
                role="img"
                aria-label={`${breathShape === 'square' ? 'Box breathing square' : 'Polygon breathing hexagon'}: ${activePhase.label}, ${phaseSecondsLeft} seconds`}
              >
                {/* Soft inner breathing polygon/square */}
                <g
                  style={{
                    transformOrigin: '110px 110px',
                    transform: `scale(${breathScale.toFixed(3)})`,
                  }}
                >
                  {breathShape === 'square' ? (
                    <rect
                      x="46"
                      y="46"
                      width="128"
                      height="128"
                      rx="24"
                      fill={activePhase.softBg}
                      stroke={activePhase.accent}
                      strokeWidth="2.5"
                      strokeOpacity="0.45"
                    />
                  ) : (
                    <polygon
                      points={buildPolygonPointsAttr(
                        HEXAGON_VERTICES.map(([x, y]) => [
                          110 + (x - 110) * 0.82,
                          110 + (y - 110) * 0.82,
                        ]),
                      )}
                      fill={activePhase.softBg}
                      stroke={activePhase.accent}
                      strokeWidth="2.5"
                      strokeOpacity="0.45"
                      strokeLinejoin="round"
                    />
                  )}
                </g>

                {/* Base track (exact same polygon path as progress stroke & traveling dot) */}
                <polygon
                  points={buildPolygonPointsAttr(vertices)}
                  fill="none"
                  stroke="var(--lp-border, #DCE4F5)"
                  strokeWidth="10"
                  strokeLinejoin="round"
                />

                {/* Animated colored box/polygon progress path */}
                <polygon
                  points={buildPolygonPointsAttr(vertices)}
                  fill="none"
                  stroke={activePhase.accent}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={perimeter}
                  strokeDashoffset={activeDashOffset}
                />

                {/* Corner milestone dots */}
                {vertices.map(([vx, vy], idx) => {
                  const cornerThreshold = idx / vertices.length;
                  const reached = cycleProgress >= cornerThreshold;
                  return (
                    <circle
                      key={idx}
                      cx={vx}
                      cy={vy}
                      r={reached ? 6.5 : 5}
                      fill={reached ? activePhase.accent : 'var(--lp-surface, #FFFFFF)'}
                      stroke={reached ? activePhase.accentDark : 'var(--lp-border-strong, #CBD5E1)'}
                      strokeWidth="2.5"
                    />
                  );
                })}

                {/* Glowing traveling tracer bead */}
                <g
                  transform={`translate(${tracerPoint.x.toFixed(1)}, ${tracerPoint.y.toFixed(1)})`}
                >
                  {!suppressMotion && (
                    <circle r="15" fill={activePhase.accent} fillOpacity="0.22" />
                  )}
                  <circle r="9.5" fill={activePhase.accent} stroke="#FFFFFF" strokeWidth="3" />
                </g>
              </svg>

              <div className="ms-box-breath-center" aria-live="polite">
                <span className="ms-box-breath-phase" style={{ color: activePhase.accentDark }}>
                  {activePhase.label}
                </span>
                <span
                  className="ms-box-breath-count ms-tabular"
                  style={{ color: activePhase.accentDark }}
                >
                  {phaseSecondsLeft}
                </span>
              </div>
            </div>

            <div className="ms-box-breath-steps" aria-label="Box breathing phases">
              {BOX_BREATH_PHASES.map((phase, idx) => {
                const isCurrent = idx === breathIndex;
                return (
                  <div
                    key={phase.id}
                    className={`ms-box-breath-step ${
                      isCurrent ? 'ms-box-breath-step--active' : ''
                    }`}
                    style={
                      isCurrent
                        ? ({
                            background: phase.softBg,
                            borderColor: phase.accent,
                            borderBottomColor: phase.accentDark,
                            color: phase.accentDark,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    <span
                      className="ms-box-breath-step-dot"
                      style={{ background: phase.accent }}
                      aria-hidden="true"
                    />
                    <span>{phase.shortLabel}</span>
                  </div>
                );
              })}
            </div>

            <p className="ms-calm-hint">
              {suppressMotion
                ? 'Calm reduced motion is active. Follow the 4-second box rhythm at your own pace.'
                : 'Trace each side gently: breathe in for 4, hold for 4, breathe out for 4, rest for 4.'}
            </p>
          </div>
        ) : activityTab === 'bubbles' ? (
          <div className="ms-bubbles-stage">
            <div className="ms-bubbles-progress-head">
              <span className="ms-bubbles-progress-label ms-tabular">
                {poppedCount === 16
                  ? 'All 16 popped! Nice work!'
                  : `${poppedCount} / 16 bubbles popped`}
              </span>
              <div
                className="ms-bubbles-progress-track"
                role="progressbar"
                aria-valuenow={poppedCount}
                aria-valuemin={0}
                aria-valuemax={16}
                aria-label="Bubbles popped"
              >
                <div className="ms-bubbles-progress-fill" style={{ width: `${poppedPct}%` }} />
              </div>
            </div>

            <div className="ms-bubble-tray">
              <div className="ms-bubble-grid" role="group" aria-label="Silent tactile bubble grid">
                {Array.from({ length: 16 }, (_, idx) => {
                  const popped = poppedBubbles.has(idx);
                  const rowTheme = BUBBLE_ROW_THEMES[Math.floor(idx / 4)] ?? 'sky';
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`ms-bubble-btn ms-bubble-btn--${rowTheme} ${
                        popped ? 'ms-bubble-btn--popped' : ''
                      }`}
                      aria-pressed={popped}
                      aria-label={`Bubble ${idx + 1}${popped ? ', popped' : ''}`}
                      onClick={() => toggleBubble(idx)}
                    >
                      {popped ? (
                        <Check size={22} strokeWidth={3} aria-hidden="true" />
                      ) : (
                        <span className="ms-bubble-shine" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="ms-duo-calm-action"
              onClick={() => setPoppedBubbles(new Set())}
              disabled={poppedCount === 0}
            >
              <RotateCcw size={15} strokeWidth={2.4} aria-hidden="true" />
              <span>Reset Bubbles</span>
            </button>
          </div>
        ) : (
          <div className={`ms-clicker-stage ms-clicker-stage--${clickerCategory}`}>
            <div className="ms-clicker-categories" role="group" aria-label="Clicker categories">
              <button
                type="button"
                className={`ms-clicker-cat-btn ms-clicker-cat-btn--animal ${
                  clickerCategory === 'animal' ? 'ms-clicker-cat-btn--active' : ''
                }`}
                aria-pressed={clickerCategory === 'animal'}
                onClick={() => handleSelectCategory('animal')}
              >
                <PawPrint size={15} strokeWidth={2.4} aria-hidden="true" />
                <span>Animals</span>
              </button>
              <button
                type="button"
                className={`ms-clicker-cat-btn ms-clicker-cat-btn--vehicle ${
                  clickerCategory === 'vehicle' ? 'ms-clicker-cat-btn--active' : ''
                }`}
                aria-pressed={clickerCategory === 'vehicle'}
                onClick={() => handleSelectCategory('vehicle')}
              >
                <Car size={15} strokeWidth={2.4} aria-hidden="true" />
                <span>Vehicles</span>
              </button>
              <button
                type="button"
                className={`ms-clicker-cat-btn ms-clicker-cat-btn--food ${
                  clickerCategory === 'food' ? 'ms-clicker-cat-btn--active' : ''
                }`}
                aria-pressed={clickerCategory === 'food'}
                onClick={() => handleSelectCategory('food')}
              >
                <Utensils size={15} strokeWidth={2.4} aria-hidden="true" />
                <span>Food</span>
              </button>
            </div>

            <div className="ms-clicker-picker" role="group" aria-label="Choose a character to tap">
              {categoryItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ms-clicker-choice ${
                    selectedItem.id === item.id ? 'ms-clicker-choice--active' : ''
                  }`}
                  aria-pressed={selectedItem.id === item.id}
                  onClick={() => setSelectedItemId(item.id)}
                >
                  <ClickerIllustration item={item} size={36} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="ms-clicker-center">
              <div className="ms-clicker-stats-row">
                <div
                  key={`counter-${tapCount}`}
                  className={`ms-clicker-counter ${
                    tapCount > 0 && !suppressClickerEffects ? 'ms-clicker-counter--pop' : ''
                  }`}
                  aria-live="polite"
                  data-testid="clicker-counter"
                >
                  <strong className="ms-tabular">{tapCount}</strong>
                  <span>{tapCount === 1 ? 'tap' : 'taps'}</span>
                </div>
                {clickerMilestone && (
                  <span className="ms-clicker-milestone">{clickerMilestone}</span>
                )}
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
                  className={`ms-clicker-pad ms-clicker-pad--${clickerCategory}`}
                  aria-label={`Tap ${selectedItem.label}. Current count ${tapCount}`}
                  onClick={handleClickerTap}
                >
                  <span
                    key={`bob-${tapCount}`}
                    className={`ms-clicker-avatar-bob ${
                      tapCount > 0 && !suppressClickerEffects ? 'ms-clicker-avatar-bob--active' : ''
                    }`}
                  >
                    <ClickerIllustration item={selectedItem} size={98} />
                  </span>
                </button>
              </div>

              <button
                type="button"
                className="ms-duo-calm-action"
                onClick={() => {
                  setTapCount(0);
                  setBursts([]);
                }}
                disabled={tapCount === 0}
              >
                <RotateCcw size={15} strokeWidth={2.4} aria-hidden="true" />
                <span>Reset Counter</span>
              </button>
            </div>
          </div>
        )}

        <div className="ms-calm-footer">
          <span className="ms-calm-elapsed">
            {secondsLeft === 0
              ? 'Countdown complete. Resume whenever you feel ready.'
              : `Break time: ${elapsedSeconds}s`}
          </span>
          <button
            type="button"
            className="ms-calm-resume-btn"
            onClick={() => onResume(Math.max(1, elapsedSeconds))}
          >
            Resume Learning
          </button>
        </div>
      </div>
    </div>
  );
}
