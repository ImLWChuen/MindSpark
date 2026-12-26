import type { ActivityType } from './activity.model.js';
import type { AttemptStatus } from './attempt.model.js';
import type { DifficultyLevel } from './student.model.js';

export type AssistanceLevel =
  'INDEPENDENT' | 'VERBAL_PROMPT' | 'PHYSICAL_GUIDANCE' | 'FULL_ASSISTANCE';

export const ASSISTANCE_LEVELS: readonly AssistanceLevel[] = [
  'INDEPENDENT',
  'VERBAL_PROMPT',
  'PHYSICAL_GUIDANCE',
  'FULL_ASSISTANCE',
] as const;

/** Maximum length of an educator observation note. */
export const EDUCATOR_NOTE_MAX_LENGTH = 1000;

export interface EducatorNote {
  id: string;
  clientId?: string;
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
  clientId?: string;
  assistanceLevel: AssistanceLevel;
  text: string;
}

export interface ProgressRecord {
  studentId: string;
  totalAttempts: number;
  completedAttempts: number;
  incompleteAttempts: number;
  /** Mean accuracy (0–100) across COMPLETED attempts only; 0 when none. */
  averageAccuracy: number;
  /** Correct answers summed across completed attempts. */
  totalCorrect: number;
  /** Questions summed across completed attempts. */
  totalQuestions: number;
  totalRetries: number;
  sessionsCount: number;
  notesCount: number;
  totalStarsEarned: number;
  lastSessionAt?: string;
}

export interface SessionComparisonEntry {
  attemptId: string;
  sessionId?: string;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  difficulty: DifficultyLevel;
  status: AttemptStatus;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  retries: number;
  startedAt: string;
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
