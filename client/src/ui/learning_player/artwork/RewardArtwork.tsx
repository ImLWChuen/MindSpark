import { useId } from 'react';
import type { DevelopmentalTier } from '@shared/models/index.js';
import { getStickerByCode, type StickerTierId } from '@shared/models/stickerCatalog.js';

export interface StickerArtworkProps {
  code: string;
  tier?: StickerTierId;
  size?: number;
  locked?: boolean;
}

interface TierVisualPalette {
  backdrop: string;
  outerStroke: string;
  innerStroke: string;
  accent: string;
  highlight: string;
}

const TIER_VISUAL_PALETTES: Record<StickerTierId, TierVisualPalette> = {
  bronze: {
    backdrop: '#FFF8F1',
    outerStroke: '#B45309',
    innerStroke: '#F59E0B',
    accent: '#D97706',
    highlight: '#FDE68A',
  },
  silver: {
    backdrop: '#F8FAFC',
    outerStroke: '#64748B',
    innerStroke: '#CBD5E1',
    accent: '#94A3B8',
    highlight: '#FFFFFF',
  },
  gold: {
    backdrop: '#FFFBEB',
    outerStroke: '#D97706',
    innerStroke: '#FDE68A',
    accent: '#FACC15',
    highlight: '#FEF9C3',
  },
  platinum: {
    backdrop: '#F0F9FF',
    outerStroke: '#0284C7',
    innerStroke: '#BAE6FD',
    accent: '#38BDF8',
    highlight: '#E0F2FE',
  },
  diamond: {
    backdrop: '#EFF6FF',
    outerStroke: '#1D4ED8',
    innerStroke: '#60A5FA',
    accent: '#06B6D4',
    highlight: '#CFFAFE',
  },
  crimson: {
    backdrop: '#FEF2F2',
    outerStroke: '#B91C1C',
    innerStroke: '#F59E0B',
    accent: '#EF4444',
    highlight: '#FDE68A',
  },
  iridescent: {
    backdrop: '#FAF5FF',
    outerStroke: '#9333EA',
    innerStroke: '#38BDF8',
    accent: '#C084FC',
    highlight: '#FBCFE8',
  },
  ascendant: {
    backdrop: '#ECFDF5',
    outerStroke: '#059669',
    innerStroke: '#8B5CF6',
    accent: '#10B981',
    highlight: '#DDD6FE',
  },
  radiant: {
    backdrop: '#FDF2F8',
    outerStroke: '#DB2777',
    innerStroke: '#FACC15',
    accent: '#EC4899',
    highlight: '#FEF08A',
  },
};

