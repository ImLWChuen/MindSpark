import type {
  Activity,
  ActivityType,
  LearningStage,
  ProgressionLevel,
} from '../models/activity.model.js';
import type { AssignmentStatus } from '../models/assignment.model.js';
import type { AttemptStatus } from '../models/attempt.model.js';
import type { DifficultyLevel, Student } from '../models/student.model.js';

export interface DashboardAssignmentItem {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarColor: string;
  studentAvatarEmoji?: string;
  studentAudioCuesRequired?: boolean;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  activityLearningStage?: LearningStage;
  estimatedMinutes: number;
  difficulty: DifficultyLevel;
  progressionLevel?: ProgressionLevel;
  showTutorial?: boolean;
  status: AssignmentStatus;
  queueOrder: number;
  assignedAt: string;
  completedAt?: string;
  hasInProgressAttempt: boolean;
  latestAttemptId?: string;
  latestAttemptAccuracy?: number;
}

export interface DashboardDailySession {
  date: string;
  dayLabel: string;
  fullDateLabel: string;
  completedCount: number;
}

export interface DashboardRecentActivityItem {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarColor: string;
  studentAvatarEmoji?: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  status: AttemptStatus;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  occurredAt: string;
}

export interface DashboardSummaryResponse {
  students: Student[];
  educatorsCount?: number;
  activities: Activity[];
  weeklySummary: {
    completedActivitiesCount: number;
    activeLearnersCount: number;
    periodStart: string;
    periodEnd: string;
  };
  dailySessions: {
    startDate: string;
    endDate: string;
    totalCompleted: number;
    days: DashboardDailySession[];
  };
  recentActivity: DashboardRecentActivityItem[];
  assignments: DashboardAssignmentItem[];
}
