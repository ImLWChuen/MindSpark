import type { ReactNode } from 'react';
import type { ActivityType, DevelopmentalTier } from '@shared/models/index.js';
import { CartoonArt, type MotifKey } from './CartoonArtwork.js';

interface MotifSpec {
  motif: MotifKey;
  /** Shapes keep the exact colour of their symbol because colour is often the question. */
  color?: string;
  /** Draws smaller inside the same box, for big/small size patterns. */
  scale?: number;
}

const RED = '#EF3E46';
const BLUE = '#2F7BFF';
const GREEN = '#35B45A';
const YELLOW = '#FFD23F';

/** Keys omit the U+FE0F variation selector; look symbols up through `lookupSymbol`. */
const SYMBOL_TO_MOTIF: Record<string, MotifSpec> = {
  '🍎': { motif: 'apple' },
  '🍌': { motif: 'banana' },
  '🍓': { motif: 'strawberry' },
  '🍋': { motif: 'lemon' },
  '🍊': { motif: 'orange' },
  '🍇': { motif: 'grapes' },
  '🍉': { motif: 'watermelon' },
  '🥭': { motif: 'mango' },
  '🍆': { motif: 'brinjal' },
  '🍅': { motif: 'tomato' },
  '🍪': { motif: 'cookie' },
  '🍰': { motif: 'cake' },
  '🍽': { motif: 'plate' },
  '🥣': { motif: 'bowl' },
  '🥤': { motif: 'cup' },
  '💧': { motif: 'water' },
  '🧴': { motif: 'bottle' },
  '⚽': { motif: 'ball' },
  '🐱': { motif: 'cat' },
  '🐶': { motif: 'dog' },
  '🦆': { motif: 'duck' },
  '🐟': { motif: 'fish' },
  '🐸': { motif: 'frog' },
  '🐦': { motif: 'bird' },
  '🐇': { motif: 'rabbit' },
  '🐰': { motif: 'rabbit' },
  '🐳': { motif: 'whale' },
  '🐾': { motif: 'paw' },
  '🧢': { motif: 'hat' },
  '👟': { motif: 'shoe' },
  '🧦': { motif: 'socks' },
  '👕': { motif: 'shirt' },
  '🧥': { motif: 'jacket' },
  '👖': { motif: 'pants' },
  '🪑': { motif: 'chair' },
  '🛏': { motif: 'bed' },
  '🛋': { motif: 'sofa' },
  '🚪': { motif: 'door' },
  '🪥': { motif: 'toothbrush' },
  '😁': { motif: 'teeth' },
  '🧼': { motif: 'soap' },
  '🤲': { motif: 'hands' },
  '🧻': { motif: 'towel' },
  '🥄': { motif: 'spoon' },
  '🧺': { motif: 'laundry' },
  '🎒': { motif: 'bag' },
  '☂': { motif: 'umbrella' },
  '📖': { motif: 'book' },
  '📘': { motif: 'book' },
  '📚': { motif: 'book' },
  '📓': { motif: 'book' },
  '✏': { motif: 'pencil' },
  '🖍': { motif: 'crayon' },
  '🖌': { motif: 'brush' },
  '🧽': { motif: 'sponge' },
  '💻': { motif: 'laptop' },
  '🎧': { motif: 'headphones' },
  '🔊': { motif: 'speaker' },
  '📢': { motif: 'megaphone' },
  '🥁': { motif: 'drum' },
  '🧩': { motif: 'puzzle' },
  '🎲': { motif: 'dice' },
  '📏': { motif: 'ruler' },
  '🕙': { motif: 'clock' },
  '💵': { motif: 'money' },
  '🪙': { motif: 'coin' },
  '🔒': { motif: 'shield' },
  '🔐': { motif: 'shield' },
  '🚗': { motif: 'car' },
  '🚌': { motif: 'bus' },
  '🚲': { motif: 'bike' },
  '🚆': { motif: 'train' },
  '☀': { motif: 'sun' },
  '🌙': { motif: 'moon' },
  '⭐': { motif: 'star' },
  '💙': { motif: 'heart' },
  '🌸': { motif: 'flower' },
  '🌳': { motif: 'tree' },
  '🍃': { motif: 'leaf' },
  '🌧': { motif: 'rain' },
  '☁': { motif: 'cloud' },
  '🧊': { motif: 'ice' },
  '🪨': { motif: 'rock' },
  '🪶': { motif: 'feather' },
  '🌬': { motif: 'wind' },
  '💨': { motif: 'wind' },
  '🫧': { motif: 'bubbles' },
  '🔵': { motif: 'circle', color: BLUE },
  '🟢': { motif: 'circle', color: GREEN },
  '🟥': { motif: 'square', color: RED },
  '🟨': { motif: 'square', color: YELLOW },
  '🟩': { motif: 'square', color: GREEN },
  '🔺': { motif: 'triangle', color: RED },
  '🔷': { motif: 'diamond', color: BLUE },
  '🔹': { motif: 'diamond', color: BLUE, scale: 0.55 },
  '😊': { motif: 'happy' },
  '😢': { motif: 'sad' },
  '😌': { motif: 'calm' },
  '😴': { motif: 'tired' },
  '😮': { motif: 'surprised' },
  '😠': { motif: 'angry' },
  '🙋': { motif: 'help' },
  '🤝': { motif: 'kind' },
  '🙏': { motif: 'please' },
  '👋': { motif: 'wave' },
  '⏸': { motif: 'break' },
  '✅': { motif: 'check' },
  '🏃': { motif: 'run' },
  '🚶': { motif: 'walk' },
};

