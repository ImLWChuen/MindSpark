import type { ActivityType } from '../models/activity.model.js';
import type { DifficultyLevel, Student } from '../models/student.model.js';
import type {
  AssistanceLevel,
  EducatorNote,
  ProgressRecord,
  SessionComparisonEntry,
} from '../models/progress.model.js';
import type { RewardSummary } from '../models/reward.model.js';

/** Time window applied to progress reports, measured from each attempt's start time. */
export type ReportRange = '7d' | '30d' | '90d' | 'all';

export const REPORT_RANGES: readonly ReportRange[] = ['7d', '30d', '90d', 'all'] as const;

/** Performance at one activity + difficulty, the unit used for fair comparison. */
export interface ActivityProgressSummary {
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  difficulty: DifficultyLevel;
  attemptsCount: number;
  completedCount: number;
  latestAttemptId: string;
  latestAccuracy: number;
  latestCorrectCount: number;
  latestTotalQuestions: number;
  latestAssistanceLevel?: AssistanceLevel;
  bestAccuracy: number;
  averageAccuracy: number;
  /** Latest completed accuracy minus first completed accuracy (percentage points). */
  accuracyTrendDelta: number;
  lastAttemptAt: string;
}

/** One learning session (or, for attempts recorded without a session, one calendar day). */
export interface SessionProgressSummary {
  key: string;
  sessionId?: string;
  startedAt: string;
  endedAt?: string;
  attemptsCount: number;
  completedCount: number;
  correctCount: number;
  totalQuestions: number;
  averageAccuracy: number;
  notesCount: number;
  attemptIds: string[];
}

export interface CategoryProgressSummary {
  category: ActivityType;
  attemptsCount: number;
  completedCount: number;
  averageAccuracy: number;
  totalCorrect: number;
  totalQuestions: number;
}

export interface StudentProgressReport {
  student: Student;
  range: ReportRange;
  week?: string;
  timeZone?: string;
  periodLabel?: string;
  periodStartDate?: string;
  periodEndDate?: string;
  generatedAt: string;
  summary: ProgressRecord;
  rewards: RewardSummary;
  categories?: CategoryProgressSummary[];
  activities: ActivityProgressSummary[];
  sessions: SessionProgressSummary[];
  /** Every attempt in the selected range, newest first, with its observation notes. */
  recentAttempts: SessionComparisonEntry[];
}

export interface SessionComparisonQuery {
  studentId: string;
  activityId: string;
  difficulty: DifficultyLevel;
}

export interface SessionComparisonReport {
  studentId: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  /** Attempts at the same activity and difficulty, oldest first. */
  sessions: SessionComparisonEntry[];
  accuracyTrendDelta: number;
}

export interface LearnerProgressOverviewItem {
  studentId: string;
  displayName: string;
  avatarColor: string;
  ageGroup?: string;
  attemptsCount: number;
  completedCount: number;
  /** Mean accuracy across completed attempts, or null when there are none. */
  averageAccuracy: number | null;
  lastAttemptAt?: string;
  /** Attempts in range that do not yet have an educator observation. */
  attemptsWithoutNotes: number;
}

export interface ProgressOverviewResponse {
  range: ReportRange;
  week?: string;
  timeZone?: string;
  periodLabel?: string;
  periodStartDate?: string;
  periodEndDate?: string;
  generatedAt: string;
  learners: LearnerProgressOverviewItem[];
}

export interface AddEducatorNoteResponse {
  note: EducatorNote;
  duplicate?: boolean;
}
