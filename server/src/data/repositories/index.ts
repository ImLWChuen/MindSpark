/**
- server/src/data/repositories
- Responsibility: Repository interfaces for users, students, preferences, activities,
- assignments, sessions, attempts, rewards, educator notes, and audit logs.
 */
import type {
  Activity,
  ActivityQuestion,
  ActivityType,
  Assignment,
  AssignmentStatus,
  AssistanceLevel,
  Attempt,
  AuditLog,
  CreateAssignmentInput,
  CreateEducatorNoteInput,
  CreateStudentInput,
  CreateUserInput,
  DifficultyLevel,
  EducatorNote,
  LearningStage,
  ObservationCategory,
  Preference,
  ProgressionLevel,
  RewardSummary,
  RewardTransaction,
  Session,
  Student,
  SubmitAttemptInput,
  UpdateStudentInput,
  UpdateUserInput,
  User,
} from '@shared/models/index.js';

export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  findByUsernameWithPassword(
    identifier: string,
  ): Promise<(User & { passwordHash: string | null }) | null>;
  findByEmail(email: string): Promise<User | null>;
  findByGoogleSub(googleSub: string): Promise<User | null>;
  findByAppleSub(appleSub: string): Promise<User | null>;
  listEducators(): Promise<User[]>;
  create(input: CreateUserInput & { passwordHash: string }): Promise<User>;
  createPendingEducator(input: {
    username: string;
    email: string;
    fullName: string;
    passwordHash?: string;
    googleSub?: string;
    appleSub?: string;
    emailVerified?: boolean;
    isPrivateEmail?: boolean;
    termsAcceptedVersion?: string;
    privacyAcceptedVersion?: string;
    legalAcceptedAt?: Date;
  }): Promise<User>;
  update(id: string, input: UpdateUserInput & { passwordHash?: string }): Promise<User>;
  linkProviderSub(
    id: string,
    provider: 'google' | 'apple',
    sub: string,
    meta?: {
      email?: string;
      emailVerified?: boolean;
      isPrivateEmail?: boolean;
      displayName?: string;
    },
  ): Promise<User>;
  createPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  consumePasswordResetTokenAndUpdatePassword(
    tokenHash: string,
    passwordHash: string,
  ): Promise<string | null>;
  deletePermanently(id: string): Promise<void>;
}

export interface IStudentRepository {
  findById(id: string): Promise<Student | null>;
  listByEducator(educatorId: string): Promise<Student[]>;
  listAll(): Promise<Student[]>;
  create(input: CreateStudentInput, assignedEducatorId?: string): Promise<Student>;
  update(
    id: string,
    input: UpdateStudentInput,
    tierAudit?: {
      actorId: string;
      previousTier: 'KINDERGARTEN' | 'PRIMARY' | 'TEEN' | null;
      reason?: string;
    },
  ): Promise<Student>;
  updatePreferences(
    studentId: string,
    prefs: Partial<Preference>,
    sensoryAudit?: {
      actorId: string;
      action?: 'UPDATE_SENSORY' | 'LOCK_SENSORY' | 'UNLOCK_SENSORY' | 'EDUCATOR_OVERRIDE';
      reason?: string;
    },
  ): Promise<Preference>;
  assignEducator(studentId: string, educatorId: string): Promise<void>;
  unassignEducator(studentId: string, educatorId: string): Promise<void>;
  isEducatorAssigned(educatorId: string, studentId: string): Promise<boolean>;
  deletePermanently(id: string): Promise<void>;
}

export interface CreateActivityInput {
  code: string;
  title: string;
  description: string;
  type: ActivityType;
  supportedDifficulties: DifficultyLevel[];
  estimatedMinutes: number;
  questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]>;
  recommendedTier?: 'KINDERGARTEN' | 'PRIMARY' | 'TEEN';
  learningStage?: LearningStage;
  ageRange?: string;
  subject?: string;
  skillCategory?: string;
  learningObjectives?: string[];
  coverImageUrl?: string;
  progressionLevels?: ProgressionLevel[];
  questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
}

export interface UpdateActivityInput {
  title?: string;
  description?: string;
  type?: ActivityType;
  supportedDifficulties?: DifficultyLevel[];
  estimatedMinutes?: number;
  questionsByDifficulty?: Record<DifficultyLevel, ActivityQuestion[]>;
  recommendedTier?: 'KINDERGARTEN' | 'PRIMARY' | 'TEEN';
  learningStage?: LearningStage;
  ageRange?: string;
  subject?: string;
  skillCategory?: string;
  learningObjectives?: string[];
  coverImageUrl?: string;
  progressionLevels?: ProgressionLevel[];
  questionsByProgression?: Partial<Record<ProgressionLevel, ActivityQuestion[]>>;
  isActive?: boolean;
}

