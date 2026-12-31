export type DevelopmentalTier = 'KINDERGARTEN' | 'PRIMARY' | 'TEEN';

export const DEVELOPMENTAL_TIERS: readonly DevelopmentalTier[] = [
  'KINDERGARTEN',
  'PRIMARY',
  'TEEN',
] as const;

export type LearnerQuickAuthType = 'EMOJI_PIN' | 'NUMERIC_PIN' | 'USERNAME_PIN' | 'TEACHER_QR';

export interface TierExperienceConfig {
  tier: DevelopmentalTier;
  label: string;
  ageBand: string;
  minTouchTargetPx: number;
  maxChoicesPerScreen: number;
  minChoicesPerScreen: number;
  defaultCardsPerLesson: number;
  cardCountRange: [number, number];
  estimatedMinutes: number;
  zeroTextDefault: boolean;
  autoNarrationDefault: boolean;
  wordHighlightingDefault: boolean;
  allowDragAndDrop: boolean;
  mascotEnabled: boolean;
  supportedAuthModes: LearnerQuickAuthType[];
}

export const TIER_EXPERIENCE_CONFIG: Record<DevelopmentalTier, TierExperienceConfig> = {
  KINDERGARTEN: {
    tier: 'KINDERGARTEN',
    label: 'Kindergarten (Ages 4–6)',
    ageBand: '4-6',
    minTouchTargetPx: 64,
    minChoicesPerScreen: 2,
    maxChoicesPerScreen: 3,
    defaultCardsPerLesson: 4,
    cardCountRange: [3, 4],
    estimatedMinutes: 2,
    zeroTextDefault: true,
    autoNarrationDefault: true,
    wordHighlightingDefault: false,
    allowDragAndDrop: false,
    mascotEnabled: true,
    supportedAuthModes: ['EMOJI_PIN', 'TEACHER_QR'],
  },
  PRIMARY: {
    tier: 'PRIMARY',
    label: 'Primary (Ages 7–12)',
    ageBand: '7-12',
    minTouchTargetPx: 48,
    minChoicesPerScreen: 3,
    maxChoicesPerScreen: 4,
    defaultCardsPerLesson: 6,
    cardCountRange: [5, 7],
    estimatedMinutes: 4,
    zeroTextDefault: false,
    autoNarrationDefault: false,
    wordHighlightingDefault: true,
    allowDragAndDrop: true,
    mascotEnabled: false,
    supportedAuthModes: ['NUMERIC_PIN', 'TEACHER_QR'],
  },
  TEEN: {
    tier: 'TEEN',
    label: 'Teens (Ages 13–17)',
    ageBand: '13-17',
    minTouchTargetPx: 44,
    minChoicesPerScreen: 3,
    maxChoicesPerScreen: 6,
    defaultCardsPerLesson: 10,
    cardCountRange: [8, 12],
    estimatedMinutes: 7,
    zeroTextDefault: false,
    autoNarrationDefault: false,
    wordHighlightingDefault: false,
    allowDragAndDrop: true,
    mascotEnabled: false,
    supportedAuthModes: ['USERNAME_PIN', 'TEACHER_QR'],
  },
};

export const TIER_AGE_BOUNDS: Record<DevelopmentalTier, { min: number; max: number }> = {
  KINDERGARTEN: { min: 1, max: 6 },
  PRIMARY: { min: 7, max: 12 },
  TEEN: { min: 13, max: 17 },
};

export function deriveSuggestedTier(ageGroup?: string | null): DevelopmentalTier {
  if (!ageGroup) return 'PRIMARY';
  const normalized = ageGroup.trim().toLowerCase();
  if (normalized.includes('kinder') || normalized.includes('preschool')) return 'KINDERGARTEN';
  if (normalized.includes('teen') || normalized.includes('secondary')) return 'TEEN';
  const match = normalized.match(/\d+/);
  if (!match) return 'PRIMARY';
  const minAge = Number(match[0]);
  if (Number.isNaN(minAge)) return 'PRIMARY';
  if (minAge <= 6) return 'KINDERGARTEN';
  if (minAge >= 13) return 'TEEN';
  return 'PRIMARY';
}

