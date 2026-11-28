export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';

export interface Preference {
  audioEnabled: boolean;
  animationEnabled: boolean;
  difficulty: DifficultyLevel;
  rewardsEnabled: boolean;
  celebrationSoundEnabled: boolean;
  visualHighContrast: boolean;
}

export const DEFAULT_PREFERENCES: Preference = {
  audioEnabled: true,
  animationEnabled: false,
  difficulty: 'EASY',
  rewardsEnabled: true,
  celebrationSoundEnabled: false,
  visualHighContrast: true,
};

/**
 * Student profiles intentionally have NO email or password fields
 * to protect learner privacy and simplify tablet/smartboard access.
 */
export interface Student {
  id: string;
  displayName: string;
  ageGroup?: string;
  avatarColor: string;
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
  avatarColor?: string;
  notes?: string;
  preferences?: Partial<Preference>;
}

export interface UpdateStudentInput {
  displayName?: string;
  ageGroup?: string;
  avatarColor?: string;
  notes?: string;
  isActive?: boolean;
}
