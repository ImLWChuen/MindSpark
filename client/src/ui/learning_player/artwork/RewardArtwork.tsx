import type { DevelopmentalTier } from '@shared/models/index.js';

export interface StickerArtworkProps {
  code: string;
  size?: number;
  locked?: boolean;
}

const GOLDEN_TO_BASE_CODE: Record<string, string> = {
  GOLD_DINO: 'DINO_BUDDY',
  GOLD_LION: 'HAPPY_LION',
  GOLD_TRUCK: 'FIRE_TRUCK',
  GOLD_ROCKET: 'SPACE_ROCKET',
  GOLD_RAINBOW: 'RAINBOW_STAR',
  GOLD_DOLPHIN: 'OCEAN_DOLPHIN',
};

/**
 * Unified bespoke SVG artwork for all MindSpark stickers so achievement medals
 * render crisply offline at any DPI without relying on raw system emojis.
 * Supports both Starter Friends and Golden Tier codes with actual character art.
 */
export function StickerArtwork({ code, size = 56, locked = false }: StickerArtworkProps) {
  const isGolden = code in GOLDEN_TO_BASE_CODE;
  const baseCode = GOLDEN_TO_BASE_CODE[code] ?? code;
  const opacity = locked ? 0.42 : 1;
  const filterStyle = locked ? { filter: 'grayscale(0.9)', opacity } : undefined;

  const goldOverlay = isGolden ? (
    <>
      <circle cx="32" cy="32" r="29.5" fill="none" stroke="#F59E0B" strokeWidth="3" />
      <circle
        cx="32"
        cy="32"
        r="26.5"
        fill="none"
        stroke="#FDE68A"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />
      <path
        d="M52 10L53.4 13.4L57 14.5L53.4 15.6L52 19L50.6 15.6L47 14.5L50.6 13.4L52 10Z"
        fill="#FACC15"
        stroke="#D97706"
        strokeWidth="0.9"
      />
      <circle cx="13" cy="14" r="2.2" fill="#FBBF24" />
    </>
  ) : null;

  if (baseCode === 'DINO_BUDDY') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-dino' : 'sticker-dino'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#E6FBF3'}
          stroke={isGolden ? '#F59E0B' : '#6EE7B7'}
          strokeWidth="1.5"
        />
        <path
          d="M22 45V30C22 22 27 17 33 17C38 17 41 20 41 25C41 29 38 31 35 31H33V36H42C46 36 49 39 49 43V45H22Z"
          fill="#10B981"
        />
        <ellipse cx="32" cy="22" rx="4" ry="2.2" fill="#34D399" opacity="0.65" />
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
        {goldOverlay}
      </svg>
    );
  }

  if (baseCode === 'HAPPY_LION') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-lion' : 'sticker-lion'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#FEF5DC'}
          stroke={isGolden ? '#F59E0B' : '#FCD34D'}
          strokeWidth="1.5"
        />
        <circle cx="32" cy="33" r="19" fill="#F59E0B" />
        <circle cx="20" cy="21" r="5" fill="#FBBF24" />
        <circle cx="44" cy="21" r="5" fill="#FBBF24" />
        <circle cx="32" cy="33" r="14" fill="#FCD34D" />
        <circle cx="27" cy="31" r="2.1" fill="#78350F" />
        <circle cx="37" cy="31" r="2.1" fill="#78350F" />
        <polygon points="32,34 29,37 35,37" fill="#92400E" />
        <path
          d="M28 40C30 42 34 42 36 40"
          stroke="#78350F"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {goldOverlay}
      </svg>
    );
  }

  if (baseCode === 'FIRE_TRUCK') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-firetruck' : 'sticker-firetruck'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#FFF0F2'}
          stroke={isGolden ? '#F59E0B' : '#FDA4AF'}
          strokeWidth="1.5"
        />
        <rect x="13" y="27" width="38" height="17" rx="6" fill="#F43F5E" />
        <rect x="37" y="30" width="10" height="7" rx="2.5" fill="#E0F2FE" />
        <rect x="16" y="22" width="24" height="3.5" rx="1.75" fill="#FBBF24" />
        <rect x="40" y="23" width="5" height="4" rx="2" fill="#3B82F6" />
        <circle cx="22" cy="45" r="5" fill="#334155" />
        <circle cx="22" cy="45" r="2" fill="#E2E8F0" />
        <circle cx="43" cy="45" r="5" fill="#334155" />
        <circle cx="43" cy="45" r="2" fill="#E2E8F0" />
        {goldOverlay}
      </svg>
    );
  }

  if (baseCode === 'SPACE_ROCKET') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-rocket' : 'sticker-rocket'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#EAF2FF'}
          stroke={isGolden ? '#F59E0B' : '#93C5FD'}
          strokeWidth="1.5"
        />
        <path d="M32 13C38.5 19 41 27 41 37H23C23 27 25.5 19 32 13Z" fill="#2563EB" />
        <path d="M23 33L16 40L23 41V33Z" fill="#7C3AED" />
        <path d="M41 33L48 40L41 41V33Z" fill="#7C3AED" />
        <circle cx="32" cy="27" r="4.5" fill="#E0F2FE" stroke="#1E40AF" strokeWidth="1.8" />
        <path d="M28 41C29 46 31 49 32 51C33 49 35 46 36 41H28Z" fill="#FBBF24" />
        {goldOverlay}
      </svg>
    );
  }

  if (baseCode === 'RAINBOW_STAR') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-rainbow' : 'sticker-rainbow'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#F3EEFF'}
          stroke={isGolden ? '#F59E0B' : '#C4B5FD'}
          strokeWidth="1.5"
        />
        <path
          d="M14 40C14 29 22 21 32 21C42 21 50 29 50 40"
          stroke="#2563EB"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M19 40C19 32 24.8 26 32 26C39.2 26 45 32 45 40"
          stroke="#7C3AED"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M24 40C24 35 27.6 31 32 31C36.4 31 40 35 40 40"
          stroke="#F59E0B"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M32 36L34.4 41.2L40 41.8L35.8 45.6L37 51L32 48L27 51L28.2 45.6L24 41.8L29.6 41.2L32 36Z"
          fill="#FACC15"
          stroke="#D97706"
          strokeWidth="1.4"
        />
        {goldOverlay}
      </svg>
    );
  }

  if (baseCode === 'OCEAN_DOLPHIN') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={isGolden ? 'sticker-gold-dolphin' : 'sticker-dolphin'}
      >
        <circle
          cx="32"
          cy="32"
          r="29"
          fill={isGolden ? '#FFFBEB' : '#E6F4FF'}
          stroke={isGolden ? '#F59E0B' : '#7DD3FC'}
          strokeWidth="1.5"
        />
        <path
          d="M17 38C18 27 27 19 37 21C43 22 47 26 48 31C44 31 41 33 40 37C35 35 30 36 27 40L21 43L23 37C20 37 18 37.5 17 38Z"
          fill="#0284C7"
        />
        <circle cx="40.5" cy="26.5" r="1.8" fill="#FFFFFF" />
        <path
          d="M14 45C18 43 22 43 26 45C30 47 34 47 38 45C42 43 46 43 50 45"
          stroke="#38BDF8"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {goldOverlay}
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={filterStyle}
      data-artwork="sticker-default"
    >
      <circle cx="32" cy="32" r="29" fill="#F3EEFF" stroke="#C4B5FD" strokeWidth="1.5" />
      <path
        d="M32 16L36.8 26.2L48 27.6L39.8 35.4L41.9 46.5L32 41.1L22.1 46.5L24.2 35.4L16 27.6L27.2 26.2L32 16Z"
        fill="#FACC15"
        stroke="#D97706"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface CelebrationHeroArtworkProps {
  tier?: DevelopmentalTier;
  size?: number;
}