export interface IActivityRepository {
  list(filter?: {
    type?: ActivityType;
    difficulty?: DifficultyLevel;
    learningStage?: LearningStage;
    subject?: string;
    skillCategory?: string;
    progressionLevel?: ProgressionLevel;
    summary?: boolean;
  }): Promise<Activity[]>;
  findById(id: string): Promise<Activity | null>;
  create(input: CreateActivityInput): Promise<Activity>;
  update(id: string, input: UpdateActivityInput): Promise<Activity>;
  updateAtomic?(id: string, input: UpdateActivityInput): Promise<Activity>;
  archive(id: string): Promise<void>;
}

export interface IAssignmentRepository {
  listByStudent(studentId: string): Promise<Assignment[]>;
  findById(id: string): Promise<Assignment | null>;
  create(educatorId: string, input: CreateAssignmentInput): Promise<Assignment>;
  updateStatus(id: string, status: AssignmentStatus, completedAt?: string): Promise<Assignment>;
  reorder(studentId: string, orderedAssignmentIds: string[]): Promise<Assignment[]>;
  remove(id: string): Promise<void>;
}

export interface ISessionRepository {
  create(
    studentId: string,
    educatorId: string,
    deviceId: string,
    source?: 'CLASSROOM' | 'HOME',
  ): Promise<Session>;
  end(sessionId: string): Promise<Session>;
}

export interface IAttemptRepository {
  findByClientId(clientId: string): Promise<Attempt | null>;
  findById(id: string): Promise<Attempt | null>;
  listByStudent(studentId: string): Promise<Attempt[]>;
  listByStudentActivityDifficulty(
    studentId: string,
    activityId: string,
    difficulty: DifficultyLevel,
  ): Promise<Attempt[]>;
  createFromSubmission(
    input: SubmitAttemptInput,
    metrics: { totalQuestions: number; correctCount: number; accuracy: number; retries: number },
  ): Promise<Attempt>;
  createFromSubmissionWithAssignment(
    input: SubmitAttemptInput,
    metrics: { totalQuestions: number; correctCount: number; accuracy: number; retries: number },
  ): Promise<{ attempt: Attempt; duplicate: boolean }>;
  recoverAssignmentStatusIfNotCompleted(
    assignmentId: string,
    status: AssignmentStatus,
    completedAt?: string,
  ): Promise<void>;
}

export interface IRewardRepository {
  createConfirmedRewards(
    studentId: string,
    attemptId: string,
    rewards: Array<{ rewardType: 'STAR' | 'POINT' | 'BADGE'; amount: number; badgeCode?: string }>,
  ): Promise<RewardTransaction[]>;
  getSummaryByStudent(studentId: string): Promise<RewardSummary>;
}

/** Attempt row joined with the activity, session and observation notes, for reporting. */
export interface ReportAttemptRow {
  id: string;
  sessionId?: string;
  sessionStartedAt?: string;
  sessionEndedAt?: string;
  studentId: string;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  skillCategory?: string;
  subject?: string;
  difficulty: DifficultyLevel;
  status: Attempt['status'];
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  retries: number;
  startedAt: string;
  completedAt?: string;
  educatorNotes: EducatorNote[];
  responsesSummary?: import('@shared/utils/reportingMetrics.js').ReportResponseSummaryInput;
}

/** Lightweight attempt stats used for the multi-learner overview. */
export interface OverviewAttemptRow {
  id: string;
  sessionId?: string;
  studentId: string;
  status: Attempt['status'];
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  startedAt: string;
  completedAt?: string;
  notesCount: number;
  lastNoteAt?: string;
}

export interface ReportDateWindow {
  start?: Date;
  end?: Date;
}

export interface IProgressRepository {
  addEducatorNote(
    studentId: string,
    educatorId: string,
    input: CreateEducatorNoteInput,
    auditEntry?: Omit<AuditLog, 'id' | 'createdAt'>,
  ): Promise<{ note: EducatorNote; duplicate: boolean }>;
  listNotesByAttempt(attemptId: string): Promise<EducatorNote[]>;
  findNoteById(noteId: string): Promise<EducatorNote | null>;
  findNoteByClientId(clientId: string): Promise<EducatorNote | null>;
  updateEducatorNote?(
    noteId: string,
    input: { assistanceLevel?: AssistanceLevel; category?: ObservationCategory; text?: string },
  ): Promise<EducatorNote>;
  deleteNote(noteId: string): Promise<void>;
  findAttemptOwner(attemptId: string): Promise<{ id: string; studentId: string } | null>;
  listReportAttempts(
    studentId: string,
    window?: Date | ReportDateWindow,
  ): Promise<ReportAttemptRow[]>;
  listOverviewAttempts(
    studentIds: string[],
    window?: Date | ReportDateWindow,
  ): Promise<OverviewAttemptRow[]>;
  getRewardSummary(studentId: string, window?: Date | ReportDateWindow): Promise<RewardSummary>;
}

import type { AdminAuditLogEntry } from '@shared/types/api.types.js';

export interface AuditLogQueryOptions {
  limit?: number;
  action?: string;
  query?: string;
}

export interface IAuditLogRepository {
  record(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<AuditLog>;
  listRecent?(
    options?: AuditLogQueryOptions,
  ): Promise<{ logs: AdminAuditLogEntry[]; total: number }>;
}
