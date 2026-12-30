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
}) => {
  const sharedClassName = `brave-lion-btn ${reduceMotion ? 'lion-static' : `lion-${mood}`} ${className}`;
  const image = (
    <img
      src="/assets/buddies/brave-lion.webp?v=2"
      alt="Brave Lion"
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
        aria-label="Brave Lion learning buddy"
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
      aria-label="Brave Lion learning buddy"
    >
      {image}
    </button>
  );
};
