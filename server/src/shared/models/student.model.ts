import type { DevelopmentalTier, SensoryConfig } from './sensory.model.js';

export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';

export const SCHOOL_LEVELS = [
  'Preschool',
  'Standard 1',
  'Standard 2',
  'Standard 3',
  'Standard 4',
  'Standard 5',
  'Standard 6',
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4',
  'Form 5',
] as const;

export type SchoolLevel = (typeof SCHOOL_LEVELS)[number];

export interface LearnerAccommodations {
  spokenInstructions: boolean;
  visualPrompts: boolean;
  repeatInstructions: boolean;
  reducedAnswerChoices: boolean;
  additionalResponseTimeMs: number;
  simplifiedWording: boolean;
  tapOnlyInteraction: boolean;
  optionalDragInteraction: boolean;
}

export const DEFAULT_LEARNER_ACCOMMODATIONS: LearnerAccommodations = {
  spokenInstructions: true,
  visualPrompts: true,
  repeatInstructions: true,
  reducedAnswerChoices: false,
  additionalResponseTimeMs: 0,
  simplifiedWording: false,
  tapOnlyInteraction: true,
  optionalDragInteraction: false,
};

export function normalizeLearnerAccommodations(
  raw: Partial<LearnerAccommodations> | null | undefined,
  audioCuesRequired = false,
): LearnerAccommodations {
  const tapOnly = raw?.tapOnlyInteraction ?? DEFAULT_LEARNER_ACCOMMODATIONS.tapOnlyInteraction;
  return {
    spokenInstructions: audioCuesRequired
      ? true
      : (raw?.spokenInstructions ?? DEFAULT_LEARNER_ACCOMMODATIONS.spokenInstructions),
    visualPrompts: raw?.visualPrompts ?? DEFAULT_LEARNER_ACCOMMODATIONS.visualPrompts,
    repeatInstructions:
      raw?.repeatInstructions ?? DEFAULT_LEARNER_ACCOMMODATIONS.repeatInstructions,
    reducedAnswerChoices:
      raw?.reducedAnswerChoices ?? DEFAULT_LEARNER_ACCOMMODATIONS.reducedAnswerChoices,
    additionalResponseTimeMs:
      typeof raw?.additionalResponseTimeMs === 'number' &&
      Number.isFinite(raw.additionalResponseTimeMs)
        ? Math.max(0, Math.min(30000, Math.round(raw.additionalResponseTimeMs)))
        : 0,
    simplifiedWording: raw?.simplifiedWording ?? DEFAULT_LEARNER_ACCOMMODATIONS.simplifiedWording,
    tapOnlyInteraction: tapOnly,
    optionalDragInteraction: tapOnly
      ? false
      : (raw?.optionalDragInteraction ?? DEFAULT_LEARNER_ACCOMMODATIONS.optionalDragInteraction),
  };
}

export interface Preference {
  audioEnabled: boolean;
  animationEnabled: boolean;
  difficulty: DifficultyLevel;
  rewardsEnabled: boolean;
  celebrationSoundEnabled: boolean;
  visualHighContrast: boolean;
  sensoryConfig?: SensoryConfig;
  sensoryLocked?: boolean;
  sensoryLockedById?: string | null;
  sensoryLockedAt?: string | null;
}

export const DEFAULT_PREFERENCES: Preference = {
  audioEnabled: true,
  animationEnabled: false,
  difficulty: 'EASY',
  rewardsEnabled: true,
  celebrationSoundEnabled: false,
  visualHighContrast: false,
};

/**
 * Student profiles intentionally have NO email or password fields
 * to protect learner privacy and simplify tablet/smartboard access.
 */
export interface Student {
  id: string;
  displayName: string;
  ageGroup?: string;
  developmentalTier?: DevelopmentalTier;
  tierOverridden?: boolean;
  schoolLevel?: string;
  audioCuesRequired?: boolean;
  accommodations?: LearnerAccommodations;
  classroomGroup?: string;
  avatarEmoji?: string;
  avatarColor: string;
  hasActiveQr?: boolean;
  notes?: string;
  isActive: boolean;
  preferences: Preference;
  assignedEducators: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateStudentInput {
  displayName: string;
  ageGroup?: string;
  developmentalTier?: DevelopmentalTier;
  schoolLevel?: string;
  audioCuesRequired?: boolean;
  accommodations?: Partial<LearnerAccommodations>;
  classroomGroup?: string;
  avatarEmoji?: string;
  avatarColor?: string;
  notes?: string;
  preferences?: Partial<Preference>;
}

export interface UpdateStudentInput {
  displayName?: string;
  ageGroup?: string;
  developmentalTier?: DevelopmentalTier;
  tierOverrideReason?: string;
  schoolLevel?: string | null;
  audioCuesRequired?: boolean;
  accommodations?: Partial<LearnerAccommodations>;
  classroomGroup?: string | null;
  avatarEmoji?: string | null;
  avatarColor?: string;
  notes?: string;
  isActive?: boolean;
}
