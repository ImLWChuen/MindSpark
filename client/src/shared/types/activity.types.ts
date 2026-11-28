import type { Activity, ActivityType } from '../models/activity.model.js';
import type { DifficultyLevel } from '../models/student.model.js';

export interface ActivityCatalogFilter {
  type?: ActivityType;
  difficulty?: DifficultyLevel;
}

export interface ActivityCatalogResponse {
  activities: Activity[];
  total: number;
}

export interface AnswerEvaluationResult {
  questionId: string;
  isCorrect: boolean;
  shouldRetry: boolean;
  remainingRetries: number;
  feedbackType: 'POSITIVE' | 'CORRECTIVE' | 'SUPPORTIVE';
  feedbackMessage: string;
  evaluatedInMs: number;
}
