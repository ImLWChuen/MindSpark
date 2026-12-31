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

/** Backwards-compatible alias for StickerTierId. */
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

/** Backwards-compatible alias for STICKER_TIERS. */
export const STICKER_SERIES = STICKER_TIERS;

export const RADIANT_COMPLETION_STARS = 162;

export interface ProfileFrameDefinition {
  id: ProfileFrameId;
  label: string;
  description: string;
  requiredStars: number;
  requiresTop25?: boolean;
}

export const PROFILE_FRAMES: ProfileFrameDefinition[] = [
  {
    id: 'classic',
    label: 'Classic',
    description: 'Clean everyday profile ring',
    requiredStars: 0,
  },
  {
    id: 'bronze',
    label: 'Bronze Frame',
    description: 'Warm metallic bronze rim',
    requiredStars: 3,
  },
  {
    id: 'silver',
    label: 'Silver Crest',
    description: 'Polished sterling silver trim',
    requiredStars: 21,
  },
  {
    id: 'gold',
    label: 'Golden Crown',
    description: 'Gleaming golden frame with crown crest',
    requiredStars: 39,
  },
  {
    id: 'platinum',
    label: 'Platinum Frost',
    description: 'Faceted icy platinum border',
    requiredStars: 57,
  },
  {
    id: 'diamond',
    label: 'Diamond Prism',
    description: 'Brilliant sapphire-cyan crystal frame',
    requiredStars: 75,
  },
  {
    id: 'crimson',
    label: 'Crimson Royal',
    description: 'Ruby crimson ring with gold trim',
    requiredStars: 93,
  },
  {
    id: 'iridescent',
    label: 'Iridescent Prism',
    description: 'Shimmering pearl-violet holographic ring',
    requiredStars: 111,
  },
  {
    id: 'ascendant',
    label: 'Ascendant Wings',
    description: 'Emerald-violet winged prestige ring',
    requiredStars: 129,
  },
  {
    id: 'radiant',
    label: 'Radiant Halo',
    description: 'Prismatic opal-gold sunburst frame',
    requiredStars: 147,
  },
  {
    id: 'top25',
    label: 'Top 25 Champion',
    description: 'Radiant laurel frame with your Top 25 medal',
    requiredStars: RADIANT_COMPLETION_STARS,
    requiresTop25: true,
  },
];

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
  unlockType?: 'stars' | 'adl';
}

interface BaseStickerSeed {
  code: string;
  shortKey: string;
  name: string;
  shortName: string;
  category: 'ANIMALS' | 'SPACE' | 'NATURE' | 'VEHICLES';
  emoji: string;
  color: string;
  starterDescription: string;
}

const BASE_STICKER_SEEDS: BaseStickerSeed[] = [
  {
    code: 'DINO_BUDDY',
    shortKey: 'DINO',
    name: 'Friendly Dino',
    shortName: 'Dino',
    category: 'ANIMALS',
    emoji: '🦕',
    color: '#10B981',
    starterDescription: 'Earned your first 3 stars!',
  },
  {
    code: 'HAPPY_LION',
    shortKey: 'LION',
    name: 'Brave Lion',
    shortName: 'Lion',
    category: 'ANIMALS',
    emoji: '🦁',
    color: '#F59E0B',
    starterDescription: 'Collected 6 bright stars!',
  },
  {
    code: 'FIRE_TRUCK',
    shortKey: 'TRUCK',
    name: 'Super Fire Truck',
    shortName: 'Fire Truck',
    category: 'VEHICLES',
    emoji: '🚒',
    color: '#EF4444',
    starterDescription: 'Collected 9 bright stars!',
  },
  {
    code: 'SPACE_ROCKET',
    shortKey: 'ROCKET',
    name: 'Moon Rocket',
    shortName: 'Rocket',
    category: 'SPACE',
    emoji: '🚀',
    color: '#3B82F6',
    starterDescription: 'Collected 12 bright stars!',
  },
  {
    code: 'RAINBOW_STAR',
    shortKey: 'RAINBOW',
    name: 'Magic Rainbow',
    shortName: 'Rainbow',
    category: 'NATURE',
    emoji: '🌈',
    color: '#8B5CF6',
    starterDescription: 'Collected 15 bright stars!',
  },
  {
    code: 'OCEAN_DOLPHIN',
    shortKey: 'DOLPHIN',
    name: 'Clever Dolphin',
    shortName: 'Dolphin',
    category: 'ANIMALS',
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

/**
 * Data-driven 9-tier Sticker Catalog Configuration Table:
 * Bronze -> Silver -> Gold -> Platinum -> Diamond -> Crimson -> Iridescent -> Ascendant -> Radiant.
 */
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
      unlockType: 'stars' as const,
    };
  }),
);

const STICKER_BY_CODE = new Map<string, StickerDefinition>(
  STICKER_CATALOG.map((item) => [item.code, item]),
);

export function getStickerByCode(code: string | null | undefined): StickerDefinition | null {
  if (!code) return null;
  return STICKER_BY_CODE.get(code) ?? null;
}

export function getStickerTierMeta(tier: StickerTierId): StickerTierMeta {
  return STICKER_TIERS.find((t) => t.id === tier) ?? STICKER_TIERS[0];
}

export function getHighestUnlockedTier(totalStars: number): StickerTierId | null {
  let highest: StickerTierId | null = null;
  for (const tier of STICKER_TIERS) {
    if (totalStars >= tier.minStars) {
      highest = tier.id;
    }
  }
  return highest;
}

export function hasCompletedRadiant(totalStars: number, badges: string[] = []): boolean {
  if (totalStars >= RADIANT_COMPLETION_STARS) return true;
  const radiantCodes = STICKER_CATALOG.filter((s) => s.tier === 'radiant').map((s) => s.code);
  return radiantCodes.length > 0 && radiantCodes.every((code) => badges.includes(code));
}

export function isProfileFrameUnlocked(
  frameId: ProfileFrameId,
  totalStars: number,
  top25Rank?: number | null,
): boolean {
  const def = PROFILE_FRAMES.find((f) => f.id === frameId);
  if (!def) return false;
  if (def.requiresTop25) {
    return totalStars >= RADIANT_COMPLETION_STARS && Boolean(top25Rank && top25Rank <= 25);
  }
  return totalStars >= def.requiredStars;
}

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
