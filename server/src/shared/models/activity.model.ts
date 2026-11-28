import type { DifficultyLevel } from './student.model.js';

export type ActivityType = 'LITERACY' | 'NUMERACY' | 'VISUAL_MATCHING';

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
  promptAudioText?: string;
  promptVisual?: string;
  options: ActivityOption[];
  correctOptionId: string;
  hintText?: string;
  maxRetries: number;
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
  isActive: boolean;
}