/**
 * Original MindSpark Blue + Purple completion celebration artwork.
 * Early Years & Primary feature the MindSpark Spark Buddy holding a golden trophy
 * over a royal purple-and-blue star ribbon; Secondary/Teen renders a clean geometric
 * blue-violet achievement crest and trophy shield.
 */
export function CelebrationHeroArtwork({
  tier = 'PRIMARY',
  size = 108,
}: CelebrationHeroArtworkProps) {
  if (tier === 'TEEN') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        data-artwork="celebration-crest-teen"
      >
        <circle cx="60" cy="60" r="54" fill="var(--lp-purple-soft, #F3EEFF)" />
        <circle cx="60" cy="60" r="42" fill="var(--lp-accent-soft, #E8F0FF)" />
        <path
          d="M60 20L91 32V59C91 78.5 77.5 92.5 60 99C42.5 92.5 29 78.5 29 59V32L60 20Z"
          fill="var(--lp-accent, #2563EB)"
        />
        <path
          d="M60 26L84 35.5V58C84 74 73 85.2 60 90.8C47 85.2 36 74 36 58V35.5L60 26Z"
          fill="var(--lp-purple, #7C3AED)"
          opacity="0.78"
        />
        <path
          d="M60 39L65.4 50.6L78 52.2L68.8 61L71.2 73.5L60 67.4L48.8 73.5L51.2 61L42 52.2L54.6 50.6L60 39Z"
          fill="#FACC15"
        />
        <circle cx="23" cy="30" r="4" fill="var(--lp-purple, #7C3AED)" opacity="0.55" />
        <circle cx="97" cy="29" r="3.5" fill="var(--lp-accent, #2563EB)" opacity="0.6" />
        <circle cx="96" cy="84" r="4" fill="#FBBF24" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      data-artwork="celebration-spark-companion"
    >
      {/* Layered soft purple & blue halo */}
      <circle cx="64" cy="62" r="56" fill="var(--lp-purple-soft, #F3EEFF)" />
      <circle cx="64" cy="62" r="44" fill="var(--lp-accent-soft, #E8F0FF)" />
      {/* Subtle festive confetti ribbons */}
      <path d="M22 36C26 30 31 32 33 27" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" />
      <path
        d="M104 34C100 28 95 30 93 25"
        stroke="#A78BFA"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <rect x="25" y="64" width="7" height="7" rx="2" transform="rotate(24 25 64)" fill="#FBBF24" />
      <circle cx="103" cy="60" r="4" fill="#3B82F6" opacity="0.7" />
      <circle cx="64" cy="14" r="3.5" fill="#F59E0B" />
      {/* Original MindSpark Purple Sprite Buddy */}
      <path
        d="M39 76C39 51 48 34 64 34C80 34 89 51 89 76C89 85 82 90 64 90C46 90 39 85 39 76Z"
        fill="var(--lp-purple, #7C3AED)"
      />
      <ellipse cx="56" cy="46" rx="11" ry="6" fill="#A78BFA" opacity="0.45" />
      {/* Raised cheering arm */}
      <path
        d="M41 64C34 59 30 51 32 45"
        stroke="var(--lp-purple, #7C3AED)"
        strokeWidth="8"
        strokeLinecap="round"
      />
      {/* Sparkling eyes & cheerful smile */}
      <circle cx="57" cy="57" r="3.5" fill="#FFFFFF" />
      <circle cx="71" cy="57" r="3.5" fill="#FFFFFF" />
      <circle cx="57.8" cy="57.5" r="1.6" fill="#1E1B4B" />
      <circle cx="71.8" cy="57.5" r="1.6" fill="#1E1B4B" />
      <path
        d="M57 65C59.5 69.5 68.5 69.5 71 65"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Golden mini trophy held at right */}
      <path d="M78 55H94L92 67C91.5 71 89 74 86 74C83 74 80.5 71 80 67L78 55Z" fill="#FACC15" />
      <rect x="84.5" y="74" width="3" height="5" fill="#D97706" />
      <rect x="80" y="79" width="12" height="4" rx="2" fill="#F59E0B" />
      {/* MindSpark Blue & Purple Ribbon Banner */}
      <path
        d="M28 84L37 89L33 99L46 95H82L95 99L91 89L100 84H28Z"
        fill="var(--lp-accent, #2563EB)"
      />
      <rect x="36" y="81" width="56" height="14" rx="7" fill="var(--lp-purple, #7C3AED)" />
      {/* Three glowing stars along the ribbon */}
      <path
        d="M48 82L49.7 85.8L53.8 86.3L50.8 89.2L51.5 93.2L48 91.2L44.5 93.2L45.2 89.2L42.2 86.3L46.3 85.8L48 82Z"
        fill="#FDE047"
      />
      <path
        d="M64 78.5L66.3 83.4L71.7 84.1L67.8 87.9L68.7 93.2L64 90.6L59.3 93.2L60.2 87.9L56.3 84.1L61.7 83.4L64 78.5Z"
        fill="#FACC15"
      />
      <path
        d="M80 82L81.7 85.8L85.8 86.3L82.8 89.2L83.5 93.2L80 91.2L76.5 93.2L77.2 89.2L74.2 86.3L78.3 85.8L80 82Z"
        fill="#FDE047"
      />
    </svg>
  );
}
