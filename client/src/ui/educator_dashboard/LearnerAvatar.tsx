import type { CSSProperties } from 'react';

export interface GoogleAvatarPreset {
  id: string;
  label: string;
  bgLight: string;
  bgAccent: string;
  iconPrimary: string;
  iconSecondary: string;
}

/**
 * Google Chrome–inspired two-tone pastel & vibrant profile palettes
 * paired with calm geometric/origami vector preset icons.
 */
export const GOOGLE_AVATAR_PRESETS: readonly GoogleAvatarPreset[] = [
  {
    id: 'fox',
    label: 'Origami Fox',
    bgLight: '#FFE4E6',
    bgAccent: '#FDA4AF',
    iconPrimary: '#EA580C',
    iconSecondary: '#FFF7ED',
  },
  {
    id: 'cat',
    label: 'Origami Cat',
    bgLight: '#CCFBF1',
    bgAccent: '#5EEAD4',
    iconPrimary: '#B45309',
    iconSecondary: '#FEF3C7',
  },
  {
    id: 'panda',
    label: 'Origami Panda',
    bgLight: '#EDE9FE',
    bgAccent: '#C4B5FD',
    iconPrimary: '#1E293B',
    iconSecondary: '#FFFFFF',
  },
  {
    id: 'butterfly',
    label: 'Origami Butterfly',
    bgLight: '#DBEAFE',
    bgAccent: '#93C5FD',
    iconPrimary: '#F43F5E',
    iconSecondary: '#FDA4AF',
  },
  {
    id: 'bird',
    label: 'Songbird',
    bgLight: '#E0E7FF',
    bgAccent: '#A5B4FC',
    iconPrimary: '#EF4444',
    iconSecondary: '#FDE047',
  },
  {
    id: 'penguin',
    label: 'Origami Penguin',
    bgLight: '#FFEDD5',
    bgAccent: '#FDBA74',
    iconPrimary: '#334155',
    iconSecondary: '#F8FAFC',
  },
  {
    id: 'bunny',
    label: 'Origami Bunny',
    bgLight: '#CFFAFE',
    bgAccent: '#67E8F9',
    iconPrimary: '#EC4899',
    iconSecondary: '#FCE7F3',
  },
  {
    id: 'turtle',
    label: 'Origami Turtle',
    bgLight: '#DCFCE7',
    bgAccent: '#86EFAC',
    iconPrimary: '#15803D',
    iconSecondary: '#BBF7D0',
  },
] as const;

export const GOOGLE_PROFILE_COLORS: readonly string[] = [
  '#4285F4', // Google Blue
  '#34A853', // Google Green
  '#FBBC04', // Google Yellow
  '#EA4335', // Google Red
  '#9334E6', // Google Purple
  '#00ACC1', // Chrome Teal
  '#F4511E', // Warm Coral
  '#E91E63', // Rose Pink
];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function resolveAvatarPreset(seed: string, avatarColor?: string): GoogleAvatarPreset {
  const baseIndex = hashSeed(seed || 'mindspark') % GOOGLE_AVATAR_PRESETS.length;
  const preset = GOOGLE_AVATAR_PRESETS[baseIndex];

  // If the learner has a specific Google-style swatch color, tint the pastel backdrop cleanly
  if (avatarColor) {
    const normalized = avatarColor.trim().toUpperCase();
    const colorMap: Record<string, { bgLight: string; bgAccent: string }> = {
      '#4285F4': { bgLight: '#DBEAFE', bgAccent: '#93C5FD' },
      '#2563EB': { bgLight: '#DBEAFE', bgAccent: '#93C5FD' },
      '#34A853': { bgLight: '#DCFCE7', bgAccent: '#86EFAC' },
      '#0D9488': { bgLight: '#CCFBF1', bgAccent: '#5EEAD4' },
      '#00ACC1': { bgLight: '#CFFAFE', bgAccent: '#67E8F9' },
      '#FBBC04': { bgLight: '#FEF9C3', bgAccent: '#FDE047' },
      '#D97706': { bgLight: '#FFEDD5', bgAccent: '#FDBA74' },
      '#EA4335': { bgLight: '#FFE4E6', bgAccent: '#FDA4AF' },
      '#F4511E': { bgLight: '#FFEDD5', bgAccent: '#FDBA74' },
      '#9334E6': { bgLight: '#EDE9FE', bgAccent: '#C4B5FD' },
      '#7C3AED': { bgLight: '#EDE9FE', bgAccent: '#C4B5FD' },
      '#E91E63': { bgLight: '#FCE7F3', bgAccent: '#F9A8D4' },
      '#DB2777': { bgLight: '#FCE7F3', bgAccent: '#F9A8D4' },
    };
    const matched = colorMap[normalized];
    if (matched) {
      return { ...preset, ...matched };
    }
  }

  return preset;
}

