/**
 * client/src/data/database_adapter
 * Responsibility: Real versioned Dexie v4 IndexedDB database instance and schema definition
 * for offline-resilient tablet/smartboard storage (ADR-0003).
 *
 * Stores are partitioned by `accountId` so switching accounts on a shared tablet never
 * exposes another learner's cached profile/preferences/assignments while safely retaining
 * unsynced learning events and attempts for their owning account.
 */
import Dexie, { type Table } from 'dexie';
import type {
  Activity,
  Assignment,
  LearningEventInput,
  LessonAssetRecord,
  Preference,
  Student,
  SubmitAttemptInput,
} from '@shared/models/index.js';

export const CLIENT_DATABASE_ADAPTER_PACKAGE = 'data.database_adapter';

export interface CachedProfileRecord {
  key: string; // `${accountId}::${studentId}`
  accountId: string;
  studentId: string;
  student: Student;
  updatedAt: string;
}

export interface CachedPreferenceRecord {
  key: string; // `${accountId}::${studentId}`
  accountId: string;
  studentId: string;
  preference: Preference;
  updatedAt: string;
}

export interface CachedAssignmentRecord {
  key: string; // `${accountId}::${assignmentId}`
  accountId: string;
  studentId: string;
  assignment: Assignment;
  updatedAt: string;
}

export interface CachedActivityRecord {
  id: string;
  code: string;
  activity: Activity;
  updatedAt: string;
}

export interface CachedMediaRecord {
  id: string;
  activityId?: string;
  studentId?: string;
  asset: LessonAssetRecord;
  dataUrl?: string;
  updatedAt: string;
}

export interface SessionCheckpointRecord {
  key: string; // `${accountId}::${studentId}::${activityId}::${difficulty}::${assignmentId}`
  accountId: string;
  studentId: string;
  activityId: string;
  difficulty: string;
  assignmentId?: string;
  currentQuestionIndex: number;
  currentRetryCount: number;
  requeuedQuestionIds: string[];
  disabledOptionIdsByQuestion: Record<string, string[]>;
  responsesJson: string;
  startedAt: string;
  pausedAt: string;
  calmCornerActive?: boolean;
}

export interface PendingEventRecord {
  eventId: string;
  accountId: string;
  studentId: string;
  timestampUtc: string;
  event: LearningEventInput;
  retryCount: number;
  nextAttemptAt: number; // epoch ms
  lastError?: string;
  enqueuedAt: string;
}

export interface PendingAttemptRecord {
  clientId: string;
  accountId: string;
  studentId: string;
  attempt: SubmitAttemptInput;
  retryCount: number;
  nextAttemptAt: number;
  lastError?: string;
  completedAt: string;
}

export interface PendingNoteRecord {
  localId: string;
  accountId: string;
  studentId: string;
  attemptId: string;
  assistanceLevel: string;
  text: string;
  createdAt: string;
}

export interface DeadLetterRecord {
  id: string;
  queueType: 'EVENT' | 'ATTEMPT' | 'NOTE';
  accountId: string;
  itemId: string;
  reason: string;
  httpStatus?: number;
  payloadSummary: string; // Non-PII structural summary for logs
  event?: LearningEventInput; // Full original event retained locally for inspection/replay
  quarantinedAt: string;
}

export class MindSparkOfflineDb extends Dexie {
  cachedProfiles!: Table<CachedProfileRecord, string>;
  cachedPreferences!: Table<CachedPreferenceRecord, string>;
  cachedAssignments!: Table<CachedAssignmentRecord, string>;
  cachedActivities!: Table<CachedActivityRecord, string>;
  cachedMedia!: Table<CachedMediaRecord, string>;
  sessionCheckpoints!: Table<SessionCheckpointRecord, string>;
  pendingEvents!: Table<PendingEventRecord, string>;
  pendingAttempts!: Table<PendingAttemptRecord, string>;
  pendingNotes!: Table<PendingNoteRecord, string>;
  deadLetterQueue!: Table<DeadLetterRecord, string>;

  constructor(dbName = 'MindSparkOfflineDb') {
    super(dbName);
    this.version(1).stores({
      cachedProfiles: '&key, accountId, studentId, updatedAt',
      cachedPreferences: '&key, accountId, studentId, updatedAt',
      cachedAssignments: '&key, accountId, studentId, updatedAt',
      cachedActivities: '&id, code, updatedAt',
      cachedMedia: '&id, activityId, studentId, updatedAt',
      sessionCheckpoints: '&key, accountId, studentId, pausedAt',
      pendingEvents: '&eventId, accountId, studentId, timestampUtc, nextAttemptAt',
      pendingAttempts: '&clientId, accountId, studentId, nextAttemptAt, completedAt',
      pendingNotes: '&localId, accountId, studentId, createdAt',
      deadLetterQueue: '&id, queueType, accountId, quarantinedAt',
    });
  }
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
  } catch {
    return false;
  }
}

let singletonDb: MindSparkOfflineDb | null = null;

export function getOfflineDb(): MindSparkOfflineDb | null {
  if (!isIndexedDbAvailable()) {
    return null;
  }
  if (!singletonDb) {
    singletonDb = new MindSparkOfflineDb();
  }
  return singletonDb;
}

export async function resetOfflineDbForTests(): Promise<void> {
  if (singletonDb) {
    await singletonDb.delete();
    singletonDb.close();
    singletonDb = null;
  }
}
