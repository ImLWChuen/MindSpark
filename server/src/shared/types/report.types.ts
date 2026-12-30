import type { ActivityType } from '../models/activity.model.js';
import type { DevelopmentalTier } from '../models/sensory.model.js';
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

export type ProgressClassification = 'INSUFFICIENT_DATA' | 'EMERGING' | 'DEVELOPING' | 'CONSISTENT';

export interface ProgressClassificationThresholds {
  consistentMinPct: number;
  developingMinPct: number;
  minValidResponses: number;
  minDistinctSessions: number;
}

export interface SkillProgressSummary {
  skillKey: string;
  skillName: string;
  attemptsCount: number;
  completedCount: number;
  sessionsCount: number;
  totalCorrect: number;
  totalQuestions: number;
  accuracyPct: number | null;
  classification: ProgressClassification;
  classificationLabel: string;
  sufficientEvidence: boolean;
  evidenceNote: string;
  comparableDeltaPts: number | null;
  comparableSessionsCount: number;
}

export interface IndependenceBreakdown {
  totalScoredResponses: number;
  correctResponses: number;
  accuracyPct: number | null;
  knownAssistanceResponses: number;
  missingAssistanceResponses: number;
  independentResponses: number;
  independentRatePct: number | null;
  visualPromptResponses: number;
  verbalPromptResponses: number;
  gestureAssistanceResponses: number;
  physicalAssistanceResponses: number;
  guidedRetryResponses: number;
  retryResponses: number;
  totalRetries: number;
  retryRatePct: number | null;
  educatorObservationCounts: {
    totalNotes: number;
    independent: number;
    verbalPrompt: number;
    physicalGuidance: number;
    fullAssistance: number;
    byCategory: Record<string, number>;
  };
}

export interface HistoricalComparisonGroup {
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  difficulty: DifficultyLevel;
  attemptsCount: number;
  completedCount: number;
  firstAccuracyPct: number;
  latestAccuracyPct: number;
  accuracyDeltaPts: number;
  sessions: SessionComparisonEntry[];
}

export interface TeacherReportComments {
  comments: string;
  nextTeachingSteps: string;
  updatedBy?: string;
  updatedAt?: string;
}

/** Used by curriculum_service IEP goals CRUD. */
export type LearningGoalStatus =
  | 'NOT_STARTED'
  | 'INSUFFICIENT_DATA'
  | 'DEVELOPING'
  | 'MAKING_PROGRESS'
  | 'GOAL_ACHIEVED'
  | 'NEEDS_REVIEW';

export interface LearningGoalInstructionalChange {
  date: string;
  note: string;
  educatorName?: string;
  recordedBy?: string;
}

/** Performance at one activity + difficulty, the unit used for fair comparison. */
export interface ActivityProgressSummary {
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  skillCategory?: string;
  difficulty: DifficultyLevel;
  attemptsCount: number;
  completedCount: number;
  latestAttemptId: string;
  latestAccuracy: number;
  latestCorrectCount: number;
  latestTotalQuestions: number;
  latestAssistanceLevel?: AssistanceLevel;
  bestAccuracy: number;
  /** Response-weighted accuracy across COMPLETED attempts for this activity+difficulty. */
  averageAccuracy: number;
  totalCorrect?: number;
  totalQuestions?: number;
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
  /** Response-weighted accuracy across completed attempts in this session. */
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
  sourceBreakdown?: {
    classroom: { attempts: number; accuracy: number };
    home: { attempts: number; accuracy: number };
  };
  student: Student;
  assignedEducatorName?: string;
  range: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  periodLabel?: string;
  periodStartDate?: string;
  periodEndDate?: string;
  generatedAt: string;
  thresholds?: ProgressClassificationThresholds;
  summary: ProgressRecord;
  rewards?: RewardSummary;
  categories?: CategoryProgressSummary[];
  skillProgress?: SkillProgressSummary[];
  independence?: IndependenceBreakdown;
  historicalComparisons?: HistoricalComparisonGroup[];
  activities: ActivityProgressSummary[];
  sessions: SessionProgressSummary[];
  /** Every attempt in the selected range, newest first, with its observation notes. */
  recentAttempts: SessionComparisonEntry[];
  teacherComments?: TeacherReportComments;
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
  avatarEmoji?: string;
  ageGroup?: string;
  developmentalTier?: DevelopmentalTier;
  schoolLevel?: string;
  attemptsCount: number;
  completedCount: number;
  sessionsCount?: number;
  notesCount?: number;
  totalCorrect?: number;
  totalQuestions?: number;
  /** Response-weighted accuracy across completed attempts, or null when totalQuestions === 0. */
  averageAccuracy: number | null;
  lastAttemptAt?: string;
  lastObservationAt?: string;
  /** Attempts in range that do not yet have an educator observation. */
  attemptsWithoutNotes: number;
}

export interface ProgressOverviewResponse {
  range: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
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
