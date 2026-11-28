/**
 * client/src/data/repositories
 * Responsibility: Client-side repository interfaces combining HTTP API calls
 * with IndexedDB local_cache and sync_queue fallbacks.
 */
import type {
  Activity,
  ActivityType,
  Assignment,
  Attempt,
  CreateAssignmentInput,
  CreateEducatorNoteInput,
  DifficultyLevel,
  EducatorNote,
  Preference,
  Student,
  SubmitAttemptInput,
} from '@shared/models/index.js';
import type { SessionComparisonReport, StudentProgressReport } from '@shared/types/report.types.js';

export interface IClientStudentRepository {
  listAssignedStudents(): Promise<Student[]>;
  updatePreferences(studentId: string, prefs: Partial<Preference>): Promise<Preference>;
}

export interface IClientActivityRepository {
  listActivities(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
  }): Promise<Activity[]>;
  getCachedActivity(activityId: string): Promise<Activity | undefined>;
}

export interface IClientAssignmentRepository {
  listStudentQueue(studentId: string): Promise<Assignment[]>;
  assignActivity(input: CreateAssignmentInput): Promise<Assignment>;
}

export interface IClientAttemptRepository {
  saveAttemptLocally(attempt: Attempt): Promise<void>;
  submitAttempt(input: SubmitAttemptInput): Promise<Attempt>;
  listPendingSyncAttempts(): Promise<Attempt[]>;
}

export interface IClientProgressRepository {
  getStudentReport(studentId: string): Promise<StudentProgressReport>;
  compareSessions(
    studentId: string,
    activityId: string,
    difficulty: DifficultyLevel,
  ): Promise<SessionComparisonReport>;
  addEducatorNote(input: CreateEducatorNoteInput): Promise<EducatorNote>;
}
