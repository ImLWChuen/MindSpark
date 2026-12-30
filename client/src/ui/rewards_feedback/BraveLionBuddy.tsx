import React from 'react';
import './BraveLionBuddy.css';
export type BuddyMood = 'idle' | 'happy' | 'calm';
interface BraveLionBuddyProps {
  mood?: BuddyMood;
  size?: number;
  reduceMotion?: boolean;
  onClick?: () => void;
  className?: string;
}
export const BraveLionBuddy: React.FC<BraveLionBuddyProps> = ({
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
    aria-label="Brave Lion learning buddy"
  >
    <img
      src="/assets/buddies/brave-lion.png"
      alt="Brave Lion"
      width={size}
      height={size}
      draggable={false}
    />
  </button>
);
