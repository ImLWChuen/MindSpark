import React from 'react';
import './BraveLionBuddy.css';
import type { BuddyMood } from './BraveLionBuddy.js';
interface Props {
  mood?: BuddyMood;
  size?: number;
  reduceMotion?: boolean;
  onClick?: () => void;
  className?: string;
}
export const FriendlyDinoBuddy: React.FC<Props> = ({
  mood = 'idle',
  size = 96,
  reduceMotion = false,
  onClick,
  className = '',
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`brave-lion-btn ${reduceMotion ? 'lion-static' : `lion-${mood}`} ${className}`}
    style={{ width: size, height: size }}
    aria-label="Friendly Dino learning buddy"
  >
    <img
      src="/assets/buddies/friendly-dino.png"
      alt="Friendly Dino"
      width={size}
      height={size}
      draggable={false}
    />
  </button>
);
