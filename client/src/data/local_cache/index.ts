/**
 * client/src/data/local_cache
 * Responsibility: Local resilient cache (localStorage + in-memory fallback) for
 * assigned student profiles, preferences, active tablet session binding, and device ID.
 */
import type { Session, Student } from '@shared/models/index.js';

export const CLIENT_LOCAL_CACHE_PACKAGE = 'data.local_cache';

export interface ActiveSessionRecord {
  session: Session;
  student: Student;
  pendingSync?: boolean;
}

export interface CachedStudentsSnapshot {
  students: Student[];
  cachedAt: string;
}

const STUDENTS_KEY_PREFIX = 'ppdk_cache_students_';
const ACTIVE_SESSION_KEY_PREFIX = 'ppdk_cache_active_session_';
const DEVICE_ID_KEY = 'ppdk_device_id';

const memoryStore = new Map<string, string>();

function safeRead(key: string): string | null {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const value = globalThis.localStorage.getItem(key);
      if (value !== null) return value;
    }
  } catch {
    // Fall back to in-memory cache when storage is restricted.
  }
  return memoryStore.get(key) ?? null;
}

function safeWrite(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(key, value);
    }
  } catch {
    // Quota exceeded or restricted storage; in-memory copy remains intact.
  }
}

function safeRemove(key: string): void {
  memoryStore.delete(key);
  try {
    if (typeof globalThis.localStorage?.removeItem === 'function') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors.
  }
}

export const localCache = {
  getOrCreateDeviceId(): string {
    const existing = safeRead(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? `tablet-${globalThis.crypto.randomUUID().slice(0, 8)}`
        : `tablet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    safeWrite(DEVICE_ID_KEY, generated);
    return generated;
  },

  saveAssignedStudents(userId: string, students: Student[]): CachedStudentsSnapshot {
    const snapshot: CachedStudentsSnapshot = {
      students,
      cachedAt: new Date().toISOString(),
    };
    safeWrite(`${STUDENTS_KEY_PREFIX}${userId}`, JSON.stringify(snapshot));
    return snapshot;
  },

  getAssignedStudents(userId: string): CachedStudentsSnapshot | null {
    const raw = safeRead(`${STUDENTS_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as CachedStudentsSnapshot;
      if (!Array.isArray(parsed.students)) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  upsertCachedStudent(userId: string, student: Student): void {
    const current = this.getAssignedStudents(userId);
    const list = current?.students ?? [];
    const exists = list.some((item) => item.id === student.id);
    const next = exists
      ? list.map((item) => (item.id === student.id ? student : item))
      : [student, ...list];
    this.saveAssignedStudents(userId, next);
  },

  saveActiveSession(userId: string, activeSession: ActiveSessionRecord): void {
    safeWrite(`${ACTIVE_SESSION_KEY_PREFIX}${userId}`, JSON.stringify(activeSession));
  },

  getActiveSession(userId: string): ActiveSessionRecord | null {
    const raw = safeRead(`${ACTIVE_SESSION_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as ActiveSessionRecord;
      if (!parsed?.session?.id || !parsed?.student?.id) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  clearActiveSession(userId: string): void {
    safeRemove(`${ACTIVE_SESSION_KEY_PREFIX}${userId}`);
  },

  clearUserCache(userId: string): void {
    safeRemove(`${STUDENTS_KEY_PREFIX}${userId}`);
    safeRemove(`${ACTIVE_SESSION_KEY_PREFIX}${userId}`);
  },
};