function renderTierMedallionOverlay(tier: StickerTierId, gradId: string) {
  const palette = TIER_VISUAL_PALETTES[tier];

  if (tier === 'bronze') {
    return (
      <>
        <circle
          cx="32"
          cy="32"
          r="29.5"
          fill="none"
          stroke={palette.outerStroke}
          strokeWidth="2.4"
        />
        <circle
          cx="32"
          cy="32"
          r="26.5"
          fill="none"
          stroke={palette.innerStroke}
          strokeWidth="1"
          opacity="0.65"
        />
        <circle cx="13" cy="14" r="1.8" fill={palette.accent} />
        <circle cx="51" cy="14" r="1.8" fill={palette.accent} />
      </>
    );
  }

  if (tier === 'silver') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="50%" stopColor="#64748B" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29.5" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.2" />
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          opacity="0.85"
        />
        <path
          d="M51 9L52.3 12.2L55.5 13.5L52.3 14.8L51 18L49.7 14.8L46.5 13.5L49.7 12.2L51 9Z"
          fill="#E2E8F0"
          stroke="#64748B"
          strokeWidth="0.9"
        />
      </>
    );
  }

  if (tier === 'gold') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29.5" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.4" />
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="#FDE68A"
          strokeWidth="1.3"
          strokeDasharray="3 2.5"
        />
        <path
          d="M25 8.5L28.5 12L32 7L35.5 12L39 8.5L37.8 14.5H26.2L25 8.5Z"
          fill="#FACC15"
          stroke="#B45309"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M52 10L53.4 13.4L57 14.5L53.4 15.6L52 19L50.6 15.6L47 14.5L50.6 13.4L52 10Z"
          fill="#FACC15"
          stroke="#D97706"
          strokeWidth="0.9"
        />
      </>
    );
  }

  if (tier === 'platinum') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="48%" stopColor="#0284C7" />
            <stop offset="100%" stopColor="#7DD3FC" />
          </linearGradient>
        </defs>
        <polygon
          points="32,2.5 57.5,17.2 57.5,46.8 32,61.5 6.5,46.8 6.5,17.2"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="32" r="26.2" fill="none" stroke="#BAE6FD" strokeWidth="1.2" />
        <polygon points="52,9 56,14 52,19 48,14" fill="#38BDF8" stroke="#0369A1" strokeWidth="1" />
      </>
    );
  }

  if (tier === 'diamond') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67E8F9" />
            <stop offset="50%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <polygon
          points="32,2 58.5,17 58.5,47 32,62 5.5,47 5.5,17"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="32" r="26" fill="none" stroke="#93C5FD" strokeWidth="1.4" />
        <polygon points="32,4 37,9 32,14 27,9" fill="#38BDF8" stroke="#1D4ED8" strokeWidth="1.1" />
        <path
          d="M52 10L53.6 13.4L57 15L53.6 16.6L52 20L50.4 16.6L47 15L50.4 13.4L52 10Z"
          fill="#67E8F9"
          stroke="#1D4ED8"
          strokeWidth="0.9"
        />
        <circle cx="12" cy="49" r="2.2" fill="#38BDF8" />
      </>
    );
  }

  if (tier === 'crimson') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="52%" stopColor="#B91C1C" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29.5" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.6" />
        <circle
          cx="32"
          cy="32"
          r="25.8"
          fill="none"
          stroke="#FBBF24"
          strokeWidth="1.5"
          strokeDasharray="4 2"
        />
        <path
          d="M24 8L28 12.2L32 6.5L36 12.2L40 8L38.6 14.5H25.4L24 8Z"
          fill="#EF4444"
          stroke="#FBBF24"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <polygon
          points="52,10 56,14.5 52,19 48,14.5"
          fill="#F43F5E"
          stroke="#FDE047"
          strokeWidth="1"
        />
      </>
    );
  }

  if (tier === 'iridescent') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C084FC" />
            <stop offset="38%" stopColor="#38BDF8" />
            <stop offset="72%" stopColor="#F472B6" />
            <stop offset="100%" stopColor="#A78BFA" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29.5" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.6" />
        <circle
          cx="32"
          cy="32"
          r="25.8"
          fill="none"
          stroke="#E9D5FF"
          strokeWidth="1.4"
          strokeDasharray="3.5 2"
        />
        <polygon
          points="32,4 36.5,9.5 32,14.5 27.5,9.5"
          fill="#E879F9"
          stroke="#7E22CE"
          strokeWidth="1.1"
        />
        <path
          d="M52 9.5L53.5 13L57 14.5L53.5 16L52 19.5L50.5 16L47 14.5L50.5 13L52 9.5Z"
          fill="#38BDF8"
        />
        <circle cx="12" cy="14" r="2.2" fill="#F472B6" />
      </>
    );
  }

  if (tier === 'ascendant') {
    return (
      <>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="50%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="29.5" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.6" />
        <circle cx="32" cy="32" r="25.8" fill="none" stroke="#C4B5FD" strokeWidth="1.4" />
        {/* Stylized prism wings on left and right */}
        <path d="M4 28L10 23L9 31L4 28Z" fill="#10B981" stroke="#065F46" strokeWidth="0.9" />
        <path d="M60 28L54 23L55 31L60 28Z" fill="#8B5CF6" stroke="#4C1D95" strokeWidth="0.9" />
        <polygon
          points="32,3.5 36.5,9.5 32,14.5 27.5,9.5"
          fill="#34D399"
          stroke="#6D28D9"
          strokeWidth="1.1"
        />
        <path
          d="M51 9L52.5 12.5L56 14L52.5 15.5L51 19L49.5 15.5L46 14L49.5 12.5L51 9Z"
          fill="#A78BFA"
        />
      </>
    );
  }

  // Iridescent: Radiant
  return (
    <>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="28%" stopColor="#EC4899" />
          <stop offset="62%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29.8" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.8" />
      <circle
        cx="32"
        cy="32"
        r="25.8"
        fill="none"
        stroke="#FDE047"
        strokeWidth="1.5"
        strokeDasharray="3.5 2"
      />
      {/* Winged holographic sunburst crown */}
      <path d="M3 29L10.5 22.5L9.5 32.5L3 29Z" fill="#F59E0B" stroke="#DB2777" strokeWidth="0.9" />
      <path
        d="M61 29L53.5 22.5L54.5 32.5L61 29Z"
        fill="#06B6D4"
        stroke="#7C3AED"
        strokeWidth="0.9"
      />
      <path
        d="M23 7.5L27.5 12L32 5.5L36.5 12L41 7.5L39.2 14.5H24.8L23 7.5Z"
        fill="#FACC15"
        stroke="#DB2777"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M52 9L53.6 12.8L57.5 14.2L53.6 15.6L52 19.5L50.4 15.6L46.5 14.2L50.4 12.8L52 9Z"
        fill="#FDE047"
        stroke="#DB2777"
        strokeWidth="0.8"
      />
      <path
        d="M12 10L13.2 12.8L16 14L13.2 15.2L12 18L10.8 15.2L8 14L10.8 12.8L12 10Z"
        fill="#38BDF8"
      />
    </>
  );
}