/** Whole words only, so "Cardboard" is not a car and "Choice" is not ice. */
const LABEL_WORDS: Array<[RegExp, MotifKey]> = (
  [
    ['watermelon', 'watermelon'],
    ['strawberr(?:y|ies)', 'strawberry'],
    ['apples?', 'apple'],
    ['bananas?', 'banana'],
    ['lemons?', 'lemon'],
    ['oranges?', 'orange'],
    ['grapes?', 'grapes'],
    ['mango(?:es)?', 'mango'],
    ['brinjals?', 'brinjal'],
    ['tomato(?:es)?', 'tomato'],
    ['cakes?', 'cake'],
    ['balls?', 'ball'],
    ['rabbits?', 'rabbit'],
    ['cats?', 'cat'],
    ['dogs?', 'dog'],
    ['ducks?', 'duck'],
    ['fish', 'fish'],
    ['frogs?', 'frog'],
    ['birds?', 'bird'],
    ['whales?', 'whale'],
    ['(?:note)?books?', 'book'],
    ['hats?|caps?', 'hat'],
    ['cups?|drinks?', 'cup'],
    ['water', 'water'],
    ['chairs?', 'chair'],
    ['shoes?', 'shoe'],
    ['socks?', 'socks'],
    ['pyjamas?|jerseys?|shirts?', 'shirt'],
    ['toothbrush', 'toothbrush'],
    ['soap', 'soap'],
    ['towels?', 'towel'],
    ['pencils?', 'pencil'],
    ['crayons?|markers?', 'crayon'],
    ['bus(?:es)?', 'bus'],
    ['bikes?', 'bike'],
    ['trains?', 'train'],
    ['cars?', 'car'],
    ['moon', 'moon'],
    ['sun', 'sun'],
    ['stars?', 'star'],
    ['hearts?', 'heart'],
    ['flowers?', 'flower'],
    ['trees?', 'tree'],
    ['lea(?:f|ves)', 'leaf'],
    ['rain', 'rain'],
    ['clouds?', 'cloud'],
    ['ice', 'ice'],
    ['circles?', 'circle'],
    ['squares?', 'square'],
    ['triangles?', 'triangle'],
    ['diamonds?', 'diamond'],
  ] as Array<[string, MotifKey]>
).map(([pattern, motif]) => [new RegExp(`\\b(?:${pattern})\\b`, 'i'), motif]);

function lookupSymbol(symbol: string): MotifSpec | null {
  return SYMBOL_TO_MOTIF[symbol.replace(/\uFE0F/g, '').trim()] ?? null;
}

const PICTOGRAPH =
  /\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu;

export type VisualPiece =
  | { kind: 'art'; symbol: string; spec: MotifSpec }
  | { kind: 'emoji'; symbol: string }
  | { kind: 'mystery' }
  | { kind: 'text'; text: string };

/**
 * Splits a cue such as "🍎🍎 + 🍎🍎🍎" or "🔵 🟥 🔵 ❓" into drawable pieces,
 * keeping any words and maths signs readable between the pictures.
 */
export function splitVisualCue(cue: string): VisualPiece[] {
  const pieces: VisualPiece[] = [];
  const pushText = (raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (text === '?') pieces.push({ kind: 'mystery' });
    else if (text) pieces.push({ kind: 'text', text });
  };
  let cursor = 0;
  // ❓ is matched as a pictograph, so patterns end in a "what goes here?" slot
  for (const match of cue.matchAll(PICTOGRAPH)) {
    pushText(cue.slice(cursor, match.index));
    cursor = match.index + match[0].length;
    if (match[0].startsWith('❓')) {
      pieces.push({ kind: 'mystery' });
      continue;
    }
    const spec = lookupSymbol(match[0]);
    pieces.push(
      spec ? { kind: 'art', symbol: match[0], spec } : { kind: 'emoji', symbol: match[0] },
    );
  }
  pushText(cue.slice(cursor));
  return pieces;
}

/** First drawable pictures found in a list of symbols, for activity covers. */
export function motifsFromSymbols(symbols: string[], limit: number): MotifKey[] {
  const found: MotifKey[] = [];
  for (const symbol of symbols) {
    const spec = lookupSymbol(symbol);
    if (spec && !found.includes(spec.motif)) found.push(spec.motif);
    if (found.length >= limit) break;
  }
  return found;
}