export function getAgeTierValidationError(
  ageGroup?: string | null,
  developmentalTier?: DevelopmentalTier | null,
): string | null {
  if (!ageGroup || !developmentalTier) return null;
  const trimmed = ageGroup.trim();
  if (!trimmed) return null;
  const rangeMatch = /^([1-9]\d{0,2})(?:\s*[-–]\s*([1-9]\d{0,2}))?$/.exec(trimmed);
  if (!rangeMatch) return null;
  const minAge = Number(rangeMatch[1]);
  const maxAge = rangeMatch[2] ? Number(rangeMatch[2]) : minAge;
  const bounds = TIER_AGE_BOUNDS[developmentalTier];
  const fitsSelectedTier =
    developmentalTier === 'TEEN'
      ? minAge >= bounds.min
      : minAge >= bounds.min && maxAge <= bounds.max;
  if (fitsSelectedTier) return null;

  const suggested = deriveSuggestedTier(trimmed);
  const selectedLabel = TIER_EXPERIENCE_CONFIG[developmentalTier].label;
  const suggestedLabel = TIER_EXPERIENCE_CONFIG[suggested].label;
  return `Age ${trimmed} does not match ${selectedLabel}. Choose ${suggestedLabel} or update the age.`;
}

export type SensoryToneProfile = 'gentle_chime' | 'mute';
export type SensoryVisualTheme =
  'soft_cream' | 'dark_slate' | 'high_contrast' | 'protanopia' | 'deuteranopia' | 'tritanopia';
export type SensoryFontFamily = 'Atkinson' | 'OpenDyslexic' | 'System';
export type SensoryInputMode = 'tap_only' | 'tap_and_drag';
export type LearnerBackgroundId =
  | 'default'
  | 'gradient_sky_lavender'
  | 'gradient_sunny_orange'
  | 'gradient_mint_sky'
  | 'gradient_peach_blossom'
  | 'scene_race_track'
  | 'scene_sunny_school'
  | 'scene_cozy_home'
  | 'scene_green_park'
  | 'scene_river'
  | 'scene_desert'
  | 'scene_sea'
  | 'scene_underwater'
  | 'scene_mountains'
  | 'scene_snow'
  | 'scene_northern_lights'
  | 'scene_autumn'
  | 'scene_winter'
  | 'scene_night_city'
  | 'scene_space';

export const LEARNER_BACKGROUNDS: readonly LearnerBackgroundId[] = [
  'default',
  'gradient_sky_lavender',
  'gradient_sunny_orange',
  'gradient_mint_sky',
  'gradient_peach_blossom',
  'scene_race_track',
  'scene_sunny_school',
  'scene_cozy_home',
  'scene_green_park',
  'scene_river',
  'scene_desert',
  'scene_sea',
  'scene_underwater',
  'scene_mountains',
  'scene_snow',
  'scene_northern_lights',
  'scene_autumn',
  'scene_winter',
  'scene_night_city',
  'scene_space',
] as const;

export const SENSORY_TONE_PROFILES: readonly SensoryToneProfile[] = [
  'gentle_chime',
  'mute',
] as const;

export const SENSORY_VISUAL_THEMES: readonly SensoryVisualTheme[] = [
  'soft_cream',
  'dark_slate',
  'high_contrast',
  'protanopia',
  'deuteranopia',
  'tritanopia',
] as const;

export const SENSORY_FONT_FAMILIES: readonly SensoryFontFamily[] = [
  'Atkinson',
  'OpenDyslexic',
  'System',
] as const;

export const SENSORY_INPUT_MODES: readonly SensoryInputMode[] = [
  'tap_only',
  'tap_and_drag',
] as const;

export const SENSORY_CONFIG_SCHEMA_VERSION = 1 as const;

export interface SensoryAudioConfig {
  narrationVol: number; // 0-100
  sfxVol: number; // 0-100
  bgmVol: number; // 0-100
  toneProfile: SensoryToneProfile;
}

export interface SensoryVisualConfig {
  theme: SensoryVisualTheme;
  fontFamily: SensoryFontFamily;
  fontScale: number; // 1.0-2.0
  reduceMotion: boolean;
  focusMode: boolean;
  homeBackground?: LearnerBackgroundId;
  /** Learner's chosen Sticker Buddy code, persisted across sessions and devices */
  favoriteBuddy?: string;
  /** Learner's equipped profile frame id */
  profileFrame?: string;
}

export interface SensoryMotorConfig {
  inputMode: SensoryInputMode;
  tapDebounceMs: number; // 300-800
}

export interface SensoryConfig {
  schemaVersion: 1;
  audio: SensoryAudioConfig;
  visual: SensoryVisualConfig;
  motor: SensoryMotorConfig;
}

