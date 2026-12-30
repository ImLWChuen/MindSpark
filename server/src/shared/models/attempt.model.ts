import type { DifficultyLevel } from './student.model.js';
import type { AssistanceClassification } from './telemetry.model.js';

export type AttemptStatus = 'IN_PROGRESS' | 'COMPLETED' | 'INCOMPLETE';
export type SyncState = 'SYNCED' | 'PENDING_SYNC' | 'FAILED_SYNC';
export type PracticeSource = 'CLASSROOM' | 'HOME';

export interface Session {
  id: string;
  studentId: string;
  educatorId: string;
  deviceId: string;
  source?: PracticeSource;
  startedAt: string;
  endedAt?: string;
}

export interface Response {
  id?: string;
  questionId: string;
  selectedOptionId: string;
  isCorrect: boolean;
  retryCount: number;
  responseTimeMs: number;
  answeredAt: string;
  assistanceType?: AssistanceClassification;
  hintUsed?: boolean;
}

export interface Attempt {
  id: string;
  clientId: string;
  sessionId?: string;
  assignmentId?: string;
  studentId: string;
  activityId: string;
  source?: PracticeSource;
  difficulty: DifficultyLevel;
  status: AttemptStatus;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  retries: number;
  responses: Response[];
  startedAt: string;
  completedAt?: string;
  syncState: SyncState;
}

export interface SubmitAttemptInput {
  clientId: string;
  sessionId?: string;
  assignmentId?: string;
  studentId: string;
  activityId: string;
  difficulty: DifficultyLevel;
  status: 'COMPLETED' | 'INCOMPLETE';
  responses: Response[];
  startedAt: string;
  completedAt: string;
  source?: PracticeSource;
}
