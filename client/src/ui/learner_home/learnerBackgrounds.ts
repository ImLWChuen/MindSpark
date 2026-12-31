import type { LearnerBackgroundId } from '@shared/models/index.js';

export interface LearnerBackgroundOption {
  id: LearnerBackgroundId;
  label: string;
  kind: 'default' | 'gradient' | 'scene';
  /** CSS background preview for swatches and active canvas (gradients) */
  previewCss: string;
  /** Full canvas CSS background value when active (outside Calm Mode) */
  canvasBackground?: string;
  /** Public asset path for illustrated scene backgrounds */
  imageUrl?: string;
}

export const LEARNER_BACKGROUND_OPTIONS: readonly LearnerBackgroundOption[] = [
  {
    id: 'default',
    label: 'Theme Default',
    kind: 'default',
    previewCss: 'linear-gradient(135deg, #f4f7ff 0%, #e8efff 100%)',
  },
  {
    id: 'gradient_sky_lavender',
    label: 'Blue & Purple',
    kind: 'gradient',
    previewCss: 'linear-gradient(135deg, #ffffff 0%, #dbeafe 52%, #e9d5ff 100%)',
    canvasBackground: 'linear-gradient(155deg, #ffffff 0%, #e3f0ff 42%, #ede9fe 76%, #f8f5ff 100%)',
  },
  {
    id: 'gradient_sunny_orange',
    label: 'Sunny Orange',
    kind: 'gradient',
    previewCss: 'linear-gradient(135deg, #fef08a 0%, #fed7aa 55%, #ffffff 100%)',
    canvasBackground: 'linear-gradient(155deg, #fef9c3 0%, #ffedd5 45%, #fff7ed 78%, #ffffff 100%)',
  },
  {
    id: 'gradient_mint_sky',
    label: 'Mint Sky',
    kind: 'gradient',
    previewCss: 'linear-gradient(135deg, #d1fae5 0%, #e0f2fe 55%, #ffffff 100%)',
    canvasBackground: 'linear-gradient(155deg, #d1fae5 0%, #e0f2fe 52%, #f0f9ff 82%, #ffffff 100%)',
  },
  {
    id: 'gradient_peach_blossom',
    label: 'Soft Lavender',
    kind: 'gradient',
    previewCss: 'linear-gradient(135deg, #ede9fe 0%, #fce7f3 55%, #ffffff 100%)',
    canvasBackground: 'linear-gradient(155deg, #ede9fe 0%, #fce7f3 48%, #fff1f2 78%, #ffffff 100%)',
  },
  {
    id: 'scene_race_track',
    label: 'Race Track',
    kind: 'scene',
    previewCss: '#dcfce7',
    imageUrl: '/assets/backgrounds/bg-race-track.jpg',
  },
  {
    id: 'scene_sunny_school',
    label: 'School',
    kind: 'scene',
    previewCss: '#e0f2fe',
    imageUrl: '/assets/backgrounds/bg-sunny-school.jpg',
  },
  {
    id: 'scene_cozy_home',
    label: 'Cozy Home',
    kind: 'scene',
    previewCss: '#fef3c7',
    imageUrl: '/assets/backgrounds/bg-cozy-home.jpg',
  },
  {
    id: 'scene_green_park',
    label: 'Sunny Park',
    kind: 'scene',
    previewCss: '#d1fae5',
    imageUrl: '/assets/backgrounds/bg-green-park.jpg',
  },
  {
    id: 'scene_river',
    label: 'Rivers',
    kind: 'scene',
    previewCss: '#e0f2fe',
    imageUrl: '/assets/backgrounds/bg-river.jpg',
  },
  {
    id: 'scene_desert',
    label: 'Desert',
    kind: 'scene',
    previewCss: '#fef3c7',
    imageUrl: '/assets/backgrounds/bg-desert.jpg',
  },
  {
    id: 'scene_sea',
    label: 'Sea',
    kind: 'scene',
    previewCss: '#cffafe',
    imageUrl: '/assets/backgrounds/bg-sea.jpg',
  },
  {
    id: 'scene_underwater',
    label: 'Underwater',
    kind: 'scene',
    previewCss: '#ccfbf1',
    imageUrl: '/assets/backgrounds/bg-underwater.jpg',
  },
  {
    id: 'scene_mountains',
    label: 'Mountains',
    kind: 'scene',
    previewCss: '#e0e7ff',
    imageUrl: '/assets/backgrounds/bg-mountains.jpg',
  },
  {
    id: 'scene_snow',
    label: 'Snow',
    kind: 'scene',
    previewCss: '#f1f5f9',
    imageUrl: '/assets/backgrounds/bg-snow.jpg',
  },
  {
    id: 'scene_northern_lights',
    label: 'Northern Lights',
    kind: 'scene',
    previewCss: '#ede9fe',
    imageUrl: '/assets/backgrounds/bg-northern-lights.jpg',
  },
  {
    id: 'scene_autumn',
    label: 'Autumn',
    kind: 'scene',
    previewCss: '#ffedd5',
    imageUrl: '/assets/backgrounds/bg-autumn.jpg',
  },
  {
    id: 'scene_winter',
    label: 'Winter',
    kind: 'scene',
    previewCss: '#e0f2fe',
    imageUrl: '/assets/backgrounds/bg-winter.jpg',
  },
  {
    id: 'scene_night_city',
    label: 'Night City',
    kind: 'scene',
    previewCss: '#dbeafe',
    imageUrl: '/assets/backgrounds/bg-night-city.jpg',
  },
  {
    id: 'scene_space',
    label: 'Space',
    kind: 'scene',
    previewCss: '#ede9fe',
    imageUrl: '/assets/backgrounds/bg-space.jpg',
  },
] as const;

const STORAGE_PREFIX = 'ms_learner_home_bg_v1:';

export function getLearnerBackgroundOption(
  id?: LearnerBackgroundId | null,
): LearnerBackgroundOption {
  return LEARNER_BACKGROUND_OPTIONS.find((opt) => opt.id === id) ?? LEARNER_BACKGROUND_OPTIONS[0];
}

export function readStoredLearnerBackground(studentId: string): LearnerBackgroundId | null {
  try {
    const raw = globalThis.localStorage?.getItem(`${STORAGE_PREFIX}${studentId}`);
    if (raw && LEARNER_BACKGROUND_OPTIONS.some((opt) => opt.id === raw)) {
      return raw as LearnerBackgroundId;
    }
  } catch {
    // Storage unavailable
  }
  return null;
}

export function writeStoredLearnerBackground(studentId: string, bg: LearnerBackgroundId): void {
  try {
    globalThis.localStorage?.setItem(`${STORAGE_PREFIX}${studentId}`, bg);
  } catch {
    // Storage unavailable
  }
}