function SpecArt({ spec, size, colorHex }: { spec: MotifSpec; size: number; colorHex?: string }) {
  if (spec.scale) {
    const inner = 100 * spec.scale;
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
        <CartoonArt
          motif={spec.motif}
          size={inner}
          x={(100 - inner) / 2}
          y={(100 - inner) / 2}
          colorHex={colorHex ?? spec.color}
        />
      </svg>
    );
  }
  return <CartoonArt motif={spec.motif} size={size} colorHex={colorHex ?? spec.color} />;
}

function EmojiGlyph({ symbol, size }: { symbol: string; size: number }) {
  return (
    <span className="lp-emoji-glyph" style={{ fontSize: size * 0.78 }} data-artwork="emoji">
      {symbol}
    </span>
  );
}

export interface OptionArtworkProps {
  visualSymbol?: string;
  label: string;
  colorHex?: string;
  size?: number;
}

/**
 * Cartoon picture for an answer card. Always draws something when the option has a
 * symbol or colour, so a card can never be blank when its words are hidden.
 */
export function OptionArtwork({ visualSymbol, label, colorHex, size = 96 }: OptionArtworkProps) {
  const labelMotif = LABEL_WORDS.find(([pattern]) => pattern.test(label))?.[1];
  const spec =
    (visualSymbol ? lookupSymbol(visualSymbol) : null) ??
    (labelMotif ? { motif: labelMotif } : null);

  if (spec) {
    return (
      <span style={{ display: 'inline-flex' }} data-artwork={`option-${spec.motif}`}>
        <SpecArt spec={spec} size={size} colorHex={colorHex} />
      </span>
    );
  }
  if (visualSymbol) return <EmojiGlyph symbol={visualSymbol} size={size} />;
  if (colorHex) {
    return (
      <span style={{ display: 'inline-flex' }} data-artwork="option-color-swatch">
        <CartoonArt motif="paint" size={size} colorHex={colorHex} />
      </span>
    );
  }
  return null;
}

/** True when an answer's own label is only pictures, e.g. "🍎 🍎 🍎". */
export function isPictureOnlyLabel(label: string): boolean {
  const pieces = splitVisualCue(label);
  return pieces.length > 0 && pieces.every((p) => p.kind === 'art' || p.kind === 'emoji');
}

function renderPieces(pieces: VisualPiece[], size: number): ReactNode[] {
  return pieces.map((piece, idx) => {
    const key = `${piece.kind}-${idx}`;
    if (piece.kind === 'art') return <SpecArt key={key} spec={piece.spec} size={size} />;
    if (piece.kind === 'emoji') return <EmojiGlyph key={key} symbol={piece.symbol} size={size} />;
    if (piece.kind === 'mystery') {
      return (
        <span key={key} className="lp-visual-mystery-slot" style={{ width: size, height: size }}>
          ?
        </span>
      );
    }
    return (
      <span key={key} className="lp-visual-inline-text">
        {piece.text}
      </span>
    );
  });
}

export function PictureLabel({ label, size = 64 }: { label: string; size?: number }) {
  return (
    <span className="lp-picture-label">
      <span className="lp-sr-only">{label}</span>
      <span className="lp-picture-label-row" aria-hidden="true">
        {renderPieces(splitVisualCue(label), size)}
      </span>
    </span>
  );
}

export interface PromptVisualStageProps {
  promptVisual: string;
  activityType: ActivityType;
  tier: DevelopmentalTier;
  /** Smaller drawings for the educator preview. */
  compact?: boolean;
}

function pictureSize(count: number, compact: boolean): number {
  if (compact) return count <= 2 ? 84 : count <= 5 ? 64 : 48;
  if (count === 1) return 156;
  if (count <= 3) return 116;
  if (count <= 5) return 96;
  return 78;
}

/**
 * Draws the question's picture cue. Pictures become cartoons; letters, maths and
 * notices without any picture stay as large, clear type.
 */
export function PromptVisualStage({
  promptVisual,
  activityType,
  tier,
  compact = false,
}: PromptVisualStageProps) {
  const pieces = splitVisualCue(promptVisual);
  const pictureCount = pieces.filter((p) => p.kind !== 'text').length;

  if (pictureCount === 0) {
    return (
      <div
        className={`lp-visual-stage lp-visual-stage--text lp-visual-${activityType.toLowerCase()}`}
        data-tier={tier}
        aria-hidden="true"
      >
        <span className="lp-visual-cue-text">{promptVisual.trim()}</span>
      </div>
    );
  }

  return (
    <div
      className={`lp-visual-stage lp-visual-stage--artwork lp-visual-${activityType.toLowerCase()}`}
      aria-hidden="true"
    >
      {renderPieces(pieces, pictureSize(pictureCount, compact))}
    </div>
  );
}
