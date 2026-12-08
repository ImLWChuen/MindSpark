export interface StickerDefinition {
    code: string;
    name: string;
    category: 'ANIMALS' | 'SPACE' | 'NATURE' | 'VEHICLES';
    requiredStars: number;
    emoji: string;
    color: string;
    description: string;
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
    },
    {
        code: 'HAPPY_LION',
        name: 'Brave Lion',
        category: 'ANIMALS',
        requiredStars: 6,
        emoji: '🦁',
        color: '#F59E0B',
        description: 'Collected 6 bright stars!',
    },
    {
        code: 'FIRE_TRUCK',
        name: 'Super Fire Truck',
        category: 'VEHICLES',
        requiredStars: 9,
        emoji: '🚒',
        color: '#EF4444',
        description: 'Collected 9 bright stars!',
    },
    {
        code: 'SPACE_ROCKET',
        name: 'Moon Rocket',
        category: 'SPACE',
        requiredStars: 12,
        emoji: '🚀',
        color: '#3B82F6',
        description: 'Collected 12 bright stars!',
    },
    {
        code: 'RAINBOW_STAR',
        name: 'Magic Rainbow',
        category: 'NATURE',
        requiredStars: 15,
        emoji: '🌈',
        color: '#8B5CF6',
        description: 'Collected 15 bright stars!',
    },
    {
        code: 'OCEAN_DOLPHIN',
        name: 'Clever Dolphin',
        category: 'ANIMALS',
        requiredStars: 18,
        emoji: '🐬',
        color: '#06B6D4',
        description: 'Mastered 18 bright stars!',
    },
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