import { useEffect, useRef, useState } from 'react';
import type { DevelopmentalTier } from '@shared/models/index.js';
import { CartoonArt, Confetti, SparkBuddy, type MotifKey } from './artwork/index.js';
import './PraisePopup.css';

export type PraiseCharacter =
  'sparky' | Extract<MotifKey, 'frog' | 'rabbit' | 'cat' | 'dog' | 'duck' | 'star'>;

export const PRAISE_CHARACTERS: readonly PraiseCharacter[] = [
  'sparky',
  'frog',
  'rabbit',
  'cat',
  'duck',
  'dog',
  'star',
];

const MIN_VISIBLE_MS = 2600;
const MAX_VISIBLE_MS = 8000;

export interface PraisePopupProps {
  line: string;
  character: PraiseCharacter;
  tier: DevelopmentalTier;
  reduceMotion: boolean;
  /** Stays up until the praise has been spoken */
  isSpeaking: boolean;
  onClose: () => void;
}

/** A cartoon friend jumps for joy after a correct answer, then gets out of the way. */
export function PraisePopup({
  line,
  character,
  tier,
  reduceMotion,
  isSpeaking,
  onClose,
}: PraisePopupProps) {
  const [minTimePassed, setMinTimePassed] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinTimePassed(true), MIN_VISIBLE_MS);
    const maxTimer = window.setTimeout(() => onCloseRef.current(), MAX_VISIBLE_MS);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (minTimePassed && !isSpeaking) onCloseRef.current();
  }, [minTimePassed, isSpeaking]);

  return (
    <div
      className="lp-praise"
      data-testid="praise-popup"
      data-character={character}
      data-reduce-motion={reduceMotion ? 'true' : 'false'}
      onClick={onClose}
    >
      <Confetti pieces={tier === 'TEEN' ? 14 : 34} />
      <div className="lp-praise-card">
        <span className="lp-praise-character lp-jump" aria-hidden="true">
          {tier === 'TEEN' ? (
            <CartoonArt motif="star" size={150} />
          ) : character === 'sparky' ? (
            <SparkBuddy pose="cheer" size={230} />
          ) : (
            <CartoonArt motif={character} size={210} />
          )}
        </span>
        <span className="lp-praise-shadow" aria-hidden="true" />
        <p role="status" className="lp-praise-line">
          {line}
        </p>
      </div>
    </div>
  );
}
