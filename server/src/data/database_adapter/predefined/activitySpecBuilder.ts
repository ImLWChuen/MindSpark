import type {
  ActivityQuestion,
  ActivityType,
  DevelopmentalTier,
  DifficultyLevel,
  LearningStage,
  ProgressionLevel,
} from '@shared/models/index.js';

export interface PredefinedActivitySpec {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  recommendedTier: DevelopmentalTier;
  learningStage: LearningStage;
  ageRange: string;
  subject: string;
  skillCategory: string;
  learningObjectives: string[];
  coverImageUrl: string;
  progressionLevels: ProgressionLevel[];
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
  questionsByProgression: Record<ProgressionLevel, ActivityQuestion[]>;
}

export function buildProgressionActivity(spec: {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  estimatedMinutes: number;
  recommendedTier: DevelopmentalTier;
  learningStage: LearningStage;
  ageRange: string;
  subject: string;
  skillCategory: string;
  learningObjectives: string[];
  coverImageUrl: string;
  starting: ActivityQuestion[];
  developing: ActivityQuestion[];
  applying: ActivityQuestion[];
  extending: ActivityQuestion[];
}): PredefinedActivitySpec {
  return {
    code: spec.code,
    title: spec.title,
    description: spec.description,
    type: spec.type,
    supportedDifficulties: ['EASY', 'MEDIUM', 'HARD'],
    estimatedMinutes: spec.estimatedMinutes,
    recommendedTier: spec.recommendedTier,
    learningStage: spec.learningStage,
    ageRange: spec.ageRange,
    subject: spec.subject,
    skillCategory: spec.skillCategory,
    learningObjectives: spec.learningObjectives,
    coverImageUrl: spec.coverImageUrl,
    progressionLevels: ['STARTING', 'DEVELOPING', 'APPLYING', 'EXTENDING'],
    questionsByDifficulty: {
      EASY: spec.starting,
      MEDIUM: [...spec.developing, ...spec.applying],
      HARD: spec.extending,
    },
    questionsByProgression: {
      STARTING: spec.starting,
      DEVELOPING: spec.developing,
      APPLYING: spec.applying,
      EXTENDING: spec.extending,
    },
  };
}
