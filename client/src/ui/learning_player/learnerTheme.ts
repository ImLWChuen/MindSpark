import type { CSSProperties } from 'react';
import {
  buildDefaultSensoryConfigFromLegacy,
  deriveSuggestedTier,
  normalizeSensoryConfig,
  type DevelopmentalTier,
  type SensoryConfig,
  type SensoryVisualTheme,
  type Student,
} from '@shared/models/index.js';

export interface ResolvedLearnerTheme {
  sensoryConfig: SensoryConfig;
  theme: SensoryVisualTheme;
  tier: DevelopmentalTier;
  isReducedMotion: boolean;
  dataAttributes: {
    'data-sensory-theme': SensoryVisualTheme;
    'data-sensory-font': SensoryConfig['visual']['fontFamily'];
    'data-reduce-motion': 'true' | 'false';
    'data-focus-mode': 'true' | 'false';
    'data-dev-tier': DevelopmentalTier;
  };
  cssVars: CSSProperties;
}

/**
 * Single source of truth for resolving a learner's persisted visual theme,
 * typography, scale, motion preference, and developmental tier across all
 * learner-facing screens (Question Screen, Calm Corner, Whiteboard Drawer,
 * Reward Celebration, Emotional Check-In, and Sticker Book).
 */
export function resolveLearnerTheme(student: Student): ResolvedLearnerTheme {
  const sensoryConfig: SensoryConfig = student.preferences.sensoryConfig
    ? normalizeSensoryConfig(student.preferences.sensoryConfig)
    : buildDefaultSensoryConfigFromLegacy({
        audioEnabled: student.preferences.audioEnabled,
        animationEnabled: student.preferences.animationEnabled,
        celebrationSoundEnabled: student.preferences.celebrationSoundEnabled,
        visualHighContrast: student.preferences.visualHighContrast,
      });

  const tier: DevelopmentalTier =
    student.developmentalTier ?? deriveSuggestedTier(student.ageGroup);

  const osReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const isReducedMotion =
    Boolean(sensoryConfig.visual.reduceMotion) ||
    !student.preferences.animationEnabled ||
    osReducedMotion;

  return {
    sensoryConfig,
    theme: sensoryConfig.visual.theme,
    tier,
    isReducedMotion,
    dataAttributes: {
      'data-sensory-theme': sensoryConfig.visual.theme,
      'data-sensory-font': sensoryConfig.visual.fontFamily,
      'data-reduce-motion': isReducedMotion ? 'true' : 'false',
      'data-focus-mode': sensoryConfig.visual.focusMode ? 'true' : 'false',
      'data-dev-tier': tier,
    },
    cssVars: {
      '--ms-font-scale': String(sensoryConfig.visual.fontScale),
    } as CSSProperties,
  };
}
