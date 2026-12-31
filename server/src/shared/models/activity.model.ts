import type { DevelopmentalTier } from './sensory.model.js';
import type { DifficultyLevel } from './student.model.js';

export type ActivityType = 'LITERACY' | 'NUMERACY' | 'VISUAL_MATCHING';

export const LEARNING_STAGES = ['EARLY_YEARS', 'PRIMARY', 'SECONDARY'] as const;
export type LearningStage = (typeof LEARNING_STAGES)[number];

export interface LearningStageDefinition {
  stage: LearningStage;
  label: string;
  defaultAgeRange: string;
  malaysianSchoolYears: string;
  minAge: number;
  maxAge: number;
  defaultTier: DevelopmentalTier;
}

export const LEARNING_STAGE_CONFIG: Record<LearningStage, LearningStageDefinition> = {
  EARLY_YEARS: {
    stage: 'EARLY_YEARS',
    label: 'Early Years',
    defaultAgeRange: '3-6',
    malaysianSchoolYears: 'Preschool',
    minAge: 3,
    maxAge: 6,
    defaultTier: 'KINDERGARTEN',
  },
  PRIMARY: {
    stage: 'PRIMARY',
    label: 'Primary',
    defaultAgeRange: '7-12',
    malaysianSchoolYears: 'Standard 1 to 6',
    minAge: 7,
    maxAge: 12,
    defaultTier: 'PRIMARY',
  },
  SECONDARY: {
    stage: 'SECONDARY',
    label: 'Secondary',
    defaultAgeRange: '13-17',
    malaysianSchoolYears: 'Form 1 to 5',
    minAge: 13,
    maxAge: 17,
    defaultTier: 'TEEN',
  },
};

export const PROGRESSION_LEVELS = ['STARTING', 'DEVELOPING', 'APPLYING', 'EXTENDING'] as const;
export type ProgressionLevel = (typeof PROGRESSION_LEVELS)[number];

export const PROGRESSION_LEVEL_LABELS: Record<ProgressionLevel, string> = {
  STARTING: 'Starting',
  DEVELOPING: 'Developing',
  APPLYING: 'Applying',
  EXTENDING: 'Extending',
};

export function mapProgressionToDifficulty(level: ProgressionLevel): DifficultyLevel {
  if (level === 'STARTING') return 'EASY';
  if (level === 'DEVELOPING' || level === 'APPLYING') return 'MEDIUM';
  return 'HARD';
}

export function mapDifficultyToProgression(difficulty: DifficultyLevel): ProgressionLevel {
  if (difficulty === 'EASY') return 'STARTING';
  if (difficulty === 'MEDIUM') return 'DEVELOPING';
  return 'EXTENDING';
}

export interface ActivityOption {
  id: string;
  label: string;
  visualSymbol?: string;
  colorHex?: string;
  audioText?: string;
}

export interface ActivityQuestion {
  id: string;
  promptText: string;
  simplifiedPromptText?: string;
  promptAudioText?: string;
  promptVisual?: string;
  options: ActivityOption[];
  correctOptionId: string;
  hintText?: string;
  maxRetries: number;
  interactionHint?: 'TAP' | 'DRAG_OR_TAP' | 'SEQUENCE' | 'FILL_BLANK';
}

export interface Activity {
  id: string;
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
  questionCountsByDifficulty?: Partial<Record<DifficultyLevel, number>>;
  isSummary?: boolean;
  recommendedTier?: DevelopmentalTier;
  learningStage?: LearningStage;
  ageRange?: string;
  subject?: string;
  skillCategory?: string;
  learningObjectives?: string[];
  coverImageUrl?: string;
  progressionLevels?: ProgressionLevel[];
  questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
  isActive: boolean;
}

export function getActivityQuestionCount(
  activity: Pick<Activity, 'questionsByDifficulty' | 'questionCountsByDifficulty'>,
  difficulty: DifficultyLevel,
): number {
  const loaded = activity.questionsByDifficulty?.[difficulty]?.length ?? 0;
  if (loaded > 0) return loaded;
  return activity.questionCountsByDifficulty?.[difficulty] ?? 0;
}

export function isActivitySummaryOnly(activity: Pick<Activity, 'isSummary'>): boolean {
  return Boolean(activity.isSummary);
}

export function toActivitySummary(activity: Activity): Activity {
  return {
    ...activity,
    questionCountsByDifficulty: {
      EASY: getActivityQuestionCount(activity, 'EASY'),
      MEDIUM: getActivityQuestionCount(activity, 'MEDIUM'),
      HARD: getActivityQuestionCount(activity, 'HARD'),
    },
    questionsByDifficulty: { EASY: [], MEDIUM: [], HARD: [] },
    questionsByProgression: undefined,
    isSummary: true,
  };
}

export function resolveActivityLearningStage(
  activity: Pick<Activity, 'learningStage' | 'recommendedTier'>,
): LearningStage {
  if (activity.learningStage) return activity.learningStage;
  if (activity.recommendedTier === 'KINDERGARTEN') return 'EARLY_YEARS';
  if (activity.recommendedTier === 'TEEN') return 'SECONDARY';
  return 'PRIMARY';
}

export function resolveQuestionsForProgression(
  activity: Pick<Activity, 'questionsByDifficulty' | 'questionsByProgression'>,
  progression: ProgressionLevel,
): ActivityQuestion[] {
  const direct = activity.questionsByProgression?.[progression];
  if (direct && direct.length > 0) return direct;
  const fallbackDiff = mapProgressionToDifficulty(progression);
  const byDiff = activity.questionsByDifficulty[fallbackDiff];
  if (byDiff && byDiff.length > 0) return byDiff;
  return (
    activity.questionsByDifficulty.EASY ??
    activity.questionsByDifficulty.MEDIUM ??
    activity.questionsByDifficulty.HARD ??
    []
  );
}
