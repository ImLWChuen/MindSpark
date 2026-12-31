export type StickerTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'crimson'
  | 'iridescent'
  | 'ascendant'
  | 'radiant';

export type StickerSeriesId = StickerTierId;
export type ProfileFrameId = 'classic' | StickerTierId | 'top25';

export interface StickerTierMeta {
  id: StickerTierId;
  label: string;
  shortLabel: string;
  subtitle: string;
  minStars: number;
  maxStars: number;
  accentColor: string;
  secondaryColor: string;
  unlockHint: string;
}

export const STICKER_TIERS: StickerTierMeta[] = [
  {
    id: 'bronze',
    label: 'Bronze',
    shortLabel: 'Bronze',
    subtitle: '3–18 ⭐',
    minStars: 3,
    maxStars: 18,
    accentColor: '#B45309',
    secondaryColor: '#F59E0B',
    unlockHint: 'Complete activities to collect bright stars!',
  },
  {
    id: 'silver',
    label: 'Silver',
    shortLabel: 'Silver',
    subtitle: '21–36 ⭐',
    minStars: 21,
    maxStars: 36,
    accentColor: '#64748B',
    secondaryColor: '#CBD5E1',
    unlockHint: 'Finish all 6 Bronze stickers to unlock Silver!',
  },
  {
    id: 'gold',
    label: 'Gold',
    shortLabel: 'Gold',
    subtitle: '39–54 ⭐',
    minStars: 39,
    maxStars: 54,
    accentColor: '#D97706',
    secondaryColor: '#FACC15',
    unlockHint: 'Finish Silver to unlock the gleaming Gold Tier!',
  },
  {
    id: 'platinum',
    label: 'Platinum',
    shortLabel: 'Platinum',
    subtitle: '57–72 ⭐',
    minStars: 57,
    maxStars: 72,
    accentColor: '#0284C7',
    secondaryColor: '#BAE6FD',
    unlockHint: 'Finish Gold to unlock crystalline Platinum!',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    shortLabel: 'Diamond',
    subtitle: '75–90 ⭐',
    minStars: 75,
    maxStars: 90,
    accentColor: '#2563EB',
    secondaryColor: '#38BDF8',
    unlockHint: 'Finish Platinum to unlock brilliant Diamond!',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    shortLabel: 'Crimson',
    subtitle: '93–108 ⭐',
    minStars: 93,
    maxStars: 108,
    accentColor: '#DC2626',
    secondaryColor: '#F59E0B',
    unlockHint: 'Finish Diamond to unlock royal Crimson!',
  },
  {
    id: 'iridescent',
    label: 'Iridescent',
    shortLabel: 'Iridescent',
    subtitle: '111–126 ⭐',
    minStars: 111,
    maxStars: 126,
    accentColor: '#A855F7',
    secondaryColor: '#38BDF8',
    unlockHint: 'Finish Crimson to shimmer in Iridescent!',
  },
  {
    id: 'ascendant',
    label: 'Ascendant',
    shortLabel: 'Ascendant',
    subtitle: '129–144 ⭐',
    minStars: 129,
    maxStars: 144,
    accentColor: '#10B981',
    secondaryColor: '#8B5CF6',
    unlockHint: 'Finish Iridescent to rise into Ascendant!',
  },
  {
    id: 'radiant',
    label: 'Radiant',
    shortLabel: 'Radiant',
    subtitle: '147–162 ⭐',
    minStars: 147,
    maxStars: 162,
    accentColor: '#EC4899',
    secondaryColor: '#F59E0B',
    unlockHint: 'Finish Ascendant to shine in Radiant & unlock Top 25!',
  },
];

export const STICKER_SERIES = STICKER_TIERS;
export const RADIANT_COMPLETION_STARS = 162;

export interface StickerDefinition {
  code: string;
  baseCode: string;
  name: string;
  category: 'ANIMALS' | 'SPACE' | 'NATURE' | 'VEHICLES';
  tier: StickerTierId;
  series: StickerTierId;
  requiredStars: number;
  emoji: string;
  color: string;
  description: string;
}

