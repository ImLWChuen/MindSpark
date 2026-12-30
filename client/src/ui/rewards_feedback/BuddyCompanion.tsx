import React from 'react';
import { BraveLionBuddy, type BuddyMood } from './BraveLionBuddy.js';
import { FriendlyDinoBuddy } from './FriendlyDinoBuddy.js';
export const COMPANION_STICKER_CODES = ['DINO_BUDDY', 'HAPPY_LION'] as const;
interface Props {
  favoriteBuddyCode?: string | null;
  unlockedStickerCodes: string[];
  mood?: BuddyMood;
  size?: number;
  reduceMotion?: boolean;
  onClick?: () => void;
  className?: string;
}
export const BuddyCompanion: React.FC<Props> = ({
  favoriteBuddyCode,
  unlockedStickerCodes,
  mood = 'idle',
  size = 84,
  reduceMotion = false,
  onClick,
  className,
}) => {
  if (!favoriteBuddyCode || !unlockedStickerCodes.includes(favoriteBuddyCode)) return null;
  if (favoriteBuddyCode === 'DINO_BUDDY')
    return (
      <FriendlyDinoBuddy
        mood={mood}
        size={size}
        reduceMotion={reduceMotion}
        onClick={onClick}
        className={className}
      />
    );
  if (favoriteBuddyCode === 'HAPPY_LION')
    return (
      <BraveLionBuddy
        mood={mood}
        size={size}
        reduceMotion={reduceMotion}
        onClick={onClick}
        className={className}
      />
    );
  return null;
};
