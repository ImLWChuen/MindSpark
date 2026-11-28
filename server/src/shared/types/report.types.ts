import type { DifficultyLevel, Student } from '../models/student.model.js';
import type {
  EducatorNote,
  ProgressRecord,
  SessionComparisonEntry,
} from '../models/progress.model.js';
import type { RewardSummary } from '../models/reward.model.js';

export interface StudentProgressReport {
  student: Student;
  summary: ProgressRecord;
  rewards: RewardSummary;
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
  sessions: SessionComparisonEntry[];
  accuracyTrendDelta: number;
}

export interface AddEducatorNoteResponse {
  note: EducatorNote;
}