function PresetGlyph({ preset }: { preset: GoogleAvatarPreset }) {
  const { id, iconPrimary, iconSecondary } = preset;
  switch (id) {
    case 'fox':
      return (
        <>
          <polygon points="10,10 18,16 12,24" fill={iconPrimary} />
          <polygon points="30,10 22,16 28,24" fill={iconPrimary} />
          <polygon points="12,16 28,16 20,31" fill={iconPrimary} />
          <polygon points="15,21 25,21 20,31" fill={iconSecondary} />
          <circle cx="16.5" cy="20" r="1.4" fill="#1E293B" />
          <circle cx="23.5" cy="20" r="1.4" fill="#1E293B" />
          <circle cx="20" cy="28.5" r="1.5" fill="#1E293B" />
        </>
      );
    case 'cat':
      return (
        <>
          <polygon points="11,10 17,15 11,20" fill={iconPrimary} />
          <polygon points="29,10 23,15 29,20" fill={iconPrimary} />
          <circle cx="20" cy="22" r="9.5" fill={iconSecondary} />
          <path d="M12 19 Q20 14 28 19" fill={iconPrimary} />
          <circle cx="16.5" cy="21.5" r="1.4" fill="#1E293B" />
          <circle cx="23.5" cy="21.5" r="1.4" fill="#1E293B" />
          <polygon points="18.8,24.5 21.2,24.5 20,26.2" fill="#EC4899" />
        </>
      );
    case 'panda':
      return (
        <>
          <circle cx="12.5" cy="13.5" r="4" fill={iconPrimary} />
          <circle cx="27.5" cy="13.5" r="4" fill={iconPrimary} />
          <circle cx="20" cy="22" r="9.5" fill={iconSecondary} />
          <ellipse cx="16" cy="21" rx="2.7" ry="3.2" fill={iconPrimary} />
          <ellipse cx="24" cy="21" rx="2.7" ry="3.2" fill={iconPrimary} />
          <circle cx="16.3" cy="20.7" r="1" fill="#FFFFFF" />
          <circle cx="23.7" cy="20.7" r="1" fill="#FFFFFF" />
          <ellipse cx="20" cy="25.2" rx="2" ry="1.3" fill={iconPrimary} />
        </>
      );
    case 'butterfly':
      return (
        <>
          <polygon points="20,20 9,11 11,22" fill={iconPrimary} />
          <polygon points="20,20 31,11 29,22" fill={iconPrimary} />
          <polygon points="20,20 11,28 18,26" fill={iconSecondary} />
          <polygon points="20,20 29,28 22,26" fill={iconSecondary} />
          <rect x="18.8" y="13" width="2.4" height="14" rx="1.2" fill="#1E293B" />
        </>
      );
    case 'bird':
      return (
        <>
          <circle cx="20" cy="21" r="8.5" fill={iconPrimary} />
          <polygon points="27,19 33,21 27,23.5" fill={iconSecondary} />
          <path d="M13 21 Q18 28 24 25" fill="#B91C1C" />
          <circle cx="23" cy="18.5" r="1.5" fill="#FFFFFF" />
          <circle cx="23.4" cy="18.5" r="0.8" fill="#1E293B" />
        </>
      );
    case 'penguin':
      return (
        <>
          <ellipse cx="20" cy="22" rx="9" ry="10.5" fill={iconPrimary} />
          <ellipse cx="20" cy="24" rx="5.8" ry="7.2" fill={iconSecondary} />
          <circle cx="16.8" cy="18" r="1.3" fill="#FFFFFF" />
          <circle cx="23.2" cy="18" r="1.3" fill="#FFFFFF" />
          <polygon points="18,20.5 22,20.5 20,23.5" fill="#F97316" />
        </>
      );
    case 'bunny':
      return (
        <>
          <ellipse cx="15.5" cy="12" rx="2.6" ry="6.5" fill={iconPrimary} />
          <ellipse cx="24.5" cy="12" rx="2.6" ry="6.5" fill={iconPrimary} />
          <circle cx="20" cy="23.5" r="8.5" fill={iconSecondary} />
          <circle cx="16.8" cy="22.5" r="1.3" fill="#1E293B" />
          <circle cx="23.2" cy="22.5" r="1.3" fill="#1E293B" />
          <circle cx="20" cy="25.5" r="1.3" fill={iconPrimary} />
        </>
      );
    default:
      return (
        <>
          <circle cx="20" cy="22" r="8.5" fill={iconPrimary} />
          <circle cx="20" cy="22" r="5" fill={iconSecondary} />
          <circle cx="20" cy="11.5" r="3.5" fill="#16A34A" />
          <circle cx="18.8" cy="11" r="0.9" fill="#1E293B" />
          <circle cx="21.2" cy="11" r="0.9" fill="#1E293B" />
        </>
      );
  }
}

interface LearnerAvatarProps {
  studentId: string;
  displayName?: string;
  avatarColor?: string;
  size?: number;
  shape?: 'circle' | 'rounded';
  className?: string;
  style?: CSSProperties;
}

export function LearnerAvatar({
  studentId,
  displayName,
  avatarColor,
  size = 40,
  shape = 'circle',
  className = '',
  style,
}: LearnerAvatarProps) {
  const preset = resolveAvatarPreset(studentId || displayName || 'learner', avatarColor);
  const borderRadius = shape === 'circle' ? '999px' : '13px';

  return (
    <span
      className={`ms-google-avatar ${className}`.trim()}
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius,
        background: `linear-gradient(135deg, ${preset.bgLight} 0%, ${preset.bgLight} 54%, ${preset.bgAccent} 100%)`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
        ...style,
      }}
    >
      <svg
        viewBox="0 0 40 40"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <PresetGlyph preset={preset} />
      </svg>
    </span>
  );
}
