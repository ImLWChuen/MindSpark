import type { CSSProperties } from 'react';

export type AvatarPresetCategory = 'animal' | 'food' | 'item';

export const AVATAR_CATEGORIES: readonly AvatarPresetCategory[] = ['animal', 'food', 'item'];

export const AVATAR_CATEGORY_LABELS: Record<AvatarPresetCategory, string> = {
  animal: 'Animals',
  food: 'Food',
  item: 'Items',
};

export interface GoogleAvatarPreset {
  id: string;
  label: string;
  category: AvatarPresetCategory;
  bgLight: string;
  bgAccent: string;
  iconPrimary: string;
  iconSecondary: string;
}

/**
 * Google Chrome-inspired two-tone pastel profile palettes paired with calm vector graphics
 * across Animals, Food, and Items categories.
 */
export const GOOGLE_AVATAR_PRESETS: readonly GoogleAvatarPreset[] = [
  // Animals
  {
    id: 'fox',
    label: 'Fox',
    category: 'animal',
    bgLight: '#FFE4E6',
    bgAccent: '#FDA4AF',
    iconPrimary: '#EA580C',
    iconSecondary: '#FFF7ED',
  },
  {
    id: 'cat',
    label: 'Cat',
    category: 'animal',
    bgLight: '#CCFBF1',
    bgAccent: '#5EEAD4',
    iconPrimary: '#B45309',
    iconSecondary: '#FEF3C7',
  },
  {
    id: 'panda',
    label: 'Panda',
    category: 'animal',
    bgLight: '#EDE9FE',
    bgAccent: '#C4B5FD',
    iconPrimary: '#1E293B',
    iconSecondary: '#FFFFFF',
  },
  {
    id: 'bird',
    label: 'Songbird',
    category: 'animal',
    bgLight: '#E0E7FF',
    bgAccent: '#A5B4FC',
    iconPrimary: '#EF4444',
    iconSecondary: '#FDE047',
  },
  {
    id: 'bunny',
    label: 'Bunny',
    category: 'animal',
    bgLight: '#CFFAFE',
    bgAccent: '#67E8F9',
    iconPrimary: '#EC4899',
    iconSecondary: '#FCE7F3',
  },
  {
    id: 'turtle',
    label: 'Turtle',
    category: 'animal',
    bgLight: '#DCFCE7',
    bgAccent: '#86EFAC',
    iconPrimary: '#15803D',
    iconSecondary: '#BBF7D0',
  },
  {
    id: 'owl',
    label: 'Owl',
    category: 'animal',
    bgLight: '#FEF3C7',
    bgAccent: '#FCD34D',
    iconPrimary: '#7C3AED',
    iconSecondary: '#EDE9FE',
  },
  {
    id: 'penguin',
    label: 'Penguin',
    category: 'animal',
    bgLight: '#FFEDD5',
    bgAccent: '#FDBA74',
    iconPrimary: '#334155',
    iconSecondary: '#F8FAFC',
  },
  // Food
  {
    id: 'apple',
    label: 'Apple',
    category: 'food',
    bgLight: '#FEE2E2',
    bgAccent: '#FCA5A5',
    iconPrimary: '#DC2626',
    iconSecondary: '#16A34A',
  },
  {
    id: 'berry',
    label: 'Berry',
    category: 'food',
    bgLight: '#FCE7F3',
    bgAccent: '#F9A8D4',
    iconPrimary: '#DB2777',
    iconSecondary: '#15803D',
  },
  {
    id: 'orange',
    label: 'Citrus',
    category: 'food',
    bgLight: '#FFEDD5',
    bgAccent: '#FDBA74',
    iconPrimary: '#EA580C',
    iconSecondary: '#16A34A',
  },
  {
    id: 'cupcake',
    label: 'Cupcake',
    category: 'food',
    bgLight: '#EDE9FE',
    bgAccent: '#C4B5FD',
    iconPrimary: '#EC4899',
    iconSecondary: '#FDE68A',
  },
  {
    id: 'melon',
    label: 'Melon',
    category: 'food',
    bgLight: '#DCFCE7',
    bgAccent: '#86EFAC',
    iconPrimary: '#EF4444',
    iconSecondary: '#15803D',
  },
  // Items
  {
    id: 'rocket',
    label: 'Rocket',
    category: 'item',
    bgLight: '#DBEAFE',
    bgAccent: '#93C5FD',
    iconPrimary: '#2563EB',
    iconSecondary: '#F97316',
  },
  {
    id: 'star',
    label: 'Star',
    category: 'item',
    bgLight: '#FEF9C3',
    bgAccent: '#FDE047',
    iconPrimary: '#F59E0B',
    iconSecondary: '#FEF08A',
  },
  {
    id: 'book',
    label: 'Book',
    category: 'item',
    bgLight: '#CCFBF1',
    bgAccent: '#5EEAD4',
    iconPrimary: '#0F766E',
    iconSecondary: '#FFFFFF',
  },
  {
    id: 'planet',
    label: 'Planet',
    category: 'item',
    bgLight: '#E0E7FF',
    bgAccent: '#A5B4FC',
    iconPrimary: '#4F46E5',
    iconSecondary: '#FBBF24',
  },
  {
    id: 'music',
    label: 'Music',
    category: 'item',
    bgLight: '#FCE7F3',
    bgAccent: '#F9A8D4',
    iconPrimary: '#7C3AED',
    iconSecondary: '#A855F7',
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
  '#2563EB', // MindSpark Royal Blue
  '#0D9488', // Deep Teal
];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function resolveAvatarPreset(
  seed: string,
  avatarColor?: string,
  avatarPreset?: string | null,
): GoogleAvatarPreset {
  const cleanedPreset = avatarPreset?.trim().toLowerCase();
  const explicit = cleanedPreset
    ? GOOGLE_AVATAR_PRESETS.find((p) => p.id === cleanedPreset)
    : undefined;
  const baseIndex = hashSeed(seed || 'mindspark') % GOOGLE_AVATAR_PRESETS.length;
  const preset = explicit ?? GOOGLE_AVATAR_PRESETS[baseIndex];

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
    case 'turtle':
      return (
        <>
          <circle cx="20" cy="22" r="8.5" fill={iconPrimary} />
          <circle cx="20" cy="22" r="5" fill={iconSecondary} />
          <circle cx="20" cy="11.5" r="3.5" fill="#16A34A" />
          <circle cx="18.8" cy="11" r="0.9" fill="#1E293B" />
          <circle cx="21.2" cy="11" r="0.9" fill="#1E293B" />
        </>
      );
    case 'owl':
      return (
        <>
          <ellipse cx="20" cy="22" rx="9" ry="9.5" fill={iconPrimary} />
          <ellipse cx="20" cy="25" rx="5.5" ry="5" fill={iconSecondary} />
          <circle cx="16.2" cy="18" r="3" fill="#FFFFFF" />
          <circle cx="23.8" cy="18" r="3" fill="#FFFFFF" />
          <circle cx="16.2" cy="18" r="1.3" fill="#1E293B" />
          <circle cx="23.8" cy="18" r="1.3" fill="#1E293B" />
          <polygon points="18.5,20.5 21.5,20.5 20,23" fill="#F59E0B" />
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
    case 'apple':
      return (
        <>
          <path
            d="M20 13.5 C19.5 10.5 22 8.5 25 8.5 C24.5 11.5 22.5 13.5 20 13.5 Z"
            fill={iconSecondary}
          />
          <rect x="19" y="10" width="2" height="5" rx="1" fill="#78350F" />
          <path
            d="M13 17 C11 22 13.5 30 18 30 C19.2 30 19.6 29.2 20 29.2 C20.4 29.2 20.8 30 22 30 C26.5 30 29 22 27 17 C25.5 14 22.5 14 20 15.5 C17.5 14 14.5 14 13 17 Z"
            fill={iconPrimary}
          />
        </>
      );
    case 'berry':
      return (
        <>
          <path d="M14 15 Q20 11 26 15 L20 18 Z" fill={iconSecondary} />
          <path d="M13 16 C12 23 16 30 20 31 C24 30 28 23 27 16 Z" fill={iconPrimary} />
          <circle cx="17" cy="20" r="0.9" fill="#FEF08A" />
          <circle cx="23" cy="20" r="0.9" fill="#FEF08A" />
          <circle cx="20" cy="23.5" r="0.9" fill="#FEF08A" />
          <circle cx="18" cy="26.5" r="0.9" fill="#FEF08A" />
          <circle cx="22" cy="26.5" r="0.9" fill="#FEF08A" />
        </>
      );
    case 'orange':
      return (
        <>
          <path d="M20 12 C21 9.5 24 8.5 26 9.5 C24.5 11.5 22 12.5 20 12 Z" fill={iconSecondary} />
          <circle cx="20" cy="22" r="9.5" fill={iconPrimary} />
          <circle cx="20" cy="22" r="6.8" fill="#FDBA74" />
          <circle cx="20" cy="22" r="1.5" fill="#FFFFFF" />
        </>
      );
    case 'cupcake':
      return (
        <>
          <path
            d="M12 21 C12 15.5 15.5 12.5 20 12.5 C24.5 12.5 28 15.5 28 21 Z"
            fill={iconPrimary}
          />
          <circle cx="20" cy="11" r="2.2" fill="#EF4444" />
          <polygon points="13,21 27,21 24.5,30 15.5,30" fill={iconSecondary} />
          <line x1="17" y1="21.5" x2="18" y2="29.5" stroke="#D97706" strokeWidth="1.2" />
          <line x1="23" y1="21.5" x2="22" y2="29.5" stroke="#D97706" strokeWidth="1.2" />
        </>
      );
    case 'melon':
      return (
        <>
          <path d="M10 18 A10 10 0 0 0 30 18 Z" fill={iconSecondary} />
          <path d="M12.2 18 A7.8 7.8 0 0 0 27.8 18 Z" fill={iconPrimary} />
          <circle cx="17" cy="21" r="0.9" fill="#1E293B" />
          <circle cx="20" cy="23" r="0.9" fill="#1E293B" />
          <circle cx="23" cy="21" r="0.9" fill="#1E293B" />
        </>
      );
    case 'rocket':
      return (
        <>
          <path d="M20 9 C24 13 25 20 24 25 L16 25 C15 20 16 13 20 9 Z" fill={iconPrimary} />
          <polygon points="16,20 11,25 16,25" fill={iconSecondary} />
          <polygon points="24,20 29,25 24,25" fill={iconSecondary} />
          <circle cx="20" cy="17.5" r="2.5" fill="#FFFFFF" />
          <polygon points="18,25 22,25 20,30.5" fill="#FBBF24" />
        </>
      );
    case 'star':
      return (
        <>
          <polygon
            points="20,9 23.2,15.8 30.8,16.8 25.2,22 26.6,29.5 20,25.8 13.4,29.5 14.8,22 9.2,16.8 16.8,15.8"
            fill={iconPrimary}
          />
          <circle cx="20" cy="20" r="3" fill={iconSecondary} />
        </>
      );
    case 'book':
      return (
        <>
          <rect x="11" y="12" width="8.5" height="16" rx="2" fill={iconPrimary} />
          <rect x="20.5" y="12" width="8.5" height="16" rx="2" fill={iconPrimary} />
          <rect x="12.5" y="14" width="6" height="12" rx="1" fill={iconSecondary} />
          <rect x="21.5" y="14" width="6" height="12" rx="1" fill={iconSecondary} />
        </>
      );
    case 'planet':
      return (
        <>
          <circle cx="20" cy="20" r="7" fill={iconPrimary} />
          <ellipse
            cx="20"
            cy="20"
            rx="12"
            ry="3.6"
            transform="rotate(-22 20 20)"
            stroke={iconSecondary}
            strokeWidth="2.4"
            fill="none"
          />
        </>
      );
    case 'music':
    default:
      return (
        <>
          <circle cx="15" cy="26" r="3.5" fill={iconPrimary} />
          <circle cx="25" cy="24" r="3.5" fill={iconSecondary} />
          <path
            d="M18.2 26 L18.2 13 L28.2 11 L28.2 24"
            stroke={iconPrimary}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
  }
}

export function isUploadedAvatarImage(value?: string | null): value is string {
  if (!value) return false;
  return /^data:image\/(jpeg|png|webp);base64,/i.test(value.trim());
}

interface LearnerAvatarProps {
  studentId: string;
  displayName?: string;
  avatarColor?: string;
  avatarPreset?: string | null;
  size?: number;
  shape?: 'circle' | 'rounded';
  className?: string;
  style?: CSSProperties;
}

export function LearnerAvatar({
  studentId,
  displayName,
  avatarColor,
  avatarPreset,
  size = 40,
  shape = 'circle',
  className = '',
  style,
}: LearnerAvatarProps) {
  const uploadedPhoto = isUploadedAvatarImage(avatarPreset) ? avatarPreset.trim() : null;
  const preset = resolveAvatarPreset(
    studentId || displayName || 'learner',
    avatarColor,
    avatarPreset,
  );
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
        border: uploadedPhoto && avatarColor ? `2px solid ${avatarColor}` : undefined,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
        ...style,
      }}
    >
      {uploadedPhoto ? (
        <img
          src={uploadedPhoto}
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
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
      )}
    </span>
  );
}