export const DEFAULT_SENSORY_CONFIG: SensoryConfig = {
  schemaVersion: 1,
  audio: {
    narrationVol: 80,
    sfxVol: 40,
    bgmVol: 0,
    toneProfile: 'gentle_chime',
  },
  visual: {
    theme: 'soft_cream',
    fontFamily: 'Atkinson',
    fontScale: 1.0,
    reduceMotion: true,
    focusMode: false,
  },
  motor: {
    inputMode: 'tap_only',
    tapDebounceMs: 500,
  },
};

export interface LegacyPreferenceFlags {
  audioEnabled?: boolean;
  animationEnabled?: boolean;
  celebrationSoundEnabled?: boolean;
  visualHighContrast?: boolean;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function buildDefaultSensoryConfigFromLegacy(legacy?: LegacyPreferenceFlags): SensoryConfig {
  if (!legacy) {
    return structuredCloneSafe(DEFAULT_SENSORY_CONFIG);
  }
  return {
    schemaVersion: 1,
    audio: {
      narrationVol: legacy.audioEnabled === false ? 0 : 80,
      sfxVol: legacy.celebrationSoundEnabled ? 50 : 0,
      bgmVol: 0,
      toneProfile: legacy.celebrationSoundEnabled ? 'gentle_chime' : 'mute',
    },
    visual: {
      theme: legacy.visualHighContrast ? 'high_contrast' : 'soft_cream',
      fontFamily: 'Atkinson',
      fontScale: 1.0,
      reduceMotion: legacy.animationEnabled === true ? false : true,
      focusMode: false,
    },
    motor: {
      inputMode: 'tap_only',
      tapDebounceMs: 500,
    },
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Safely normalizes any unknown/persisted sensoryConfig payload with strict bounds
 * and guaranteed safe fallback defaults.
 */
export function normalizeSensoryConfig(
  raw: unknown,
  legacyFallback?: LegacyPreferenceFlags,
): SensoryConfig {
  const base = buildDefaultSensoryConfigFromLegacy(legacyFallback);
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const obj = raw as Record<string, unknown>;
  const audio = (obj.audio && typeof obj.audio === 'object' ? obj.audio : {}) as Record<
    string,
    unknown
  >;
  const visual = (obj.visual && typeof obj.visual === 'object' ? obj.visual : {}) as Record<
    string,
    unknown
  >;
  const motor = (obj.motor && typeof obj.motor === 'object' ? obj.motor : {}) as Record<
    string,
    unknown
  >;

  const toneProfile = SENSORY_TONE_PROFILES.includes(audio.toneProfile as SensoryToneProfile)
    ? (audio.toneProfile as SensoryToneProfile)
    : base.audio.toneProfile;
  const theme = SENSORY_VISUAL_THEMES.includes(visual.theme as SensoryVisualTheme)
    ? (visual.theme as SensoryVisualTheme)
    : base.visual.theme;
  const fontFamily = SENSORY_FONT_FAMILIES.includes(visual.fontFamily as SensoryFontFamily)
    ? (visual.fontFamily as SensoryFontFamily)
    : base.visual.fontFamily;
  const inputMode = SENSORY_INPUT_MODES.includes(motor.inputMode as SensoryInputMode)
    ? (motor.inputMode as SensoryInputMode)
    : base.motor.inputMode;
  const homeBackground = LEARNER_BACKGROUNDS.includes(visual.homeBackground as LearnerBackgroundId)
    ? (visual.homeBackground as LearnerBackgroundId)
    : undefined;

  const favoriteBuddy =
    typeof visual.favoriteBuddy === 'string' && /^[A-Z0-9_]{1,40}$/.test(visual.favoriteBuddy)
      ? visual.favoriteBuddy
      : undefined;
  const profileFrame =
    typeof visual.profileFrame === 'string' && /^[a-z0-9]{1,20}$/.test(visual.profileFrame)
      ? visual.profileFrame
      : undefined;

  return {
    schemaVersion: 1,
    audio: {
      narrationVol: Math.round(clampNumber(audio.narrationVol, 0, 100, base.audio.narrationVol)),
      sfxVol: Math.round(clampNumber(audio.sfxVol, 0, 100, base.audio.sfxVol)),
      bgmVol: Math.round(clampNumber(audio.bgmVol, 0, 100, base.audio.bgmVol)),
      toneProfile,
    },
    visual: {
      theme,
      fontFamily,
      fontScale: Number(clampNumber(visual.fontScale, 1.0, 2.0, base.visual.fontScale).toFixed(2)),
      reduceMotion:
        typeof visual.reduceMotion === 'boolean' ? visual.reduceMotion : base.visual.reduceMotion,
      focusMode: typeof visual.focusMode === 'boolean' ? visual.focusMode : base.visual.focusMode,
      ...(homeBackground ? { homeBackground } : {}),
      ...(favoriteBuddy ? { favoriteBuddy } : {}),
      ...(profileFrame ? { profileFrame } : {}),
    },
    motor: {
      inputMode,
      tapDebounceMs: Math.round(
        clampNumber(motor.tapDebounceMs, 300, 800, base.motor.tapDebounceMs),
      ),
    },
  };
}

export function validateStrictSensoryConfig(
  raw: unknown,
): { valid: true; config: SensoryConfig } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['sensoryConfig must be an object.'] };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== 1) {
    errors.push('sensoryConfig.schemaVersion must be 1.');
  }

