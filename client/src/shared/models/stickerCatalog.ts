export type StickerSeriesId = 'starter' | 'golden';

export interface StickerSeriesMeta {
  id: StickerSeriesId;
  label: string;
  subtitle: string;
  unlockHint: string;
}

export const STICKER_SERIES: StickerSeriesMeta[] = [
  {
    id: 'starter',
    label: 'Starter Friends',
    subtitle: '3–18 ⭐',
    unlockHint: 'Complete activities to collect bright stars!',
  },
  {
    id: 'golden',
    label: 'Golden Tier',
    subtitle: '21–36 ⭐',
    unlockHint: 'Collect all 6 Starter Friends to unlock Golden Sparkle!',
  },
];

export interface StickerDefinition {
  code: string;
  name: string;
  category: 'ANIMALS' | 'SPACE' | 'NATURE' | 'VEHICLES';
  series?: StickerSeriesId;
  requiredStars: number;
  emoji: string;
  color: string;
  description: string;
  unlockType?: 'stars' | 'adl';
}

/**
 * Sticker Catalog Configuration Table:
 * To add any new themed stickers in the future, simply append an object to this array
 * without modifying business logic or UI code (demonstrates Modularity / Extensibility).
 */
export const STICKER_CATALOG: StickerDefinition[] = [
  {
    code: 'DINO_BUDDY',
    name: 'Friendly Dino',
    category: 'ANIMALS',
    requiredStars: 3,
    emoji: '🦕',
    color: '#10B981',
    description: 'Earned your first 3 stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  {
    code: 'HAPPY_LION',
    name: 'Brave Lion',
    category: 'ANIMALS',
    requiredStars: 6,
    emoji: '🦁',
    color: '#F59E0B',
    description: 'Collected 6 bright stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  {
    code: 'FIRE_TRUCK',
    name: 'Super Fire Truck',
    category: 'VEHICLES',
    requiredStars: 9,
    emoji: '🚒',
    color: '#EF4444',
    description: 'Collected 9 bright stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  {
    code: 'SPACE_ROCKET',
    name: 'Moon Rocket',
    category: 'SPACE',
    requiredStars: 12,
    emoji: '🚀',
    color: '#3B82F6',
    description: 'Collected 12 bright stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  {
    code: 'RAINBOW_STAR',
    name: 'Magic Rainbow',
    category: 'NATURE',
    requiredStars: 15,
    emoji: '🌈',
    color: '#8B5CF6',
    description: 'Collected 15 bright stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  {
    code: 'OCEAN_DOLPHIN',
    name: 'Clever Dolphin',
    category: 'ANIMALS',
    requiredStars: 18,
    emoji: '🐬',
    color: '#06B6D4',
    description: 'Mastered 18 bright stars!',
    series: 'starter',
    unlockType: 'stars',
  },
  ...[
    ['GOLD_DINO', 'Golden Dino', '🦕', '#10B981', 21],
    ['GOLD_LION', 'Golden Lion', '🦁', '#F59E0B', 24],
    ['GOLD_TRUCK', 'Golden Fire Truck', '🚒', '#EF4444', 27],
    ['GOLD_ROCKET', 'Golden Rocket', '🚀', '#3B82F6', 30],
    ['GOLD_RAINBOW', 'Golden Rainbow', '🌈', '#8B5CF6', 33],
    ['GOLD_DOLPHIN', 'Golden Dolphin', '🐬', '#06B6D4', 36],
  ].map(([code, name, emoji, color, stars]) => ({
    code: String(code),
    name: String(name),
    category: 'ANIMALS' as const,
    series: 'golden' as const,
    requiredStars: Number(stars),
    emoji: String(emoji),
    color: String(color),
    description: `Collect ${stars} stars to unlock!`,
    unlockType: 'stars' as const,
  })),
];

export const STARS_PER_STICKER = 3;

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
