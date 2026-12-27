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

export const OBSERVATION_CATEGORIES = [
  'Independent performance',
  'Verbal prompting',
  'Visual prompting',
  'Gesture assistance',
  'Engagement',
  'Attention',
  'Communication',
  'Other',
] as const;

export type ObservationCategory = (typeof OBSERVATION_CATEGORIES)[number];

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
  category?: ObservationCategory;
  text: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateEducatorNoteInput {
  attemptId: string;
  clientId?: string;
  assistanceLevel: AssistanceLevel;
  category?: ObservationCategory;
  text: string;
}

export interface ProgressRecord {
  studentId: string;
  totalAttempts: number;
  completedAttempts: number;
  incompleteAttempts: number;
  /** Response-weighted accuracy (0–100) across COMPLETED scored responses; 0 when none. */
  averageAccuracy: number;
  /** Weighted accuracy (0–100, 1 decimal) or null when totalQuestions === 0. */
  weightedAccuracyPct?: number | null;
  /** Completion rate (0–100) across started attempts, or null when totalAttempts === 0. */
  completionRatePct?: number | null;
  /** Correct answers summed across completed attempts. */
  totalCorrect: number;
  /** Questions summed across completed attempts. */
  totalQuestions: number;
  totalRetries: number;
  /** Distinct learning sessions (by sessionId or local date fallback). */
  sessionsCount: number;
  notesCount: number;
  totalStarsEarned: number;
  lastSessionAt?: string;
  independentCount?: number;
  knownAssistanceCount?: number;
  missingAssistanceCount?: number;
  independentRatePct?: number | null;
  retryResponsesCount?: number;
  scoredResponsesCount?: number;
  retryRatePct?: number | null;
}

export interface SessionComparisonEntry {
  attemptId: string;
  sessionId?: string;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  skillCategory?: string;
  subject?: string;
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
