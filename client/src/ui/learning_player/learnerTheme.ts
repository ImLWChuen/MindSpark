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

export interface EffectiveCalmAudioState {
  /** Whether spoken instructions / TTS are enabled for the learner (never globally silenced). */
  narrationEnabled: boolean;
  /** Whether questions automatically narrate on load (suppressed in Calm Mode unless audioCuesRequired). */
  autoPlayNarration: boolean;
  /** Effective narration volume (0-100), enforcing minimum volume when audioCuesRequired is true. */
  narrationVol: number;
  /** Decorative sound effects (disabled in Calm Mode). */
  sfxEnabled: boolean;
  /** Background music (disabled in Calm Mode). */
  bgmEnabled: boolean;
  /** Celebration sound effects (disabled in Calm Mode). */
  celebrationSoundEnabled: boolean;
}

export interface ResolvedLearnerTheme {
  sensoryConfig: SensoryConfig;
  theme: SensoryVisualTheme;
  tier: DevelopmentalTier;
  isCalmMode: boolean;
  isReducedMotion: boolean;
  effectiveAudio: EffectiveCalmAudioState;
  dataAttributes: {
    'data-sensory-theme': SensoryVisualTheme;
    'data-sensory-font': SensoryConfig['visual']['fontFamily'];
    'data-reduce-motion': 'true' | 'false';
    'data-focus-mode': 'true' | 'false';
    'data-calm-mode': 'true' | 'false';
    'data-dev-tier': DevelopmentalTier;
  };
  cssVars: CSSProperties;
}

export interface ResolveLearnerThemeOptions {
  /** When true, derives personalised Calm Mode adaptations without mutating saved preferences. */
  calmMode?: boolean;
}

/**
 * Single source of truth for resolving a learner's persisted visual theme,
 * typography, scale, motion preference, audio rules, Calm Mode adaptations,
 * and developmental tier across all learner-facing screens.
 *
 * Precedence rules when Calm Mode is active:
 * 1. Learner's saved visual theme, contrast, font family, and font scale are ALWAYS preserved.
 * 2. Decorative animations, background music, decorative SFX, and unexpected auto-playback are suppressed.
 * 3. Educational spoken instructions (TTS) and Audio Required profiles remain available at saved volume.
 * 4. Saved student preferences are never overwritten when toggling Calm Mode.
 */
export function resolveLearnerTheme(
  student: Student,
  options?: ResolveLearnerThemeOptions,
): ResolvedLearnerTheme {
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

  const isCalmMode = Boolean(options?.calmMode);

  const isReducedMotion =
    isCalmMode ||
    Boolean(sensoryConfig.visual.reduceMotion) ||
    !student.preferences.animationEnabled ||
    osReducedMotion;

  const audioCuesRequired = Boolean(student.audioCuesRequired);
  const narrationEnabled = audioCuesRequired || Boolean(student.preferences.audioEnabled);
  const narrationVol = audioCuesRequired
    ? Math.max(sensoryConfig.audio.narrationVol, 80)
    : sensoryConfig.audio.narrationVol;

  const effectiveAudio: EffectiveCalmAudioState = {
    narrationEnabled,
    // Suppress unexpected automatic audio playback in Calm Mode unless audio cues are required;
    // Listen Again remains available on demand whenever narrationEnabled is true.
    autoPlayNarration: isCalmMode ? audioCuesRequired : narrationEnabled,
    narrationVol,
    sfxEnabled:
      !isCalmMode && sensoryConfig.audio.sfxVol > 0 && sensoryConfig.audio.toneProfile !== 'mute',
    bgmEnabled: !isCalmMode && sensoryConfig.audio.bgmVol > 0,
    celebrationSoundEnabled:
      !isCalmMode &&
      Boolean(student.preferences.rewardsEnabled) &&
      Boolean(student.preferences.celebrationSoundEnabled),
  };

  return {
    sensoryConfig,
    theme: sensoryConfig.visual.theme,
    tier,
    isCalmMode,
    isReducedMotion,
    effectiveAudio,
    dataAttributes: {
      'data-sensory-theme': sensoryConfig.visual.theme,
      'data-sensory-font': sensoryConfig.visual.fontFamily,
      'data-reduce-motion': isReducedMotion ? 'true' : 'false',
      'data-focus-mode': isCalmMode || sensoryConfig.visual.focusMode ? 'true' : 'false',
      'data-calm-mode': isCalmMode ? 'true' : 'false',
      'data-dev-tier': tier,
    },
    cssVars: {
      '--ms-font-scale': String(sensoryConfig.visual.fontScale),
    } as CSSProperties,
  };
}
