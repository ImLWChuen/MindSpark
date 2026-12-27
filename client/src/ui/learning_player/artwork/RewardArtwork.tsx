import type { DevelopmentalTier } from '@shared/models/index.js';

export interface StickerArtworkProps {
  code: string;
  size?: number;
  locked?: boolean;
}

/**
 * Unified bespoke SVG artwork for all MindSpark stickers so achievement medals
 * render crisply offline at any DPI without relying on raw system emojis.
 */
export function StickerArtwork({ code, size = 56, locked = false }: StickerArtworkProps) {
  const opacity = locked ? 0.38 : 1;
  const filterStyle = locked ? { filter: 'grayscale(0.95)', opacity } : undefined;

  if (code === 'DINO_BUDDY') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork="sticker-dino"
      >
        <circle cx="32" cy="32" r="29" fill="#DCFCE7" stroke="#10B981" strokeWidth="2.5" />
        <path
          d="M22 45V30C22 22 27 17 33 17C38 17 41 20 41 25C41 29 38 31 35 31H33V36H42C46 36 49 39 49 43V45H22Z"
          fill="#10B981"
        />
        <circle cx="34.5" cy="23.5" r="2.1" fill="#064E3B" />
        <path
          d="M36 27.5C37.5 27.5 39 26.8 39.5 25.8"
          stroke="#064E3B"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="29" cy="40" r="3" fill="#6EE7B7" />
        <circle cx="38" cy="41" r="2.2" fill="#6EE7B7" />
        <path
          d="M22 26L18 24L21 29L18 32L22 34"
          stroke="#059669"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (code === 'HAPPY_LION') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork="sticker-lion"
      >
        <circle cx="32" cy="32" r="29" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="2.5" />
        <circle cx="32" cy="33" r="19" fill="#D97706" />
        <circle cx="20" cy="21" r="5" fill="#F59E0B" />
        <circle cx="44" cy="21" r="5" fill="#F59E0B" />
        <circle cx="32" cy="33" r="14" fill="#FBBF24" />
        <circle cx="27" cy="31" r="2.1" fill="#78350F" />
        <circle cx="37" cy="31" r="2.1" fill="#78350F" />
        <polygon points="32,34 29,37 35,37" fill="#92400E" />
        <path
          d="M28 40C30 42 34 42 36 40"
          stroke="#78350F"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (code === 'FIRE_TRUCK') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork="sticker-firetruck"
      >
        <circle cx="32" cy="32" r="29" fill="#FEE2E2" stroke="#EF4444" strokeWidth="2.5" />
        <rect x="13" y="27" width="38" height="17" rx="5" fill="#EF4444" />
        <rect x="37" y="30" width="10" height="7" rx="2" fill="#E0F2FE" />
        <rect x="16" y="22" width="24" height="3.5" rx="1.75" fill="#F59E0B" />
        <rect x="40" y="23" width="5" height="4" rx="2" fill="#3B82F6" />
        <circle cx="22" cy="45" r="5" fill="#1E293B" />
        <circle cx="22" cy="45" r="2" fill="#CBD5E1" />
        <circle cx="43" cy="45" r="5" fill="#1E293B" />
        <circle cx="43" cy="45" r="2" fill="#CBD5E1" />
      </svg>
    );
  }

  if (code === 'SPACE_ROCKET') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork="sticker-rocket"
      >
        <circle cx="32" cy="32" r="29" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="2.5" />
        <path d="M32 13C38.5 19 41 27 41 37H23C23 27 25.5 19 32 13Z" fill="#2563EB" />
        <path d="M23 33L16 40L23 41V33Z" fill="#F97316" />
        <path d="M41 33L48 40L41 41V33Z" fill="#F97316" />
        <circle cx="32" cy="27" r="4.5" fill="#E0F2FE" stroke="#1E40AF" strokeWidth="2" />
        <path d="M28 41C29 46 31 49 32 51C33 49 35 46 36 41H28Z" fill="#FBBF24" />
      </svg>
    );
  }

  if (code === 'RAINBOW_STAR') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork="sticker-rainbow"
      >
        <circle cx="32" cy="32" r="29" fill="#F3E8FF" stroke="#8B5CF6" strokeWidth="2.5" />
        <path d="M16 41A16 16 0 0 1 48 41" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" />
        <path d="M20 41A12 12 0 0 1 44 41" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
        <path d="M24 41A8 8 0 0 1 40 41" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
        <path d="M28 41A4 4 0 0 1 36 41" stroke="#3B82F6" strokeWidth="4" strokeLinecap="round" />
        <path
          d="M32 14L34.2 18.8L39.5 19.4L35.5 23L36.6 28.2L32 25.5L27.4 28.2L28.5 23L24.5 19.4L29.8 18.8L32 14Z"
          fill="#FACC15"
        />
      </svg>
    );
  }

  // OCEAN_DOLPHIN & fallback medallion
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={filterStyle}
      data-artwork="sticker-dolphin"
    >
      <circle cx="32" cy="32" r="29" fill="#CFFAFE" stroke="#06B6D4" strokeWidth="2.5" />
      <path
        d="M17 38C19 25 30 18 42 22C46 23.5 49 27 49 30C45 30 42 31 40 34C38 37 33 41 25 41L20 45L21 39L17 38Z"
        fill="#0891B2"
      />
      <circle cx="39" cy="26" r="1.8" fill="#ECFEFF" />
      <path
        d="M16 46C21 43 27 43 32 46C37 49 43 49 48 46"
        stroke="#22D3EE"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface CelebrationHeroArtworkProps {
  tier?: DevelopmentalTier;
  size?: number;
}