const BASE_STICKER_SEEDS = [
  {
    code: 'DINO_BUDDY',
    shortKey: 'DINO',
    name: 'Friendly Dino',
    shortName: 'Dino',
    category: 'ANIMALS' as const,
    emoji: '🦕',
    color: '#10B981',
    starterDescription: 'Earned your first 3 stars!',
  },
  {
    code: 'HAPPY_LION',
    shortKey: 'LION',
    name: 'Brave Lion',
    shortName: 'Lion',
    category: 'ANIMALS' as const,
    emoji: '🦁',
    color: '#F59E0B',
    starterDescription: 'Collected 6 bright stars!',
  },
  {
    code: 'FIRE_TRUCK',
    shortKey: 'TRUCK',
    name: 'Super Fire Truck',
    shortName: 'Fire Truck',
    category: 'VEHICLES' as const,
    emoji: '🚒',
    color: '#EF4444',
    starterDescription: 'Collected 9 bright stars!',
  },
  {
    code: 'SPACE_ROCKET',
    shortKey: 'ROCKET',
    name: 'Moon Rocket',
    shortName: 'Rocket',
    category: 'SPACE' as const,
    emoji: '🚀',
    color: '#3B82F6',
    starterDescription: 'Collected 12 bright stars!',
  },
  {
    code: 'RAINBOW_STAR',
    shortKey: 'RAINBOW',
    name: 'Magic Rainbow',
    shortName: 'Rainbow',
    category: 'NATURE' as const,
    emoji: '🌈',
    color: '#8B5CF6',
    starterDescription: 'Collected 15 bright stars!',
  },
  {
    code: 'OCEAN_DOLPHIN',
    shortKey: 'DOLPHIN',
    name: 'Clever Dolphin',
    shortName: 'Dolphin',
    category: 'ANIMALS' as const,
    emoji: '🐬',
    color: '#06B6D4',
    starterDescription: 'Mastered 18 bright stars!',
  },
];

const TIER_CODE_PREFIX: Record<StickerTierId, string> = {
  bronze: '',
  silver: 'SILVER_',
  gold: 'GOLD_',
  platinum: 'PLATINUM_',
  diamond: 'DIAMOND_',
  crimson: 'CRIMSON_',
  iridescent: 'IRIDESCENT_',
  ascendant: 'ASCENDANT_',
  radiant: 'RADIANT_',
};

const TIER_NAME_PREFIX: Record<StickerTierId, string> = {
  bronze: '',
  silver: 'Silver ',
  gold: 'Golden ',
  platinum: 'Platinum ',
  diamond: 'Diamond ',
  crimson: 'Crimson ',
  iridescent: 'Iridescent ',
  ascendant: 'Ascendant ',
  radiant: 'Radiant ',
};

export const STARS_PER_STICKER = 3;

export const STICKER_CATALOG: StickerDefinition[] = STICKER_TIERS.flatMap((tierMeta, tierIdx) =>
  BASE_STICKER_SEEDS.map((seed, seedIdx) => {
    const requiredStars = (tierIdx * BASE_STICKER_SEEDS.length + seedIdx + 1) * STARS_PER_STICKER;
    const isBronze = tierMeta.id === 'bronze';
    const code = isBronze ? seed.code : `${TIER_CODE_PREFIX[tierMeta.id]}${seed.shortKey}`;
    const name = isBronze ? seed.name : `${TIER_NAME_PREFIX[tierMeta.id]}${seed.shortName}`;
    return {
      code,
      baseCode: seed.code,
      name,
      category: seed.category,
      tier: tierMeta.id,
      series: tierMeta.id,
      requiredStars,
      emoji: seed.emoji,
      color: seed.color,
      description: isBronze
        ? seed.starterDescription
        : `${tierMeta.label} sticker unlocked at ${requiredStars} stars!`,
    };
  }),
);

export function getUnlockedStickers(totalStars: number): StickerDefinition[] {
  return STICKER_CATALOG.filter((s) => totalStars >= s.requiredStars);
}

export function getNextStickerTarget(totalStars: number): {
  nextSticker: StickerDefinition | null;
  starsNeeded: number;
  progressInCurrentCycle: number;
} {
  const next = STICKER_CATALOG.find((s) => totalStars < s.requiredStars) ?? null;
  const starsNeeded = next ? next.requiredStars - totalStars : 0;
  const progressInCurrentCycle = totalStars % STARS_PER_STICKER;
  return { nextSticker: next, starsNeeded, progressInCurrentCycle };
}

export interface RadiantLeaderboardEntry {
  rank: number;
  studentId: string;
  displayName: string;
  avatarColor: string;
  avatarEmoji?: string;
  totalStars: number;
  totalPoints: number;
  isCurrentLearner: boolean;
}

export interface RadiantLeaderboardResponse {
  unlocked: boolean;
  radiantRequiredStars: number;
  currentLearnerRank: number | null;
  currentLearnerPoints: number;
  currentLearnerStars: number;
  entries: RadiantLeaderboardEntry[];
}
