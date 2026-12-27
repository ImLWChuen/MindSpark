import type { LearnerMood } from '@service/feedback_service/index.js';

export interface EmotionArtworkProps {
  mood: LearnerMood;
  size?: number;
}

/**
 * Cohesive illustrated emotional companion characters for the Emotional Check-In.
 * Each emotion has a distinct pastel palette, rounded silhouette, gentle highlight,
 * and clear expression so every option is distinguishable at a glance without emojis.
 */
export function EmotionArtwork({ mood, size = 60 }: EmotionArtworkProps) {
  if (mood === 'HAPPY') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        data-artwork="emotion-happy"
      >
        <circle cx="32" cy="32" r="28" fill="#FEF3C7" />
        <path
          d="M32 6V10M32 54V58M6 32H10M54 32H58M13.6 13.6L16.5 16.5M47.5 47.5L50.4 50.4M50.4 13.6L47.5 16.5M16.5 47.5L13.6 50.4"
          stroke="#F59E0B"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="32" cy="33" r="19" fill="#FBBF24" />
        <ellipse cx="26" cy="24" rx="6" ry="3.2" fill="#FDE68A" opacity="0.75" />
        <ellipse cx="22.5" cy="36.5" rx="3.2" ry="2" fill="#F97316" opacity="0.45" />
        <ellipse cx="41.5" cy="36.5" rx="3.2" ry="2" fill="#F97316" opacity="0.45" />
        <path
          d="M23.5 30.5C24.2 28.5 26.8 28.5 27.5 30.5"
          stroke="#78350F"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M36.5 30.5C37.2 28.5 39.8 28.5 40.5 30.5"
          stroke="#78350F"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M24 38C26.2 42.5 37.8 42.5 40 38"
          stroke="#78350F"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (mood === 'CALM') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        data-artwork="emotion-calm"
      >
        <circle cx="32" cy="32" r="28" fill="#DBEAFE" />
        <path
          d="M15 42C15 33.5 22 27 31 27C32.8 20.5 43 20.5 45 28.5C49 29.2 51.5 33 51.5 37C51.5 42 47.4 46 42.2 46H21.5C18 46 15 44.3 15 42Z"
          fill="#3B82F6"
        />
        <path
          d="M17.5 41.5C17.5 34.4 23.3 29 30.8 29C32.4 23.4 41 23.6 42.8 30.2C46.2 30.8 48.5 34 48.5 37.4C48.5 41.6 45 44.5 40.8 44.5H22.8C20 44.5 17.5 43.3 17.5 41.5Z"
          fill="#60A5FA"
        />
        <path
          d="M25.5 35.5C26.5 37 28.5 37 29.5 35.5"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M35.5 35.5C36.5 37 38.5 37 39.5 35.5"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M29.5 40.2C31.2 41.8 33.8 41.8 35.5 40.2"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M14 21C18 19 22 19 25 21M42 16C45 14.5 48.5 14.5 51 16"
          stroke="#2563EB"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (mood === 'TIRED') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        data-artwork="emotion-tired"
      >
        <circle cx="32" cy="32" r="28" fill="#E0E7FF" />
        <path
          d="M46 13C42.5 14.5 41 18.5 42.6 22C44.2 25.5 48.4 26.8 51.8 25.2C49.5 28.2 44.6 28.8 41.2 26.2C37.8 23.6 37.2 18.5 40.2 15.2C41.8 13.5 44 12.8 46 13Z"
          fill="#6366F1"
        />
        <rect x="13" y="23" width="36" height="27" rx="13.5" fill="#818CF8" />
        <rect x="16" y="25" width="30" height="22" rx="11" fill="#A5B4FC" />
        <path
          d="M22.5 35.5H27.5M34.5 35.5H39.5"
          stroke="#1E1B4B"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <ellipse cx="31" cy="41.5" rx="2.8" ry="2.2" fill="#312E81" />
        <circle cx="48" cy="18" r="2" fill="#818CF8" />
      </svg>
    );
  }

  if (mood === 'FRUSTRATED') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        data-artwork="emotion-frustrated"
      >
        <circle cx="32" cy="32" r="28" fill="#EDE9FE" />
        <path
          d="M20 17C22 14 26 14 27.5 16.5C29.5 14.5 33.5 15 34.5 17.5"
          stroke="#7C3AED"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect x="14" y="21" width="36" height="30" rx="14" fill="#8B5CF6" />
        <rect x="17" y="23" width="30" height="25" rx="12" fill="#A78BFA" />
        <path
          d="M22 31L27.5 33.5M42 31L36.5 33.5"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="25" cy="36" r="2.2" fill="#FFFFFF" />
        <circle cx="39" cy="36" r="2.2" fill="#FFFFFF" />
        <path
          d="M26 42.5C28.2 40.5 35.8 40.5 38 42.5"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // NEED_A_BREAK
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-artwork="emotion-need_a_break"
    >
      <circle cx="32" cy="32" r="28" fill="#CCFBF1" />
      <circle cx="32" cy="32" r="18" fill="#14B8A6" />
      <circle cx="32" cy="32" r="15" fill="#2DD4BF" />
      <rect x="24" y="24" width="5.5" height="16" rx="2.75" fill="#FFFFFF" />
      <rect x="34.5" y="24" width="5.5" height="16" rx="2.75" fill="#FFFFFF" />
    </svg>
  );
}
