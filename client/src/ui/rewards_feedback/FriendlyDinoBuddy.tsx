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
}) => {
  const sharedClassName = `brave-lion-btn ${reduceMotion ? 'lion-static' : `lion-${mood}`} ${className}`;
  const image = (
    <img
      src="/assets/buddies/friendly-dino.webp?v=2"
      alt="Friendly Dino"
      width={size}
      height={size}
      draggable={false}
    />
  );

  if (!onClick) {
    return (
      <div
        className={sharedClassName}
        style={{ width: size, height: size, cursor: 'default' }}
        aria-label="Friendly Dino learning buddy"
      >
        {image}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={sharedClassName}
      style={{ width: size, height: size }}
      aria-label="Friendly Dino learning buddy"
    >
      {image}
    </button>
  );
};
