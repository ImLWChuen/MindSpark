/**
 * client/src/data/sync_queue
 * Responsibility: Persistent offline mutation queue for student preference updates
 * and learning session events awaiting server synchronization.
 */
import type { Preference } from '@shared/models/student.model.js';

export const CLIENT_SYNC_QUEUE_PACKAGE = 'data.sync_queue';

export type SyncQueueItem =
  | {
      id: string;
      userId: string;
      type: 'UPDATE_PREFERENCES';
      studentId: string;
      payload: Partial<Preference>;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      userId: string;
      type: 'START_SESSION';
      studentId: string;
      deviceId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      userId: string;
      type: 'END_SESSION';
      sessionId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    };

const QUEUE_KEY = 'ppdk_offline_sync_queue';
let memoryQueue: SyncQueueItem[] = [];

function readQueue(): SyncQueueItem[] {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const raw = globalThis.localStorage.getItem(QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SyncQueueItem[];
        if (Array.isArray(parsed)) {
          memoryQueue = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // Fall back to in-memory queue.
  }
  return [...memoryQueue];
}

function writeQueue(items: SyncQueueItem[]): void {
  memoryQueue = [...items];
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    }
  } catch {
    // Retain in-memory queue even if storage quota is reached.
  }
}

function makeId(): string {
  return `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const syncQueue = {
  list(userId?: string): SyncQueueItem[] {
    const items = readQueue();
    return userId ? items.filter((item) => item.userId === userId) : items;
  },

  count(userId?: string): number {
    return this.list(userId).length;
  },

  enqueuePreferenceUpdate(
    userId: string,
    studentId: string,
    patch: Partial<Preference>,
  ): SyncQueueItem {
    const items = readQueue();
    const existingIdx = items.findIndex(
      (item) =>
        item.userId === userId &&
        item.type === 'UPDATE_PREFERENCES' &&
        item.studentId === studentId,
    );

    if (existingIdx >= 0) {
      const existing = items[existingIdx];
      if (existing.type === 'UPDATE_PREFERENCES') {
        const merged: SyncQueueItem = {
          ...existing,
          payload: { ...existing.payload, ...patch },
          createdAt: new Date().toISOString(),
        };
        items[existingIdx] = merged;
        writeQueue(items);
        return merged;
      }
    }

    const next: SyncQueueItem = {
      id: makeId(),
      userId,
      type: 'UPDATE_PREFERENCES',
      studentId,
      payload: patch,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    items.push(next);
    writeQueue(items);
    return next;
  },

  enqueueStartSession(userId: string, studentId: string, deviceId: string): SyncQueueItem {
    const items = readQueue().filter(
      (item) =>
        !(item.userId === userId && item.type === 'START_SESSION' && item.deviceId === deviceId),
    );
    const next: SyncQueueItem = {
      id: makeId(),
      userId,
      type: 'START_SESSION',
      studentId,
      deviceId,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    items.push(next);
    writeQueue(items);
    return next;
  },

  enqueueEndSession(userId: string, sessionId: string): SyncQueueItem {
    const items = readQueue();
    const next: SyncQueueItem = {
      id: makeId(),
      userId,
      type: 'END_SESSION',
      sessionId,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    items.push(next);
    writeQueue(items);
    return next;
  },

  remove(id: string): void {
    writeQueue(readQueue().filter((item) => item.id !== id));
  },

  markFailed(id: string, errorMessage: string): void {
    const items = readQueue().map((item) =>
      item.id === id ? { ...item, attempts: item.attempts + 1, lastError: errorMessage } : item,
    );
    writeQueue(items);
  },

  clearUser(userId: string): void {
    writeQueue(readQueue().filter((item) => item.userId !== userId));
  },

  clearAll(): void {
    writeQueue([]);
  },
};