  const audio = obj.audio as Record<string, unknown> | undefined;
  if (!audio || typeof audio !== 'object') {
    errors.push('sensoryConfig.audio is required.');
  } else {
    for (const key of ['narrationVol', 'sfxVol', 'bgmVol'] as const) {
      const val = audio[key];
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 100) {
        errors.push(`sensoryConfig.audio.${key} must be between 0 and 100.`);
      }
    }
    if (!SENSORY_TONE_PROFILES.includes(audio.toneProfile as SensoryToneProfile)) {
      errors.push('sensoryConfig.audio.toneProfile must be "gentle_chime" or "mute".');
    }
  }

  const visual = obj.visual as Record<string, unknown> | undefined;
  if (!visual || typeof visual !== 'object') {
    errors.push('sensoryConfig.visual is required.');
  } else {
    if (!SENSORY_VISUAL_THEMES.includes(visual.theme as SensoryVisualTheme)) {
      errors.push('sensoryConfig.visual.theme is not a supported theme.');
    }
    if (!SENSORY_FONT_FAMILIES.includes(visual.fontFamily as SensoryFontFamily)) {
      errors.push('sensoryConfig.visual.fontFamily must be Atkinson, OpenDyslexic, or System.');
    }
    const scale = visual.fontScale;
    if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 1.0 || scale > 2.0) {
      errors.push('sensoryConfig.visual.fontScale must be between 1.0 and 2.0.');
    }
    if (typeof visual.reduceMotion !== 'boolean') {
      errors.push('sensoryConfig.visual.reduceMotion must be boolean.');
    }
    if (typeof visual.focusMode !== 'boolean') {
      errors.push('sensoryConfig.visual.focusMode must be boolean.');
    }
    if (
      visual.homeBackground !== undefined &&
      !LEARNER_BACKGROUNDS.includes(visual.homeBackground as LearnerBackgroundId)
    ) {
      errors.push('sensoryConfig.visual.homeBackground is not a supported background.');
    }
  }

  const motor = obj.motor as Record<string, unknown> | undefined;
  if (!motor || typeof motor !== 'object') {
    errors.push('sensoryConfig.motor is required.');
  } else {
    if (!SENSORY_INPUT_MODES.includes(motor.inputMode as SensoryInputMode)) {
      errors.push('sensoryConfig.motor.inputMode must be tap_only or tap_and_drag.');
    }
    const debounce = motor.tapDebounceMs;
    if (
      typeof debounce !== 'number' ||
      !Number.isFinite(debounce) ||
      debounce < 300 ||
      debounce > 800
    ) {
      errors.push('sensoryConfig.motor.tapDebounceMs must be between 300 and 800.');
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true, config: normalizeSensoryConfig(obj) };
}

export interface StudentTierAuditEntry {
  id: string;
  studentId: string;
  previousTier: DevelopmentalTier | null;
  newTier: DevelopmentalTier;
  changedById: string;
  reason?: string;
  createdAt: string;
}

export interface SensoryProfileAuditEntry {
  id: string;
  studentId: string;
  actorId: string;
  action: 'UPDATE_SENSORY' | 'LOCK_SENSORY' | 'UNLOCK_SENSORY' | 'EDUCATOR_OVERRIDE';
  previousSnapshot?: SensoryConfig | null;
  nextSnapshot: SensoryConfig;
  locked: boolean;
  reason?: string;
  createdAt: string;
}