/**
 * Original MindSpark completion celebration illustration.
 * Uses a warm Spark Star companion for Early Years/Primary and a modern
 * geometric achievement crest for Secondary/Teen learners.
 */
export function CelebrationHeroArtwork({
  tier = 'PRIMARY',
  size = 92,
}: CelebrationHeroArtworkProps) {
  if (tier === 'TEEN') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
        data-artwork="celebration-crest-teen"
      >
        <circle cx="48" cy="48" r="42" fill="var(--lp-accent-soft, #EAF2FF)" />
        <path
          d="M48 16L74 26V48C74 64 62.5 75.5 48 81C33.5 75.5 22 64 22 48V26L48 16Z"
          fill="var(--lp-accent, #2563EB)"
        />
        <path
          d="M48 22L68 30V47.5C68 60 58.8 69.2 48 73.8C37.2 69.2 28 60 28 47.5V30L48 22Z"
          fill="#60A5FA"
          opacity="0.35"
        />
        <path
          d="M48 31L52.8 41.2L64 42.6L55.8 50.4L57.9 61.5L48 56.1L38.1 61.5L40.2 50.4L32 42.6L43.2 41.2L48 31Z"
          fill="#FACC15"
          stroke="#FEF08A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      data-artwork="celebration-spark-companion"
    >
      <circle cx="48" cy="48" r="42" fill="var(--lp-accent-soft, #EAF2FF)" />
      <ellipse cx="48" cy="77" rx="22" ry="5" fill="var(--lp-border, #CBD5E1)" opacity="0.55" />
      <path
        d="M48 14L56.8 31.8L76.4 34.6L62.2 48.4L65.6 68L48 58.7L30.4 68L33.8 48.4L19.6 34.6L39.2 31.8L48 14Z"
        fill="#FBBF24"
        stroke="#D97706"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M48 20L54 32.5L67.8 34.5L57.8 44.2L60.2 58L48 51.5L35.8 58L38.2 44.2L28.2 34.5L42 32.5L48 20Z"
        fill="#FDE047"
        opacity="0.7"
      />
      <circle cx="41.5" cy="43.5" r="3" fill="#78350F" />
      <circle cx="54.5" cy="43.5" r="3" fill="#78350F" />
      <circle cx="42.5" cy="42.5" r="1" fill="#FFFFFF" />
      <circle cx="55.5" cy="42.5" r="1" fill="#FFFFFF" />
      <path
        d="M42.5 50.5C44.8 53.8 51.2 53.8 53.5 50.5"
        stroke="#78350F"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="21" cy="22" r="3.5" fill="var(--lp-accent, #2563EB)" />
      <circle cx="77" cy="24" r="2.8" fill="#10B981" />
      <circle cx="76" cy="64" r="3.2" fill="#F97316" />
    </svg>
  );
}