/**
 * Unified bespoke SVG artwork for all MindSpark stickers across all 8 prestige tiers
 * (Bronze -> Silver -> Gold -> Platinum -> Diamond -> Crimson -> Iridescent Ascendant -> Iridescent Radiant).
 */
export function StickerArtwork({
  code,
  tier: tierProp,
  size = 56,
  locked = false,
}: StickerArtworkProps) {
  const uniqueId = useId().replace(/:/g, '');
  const catalogMatch = getStickerByCode(code);
  const tier: StickerTierId = tierProp ?? catalogMatch?.tier ?? 'bronze';
  const baseCode = catalogMatch?.baseCode ?? code;
  const palette = TIER_VISUAL_PALETTES[tier];
  const opacity = locked ? 0.42 : 1;
  const filterStyle = locked ? { filter: 'grayscale(0.9)', opacity } : undefined;
  const medallionOverlay = renderTierMedallionOverlay(tier, `ms-tier-grad-${tier}-${uniqueId}`);
  const bgFill = tier === 'bronze' ? undefined : palette.backdrop;

  if (baseCode === 'DINO_BUDDY') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={filterStyle}
        data-artwork={tier === 'bronze' ? 'sticker-dino' : `sticker-${tier}-dino`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#E6FBF3'} />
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
        {medallionOverlay}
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
        data-artwork={tier === 'bronze' ? 'sticker-lion' : `sticker-${tier}-lion`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#FEF5DC'} />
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
        {medallionOverlay}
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
        data-artwork={tier === 'bronze' ? 'sticker-firetruck' : `sticker-${tier}-firetruck`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#FFF0F2'} />
        <rect x="13" y="27" width="38" height="17" rx="6" fill="#F43F5E" />
        <rect x="37" y="30" width="10" height="7" rx="2.5" fill="#E0F2FE" />
        <rect x="16" y="22" width="24" height="3.5" rx="1.75" fill="#FBBF24" />
        <rect x="40" y="23" width="5" height="4" rx="2" fill="#3B82F6" />
        <circle cx="22" cy="45" r="5" fill="#334155" />
        <circle cx="22" cy="45" r="2" fill="#E2E8F0" />
        <circle cx="43" cy="45" r="5" fill="#334155" />
        <circle cx="43" cy="45" r="2" fill="#E2E8F0" />
        {medallionOverlay}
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
        data-artwork={tier === 'bronze' ? 'sticker-rocket' : `sticker-${tier}-rocket`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#EAF2FF'} />
        <path d="M32 13C38.5 19 41 27 41 37H23C23 27 25.5 19 32 13Z" fill="#2563EB" />
        <path d="M23 33L16 40L23 41V33Z" fill="#7C3AED" />
        <path d="M41 33L48 40L41 41V33Z" fill="#7C3AED" />
        <circle cx="32" cy="27" r="4.5" fill="#E0F2FE" stroke="#1E40AF" strokeWidth="1.8" />
        <path d="M28 41C29 46 31 49 32 51C33 49 35 46 36 41H28Z" fill="#FBBF24" />
        {medallionOverlay}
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
        data-artwork={tier === 'bronze' ? 'sticker-rainbow' : `sticker-${tier}-rainbow`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#F3EEFF'} />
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
        {medallionOverlay}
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
        data-artwork={tier === 'bronze' ? 'sticker-dolphin' : `sticker-${tier}-dolphin`}
        data-sticker-tier={tier}
      >
        <circle cx="32" cy="32" r="28" fill={bgFill ?? '#E6F4FF'} />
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
        {medallionOverlay}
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
      data-artwork={`sticker-${tier}-default`}
    >
      <circle cx="32" cy="32" r="28" fill={bgFill ?? '#F3EEFF'} />
      <path
        d="M32 16L36.8 26.2L48 27.6L39.8 35.4L41.9 46.5L32 41.1L22.1 46.5L24.2 35.4L16 27.6L27.2 26.2L32 16Z"
        fill="#FACC15"
        stroke="#D97706"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {medallionOverlay}
    </svg>
  );
}

export interface TierCrestIconProps {
  tier: StickerTierId;
  size?: number;
}

/**
 * Duolingo-inspired shield/crest badge for each of the 8 sticker prestige tiers.
 */
export function TierCrestIcon({ tier, size = 20 }: TierCrestIconProps) {
  const uniqueId = useId().replace(/:/g, '');
  const gradId = `ms-crest-${tier}-${uniqueId}`;
  const stops: Record<StickerTierId, [string, string, string]> = {
    bronze: ['#F59E0B', '#B45309', '#78350F'],
    silver: ['#F1F5F9', '#94A3B8', '#475569'],
    gold: ['#FEF08A', '#F59E0B', '#B45309'],
    platinum: ['#E0F2FE', '#38BDF8', '#0369A1'],
    diamond: ['#67E8F9', '#2563EB', '#4338CA'],
    crimson: ['#FDA4AF', '#DC2626', '#7F1D1D'],
    iridescent: ['#F5D0FE', '#A855F7', '#0284C7'],
    ascendant: ['#34D399', '#06B6D4', '#7C3AED'],
    radiant: ['#FDE047', '#EC4899', '#6366F1'],
  };
  const [c1, c2, c3] = stops[tier];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      data-tier-crest={tier}
    >
      <defs>
        <linearGradient id={gradId} x1="3" y1="2" x2="25" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={c1} />
          <stop offset="52%" stopColor={c2} />
          <stop offset="100%" stopColor={c3} />
        </linearGradient>
      </defs>
      <path
        d="M14 2.5L23.5 6.2V13.8C23.5 19.6 19.5 23.7 14 25.8C8.5 23.7 4.5 19.6 4.5 13.8V6.2L14 2.5Z"
        fill={`url(#${gradId})`}
        stroke={c3}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M14 7.5L15.8 11.4L20 12L16.9 14.9L17.7 19L14 17L10.3 19L11.1 14.9L8 12L12.2 11.4L14 7.5Z"
        fill="#FFFFFF"
        opacity="0.92"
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
