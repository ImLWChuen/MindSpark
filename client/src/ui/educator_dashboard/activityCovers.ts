import type { Activity, ActivityType } from '@shared/models/index.js';

export interface ActivityCoverAsset {
  src: string;
  alt: string;
  accentBg: string;
  accentColor: string;
}

const COVER_BY_CODE: Record<string, ActivityCoverAsset> = {
  'LIT-01': {
    src: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=720&q=80',
    alt: 'Colourful wooden alphabet blocks arranged for letter matching',
    accentBg: '#EFF6FF',
    accentColor: '#0066CC',
  },
  'LIT-02': {
    src: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=720&q=80',
    alt: 'Open storybook pages for everyday action words',
    accentBg: '#EFF6FF',
    accentColor: '#0066CC',
  },
  'NUM-01': {
    src: 'https://images.unsplash.com/photo-1596495577886-d920f1fb7238?auto=format&fit=crop&w=720&q=80',
    alt: 'Wooden counting abacus beads for numeracy practice',
    accentBg: '#ECFDF5',
    accentColor: '#059669',
  },
  'NUM-02': {
    src: 'https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=720&q=80',
    alt: 'Colourful stacked blocks for comparing quantities',
    accentBg: '#ECFDF5',
    accentColor: '#059669',
  },
  'VIS-01': {
    src: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=720&q=80',
    alt: 'Wooden geometric shapes and colours for visual matching',
    accentBg: '#F5F3FF',
    accentColor: '#6D28D9',
  },
  'VIS-02': {
    src: 'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=720&q=80',
    alt: 'Friendly smiling child representing emotion recognition',
    accentBg: '#FFF7ED',
    accentColor: '#C2410C',
  },
};

const COVER_BY_TYPE: Record<ActivityType, ActivityCoverAsset> = {
  LITERACY: {
    src: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=720&q=80',
    alt: 'Literacy books and study desk',
    accentBg: '#EFF6FF',
    accentColor: '#0066CC',
  },
  NUMERACY: {
    src: 'https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=720&q=80',
    alt: 'Numeracy counting objects and tiles',
    accentBg: '#ECFDF5',
    accentColor: '#059669',
  },
  VISUAL_MATCHING: {
    src: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=720&q=80',
    alt: 'Colourful art and visual matching materials',
    accentBg: '#F5F3FF',
    accentColor: '#6D28D9',
  },
};

export function resolveActivityCover(
  activity: Pick<Activity, 'code' | 'type' | 'title' | 'coverImageUrl' | 'learningStage'>,
): ActivityCoverAsset {
  if (activity.coverImageUrl) {
    const byType = COVER_BY_TYPE[activity.type];
    return {
      ...byType,
      src: activity.coverImageUrl,
      alt: `${activity.title} cover image`,
    };
  }
  const byCode = COVER_BY_CODE[activity.code.trim().toUpperCase()];
  if (byCode) return byCode;
  const byType = COVER_BY_TYPE[activity.type];
  return {
    ...byType,
    alt: `${activity.title} cover image`,
  };
}
