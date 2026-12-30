import {
  resolveActivityLearningStage,
  type Activity,
  type ActivityType,
} from '@shared/models/index.js';
import { CartoonArt, type MotifKey } from './CartoonArtwork.js';
import { motifsFromSymbols } from './VisualCueArtwork.js';

type Trio = [MotifKey, MotifKey, MotifKey];

/** Centre picture first, then left and right. */
const TRIO_BY_CODE: Record<string, Trio> = {
  'LIT-01': ['cat', 'apple', 'ball'],
  'LIT-02': ['run', 'cup', 'bed'],
  'NUM-01': ['star', 'heart', 'apple'],
  'NUM-02': ['apple', 'star', 'cookie'],
  'VIS-01': ['circle', 'square', 'triangle'],
  'VIS-02': ['happy', 'sad', 'surprised'],
  'EY-LIT-01': ['duck', 'moon', 'bus'],
  'EY-VIS-01': ['frog', 'strawberry', 'lemon'],
  'EY-NUM-01': ['duck', 'flower', 'ball'],
  'EY-NUM-02': ['banana', 'apple', 'star'],
  'EY-LIFE-01': ['soap', 'toothbrush', 'towel'],
  'EY-SEL-01': ['happy', 'calm', 'sad'],
  'EY-COM-01': ['help', 'water', 'cookie'],
  'EY-CAT-01': ['rabbit', 'orange', 'car'],
  'PRI-LIT-01': ['fish', 'tree', 'moon'],
  'PRI-LIT-02': ['book', 'rain', 'shoe'],
  'PRI-LIT-03': ['pencil', 'dog', 'book'],
  'PRI-NUM-01': ['pencil', 'star', 'cookie'],
  'PRI-NUM-02': ['clock', 'money', 'coin'],
  'PRI-NUM-03': ['watermelon', 'ruler', 'bottle'],
  'PRI-EF-01': ['bag', 'pencil', 'book'],
  'PRI-SEL-01': ['kind', 'crayon', 'happy'],
  'SEC-LIT-01': ['book', 'door', 'bottle'],
  'SEC-NUM-01': ['money', 'coin', 'bag'],
  'SEC-EF-01': ['clock', 'book', 'bus'],
  'SEC-COM-01': ['bus', 'walk', 'clock'],
  'SEC-DIG-01': ['laptop', 'shield', 'headphones'],
  'SEC-SEL-01': ['kind', 'headphones', 'laptop'],
  'SEC-VOC-01': ['check', 'soap', 'bag'],
  'SEC-LIFE-01': ['laundry', 'shirt', 'plate'],
};

const TRIO_BY_TYPE: Record<ActivityType, Trio> = {
  LITERACY: ['book', 'apple', 'cat'],
  NUMERACY: ['star', 'apple', 'duck'],
  VISUAL_MATCHING: ['happy', 'circle', 'square'],
};

interface Scene {
  sky: string;
  glow: string;
  far: string;
  near: string;
}

const SCENES: Record<ActivityType, Scene> = {
  LITERACY: { sky: '#BDE6FF', glow: '#E2F5FF', far: '#9FE0B0', near: '#6FCF8A' },
  NUMERACY: { sky: '#FFE6A8', glow: '#FFF3D1', far: '#FFC58A', near: '#FFA96B' },
  VISUAL_MATCHING: { sky: '#DCCBFF', glow: '#EFE6FF', far: '#FFC0DA', near: '#FF9EC4' },
};

function resolveTrio(activity: Pick<Activity, 'code' | 'type' | 'questionsByDifficulty'>): Trio {
  const byCode = TRIO_BY_CODE[activity.code.trim().toUpperCase()];
  if (byCode) return byCode;
  // Educator-added question sets: build the scene from their own answer pictures
  const symbols = Object.values(activity.questionsByDifficulty ?? {}).flatMap((questions) =>
    (questions ?? []).flatMap((q) => q.options.flatMap((o) => o.visualSymbol ?? [])),
  );
  const fallback = TRIO_BY_TYPE[activity.type];
  const motifs = [...motifsFromSymbols(symbols, 3), ...fallback].filter(
    (motif, idx, all) => all.indexOf(motif) === idx,
  );
  return [motifs[0], motifs[1], motifs[2]];
}

export interface ActivityCoverArtProps {
  activity: Pick<
    Activity,
    'code' | 'type' | 'title' | 'questionsByDifficulty' | 'learningStage' | 'recommendedTier'
  >;
  className?: string;
  /** Leave the picture out of the accessibility tree when the title is right beside it. */
  decorative?: boolean;
  /** Banner framing for wide, short spaces, so the characters are never cropped. */
  wide?: boolean;
}

/** Cartoon scene for an activity, drawn from the same pictures the learner will meet inside. */
export function ActivityCoverArt({
  activity,
  className,
  decorative,
  wide = false,
}: ActivityCoverArtProps) {
  const [centre, left, right] = resolveTrio(activity);
  const scene = SCENES[activity.type];
  const isTeen = resolveActivityLearningStage(activity) === 'SECONDARY';

  return (
    <svg
      className={className}
      viewBox={wide ? '-160 28 640 140' : '0 0 320 180'}
      preserveAspectRatio="xMidYMid slice"
      data-artwork="activity-cover"
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': `${activity.title} picture` })}
    >
      <rect x="-400" width="1120" height="180" fill={scene.sky} />
      <circle cx="160" cy="92" r="96" fill={scene.glow} />
      {isTeen ? (
        <path d="M-400 140H720V180H-400Z" fill={scene.near} />
      ) : (
        <>
          <g fill="#FFFFFF" opacity="0.9">
            <path d="M26 44C16 44 14 31 24 29C25 18 41 16 45 26C56 23 61 38 51 44Z" />
            <path d="M268 36C259 36 257 25 266 23C267 14 281 12 284 21C294 18 298 32 289 36Z" />
          </g>
          <path
            d="M-400 180V132C-300 98 -120 98 0 132C40 100 92 104 138 130C190 100 262 98 320 134C440 98 620 98 720 134V180Z"
            fill={scene.far}
          />
          <path
            d="M-400 180V150C-280 136 -120 138 0 158C70 132 128 142 176 156C226 138 280 140 320 154C440 136 620 138 720 154V180Z"
            fill={scene.near}
          />
        </>
      )}
      <CartoonArt motif={left} size={76} x={26} y={78} />
      <CartoonArt motif={right} size={76} x={218} y={78} />
      <CartoonArt motif={centre} size={112} x={104} y={36} />
    </svg>
  );
}
