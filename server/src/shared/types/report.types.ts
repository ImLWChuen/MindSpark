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
}

export interface LearningGoalEvidencePoint {
  date: string;
  label: string;
  accuracyPct: number;
  independentPct: number | null;
  correctCount: number;
  totalQuestions: number;
  difficulty: DifficultyLevel;
}

export interface LearningGoalProgressSummary {
  id: string;
  title: string;
  domain: string;
  learningObjective: string;
  standardId?: string;
  baselinePct?: number | null;
  latestAccuracyPct: number | null;
  latestCorrectCount: number;
  latestTotalQuestions: number;
  targetMasteryPct: number;
  requiredIndependenceLevel: AssistanceLevel;
  requiredIndependencePct?: number | null;
  measurementMethod: string;
  observationFrequency: string;
  masteryCriterion: string;
  minSessionsRequired: number;
  minObservationsRequired: number;
  targetDate?: string;
  observationsCount: number;
  sessionsCount: number;
  totalCorrect: number;
  totalQuestions: number;
  independenceRatePct: number | null;
  independentCount: number;
  knownAssistanceCount: number;
  changeOverTimeDelta: number | null;
  status: LearningGoalStatus;
  statusReason: string;
  parentSharingApproved: boolean;
  instructionalChanges: LearningGoalInstructionalChange[];
  evidencePoints: LearningGoalEvidencePoint[];
}

export interface AssistanceBreakdownSummary {
  totalScoredResponses: number;
  correctResponses: number;
  weightedAccuracyPct: number | null;
  knownAssistanceResponses: number;
  missingAssistanceResponses: number;
  independentResponses: number;
  independentRatePct: number | null;
  hintOrVisualPromptResponses: number;
  guidedRetryResponses: number;
  retryResponses: number;
  retryRatePct: number | null;
  educatorObservedCounts: {
    totalNotes: number;
    independent: number;
    verbalPrompt: number;
    physicalGuidance: number;
    fullAssistance: number;
  };
}

export interface DomainSkillProgressSummary {
  domainKey: string;
  domainLabel: string;
  attemptsCount: number;
  completedCount: number;
  sessionsCount: number;
  observationsCount: number;
  totalCorrect: number;
  totalQuestions: number;
  weightedAccuracyPct: number | null;
  independentResponses: number;
  knownAssistanceResponses: number;
  independentRatePct: number | null;
  baselinePct: number | null;
  latestPct: number | null;
  changeDelta: number | null;
  sufficientTrendData: boolean;
  trendNotice: string;
  comparableDifficultiesCount: number;
}

export interface AccommodationsSummaryItem {
  key: string;
  category: 'visual' | 'audio' | 'motor' | 'learning';
  labelEn: string;
  labelMs: string;
  technicalDetail?: string;
}

export interface ApprovedHomePracticeItem {
  code: string;
  title: string;
  domain: string;
  skillPractised: string;
  estimatedMinutes: number;
  description: string;
  materialsNeeded: string;
  adultSupportLevel: string;
  approvedForParents: boolean;
}

export interface ReportNarrativeSummary {
  strengths: string;
  emergingSkills: string;
  continuedPractice: string;
  nextTeachingFocus: string;
  editedByTeacher?: boolean;
  updatedAt?: string;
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
  /** Response-weighted accuracy across completed attempts in this category. */
  averageAccuracy: number;
  totalCorrect: number;
  totalQuestions: number;
}

export interface StudentProgressReport {
  student: Student;
  range: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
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
  assistanceBreakdown?: AssistanceBreakdownSummary;
  skillDomains?: DomainSkillProgressSummary[];
  learningGoals?: LearningGoalProgressSummary[];
  accommodationsSummary?: AccommodationsSummaryItem[];
  narrativeSummary?: ReportNarrativeSummary;
  homePracticeRecommendations?: ApprovedHomePracticeItem[];
  homePracticeApprovedForParents?: boolean;
  homePracticeApprovedBy?: string;
  homePracticeApprovedAt?: string;
  dataQualityNotices?: string[];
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
  activeGoalsCount?: number;
  achievedGoalsCount?: number;
  goalProgressLabel?: string;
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
  totals?: {
    activeLearnersCount: number;
    totalLearnersCount: number;
    sessionsCount: number;
    completedAttempts: number;
    totalAttempts: number;
    observationsCount: number;
  };
  learners: LearnerProgressOverviewItem[];
}

export interface AddEducatorNoteResponse {
  note: EducatorNote;
  duplicate?: boolean;
}
