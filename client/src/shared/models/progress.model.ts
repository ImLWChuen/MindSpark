import type { DifficultyLevel } from './student.model.js';

export type AssistanceLevel =
  'INDEPENDENT' | 'VERBAL_PROMPT' | 'PHYSICAL_GUIDANCE' | 'FULL_ASSISTANCE';

export interface EducatorNote {
  id: string;
  attemptId: string;
  studentId: string;
  educatorId: string;
  educatorName?: string;
  assistanceLevel: AssistanceLevel;
  text: string;
  createdAt: string;
}

export interface CreateEducatorNoteInput {
  attemptId: string;
  assistanceLevel: AssistanceLevel;
  text: string;
}

export interface ProgressRecord {
  studentId: string;
  totalAttempts: number;
  completedAttempts: number;
  incompleteAttempts: number;
  averageAccuracy: number;
  totalStarsEarned: number;
  lastSessionAt?: string;
}

export interface SessionComparisonEntry {
  attemptId: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  status: string;
  accuracy: number;
  retries: number;
  completedAt: string;
  educatorNotes: EducatorNote[];
}

export interface AuditLog {
  id: string;
  userId?: string;
  action: string;
  resource: string;
  details?: string;
  createdAt: string;
}
