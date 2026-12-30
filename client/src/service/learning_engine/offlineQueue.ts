import type { SubmitAttemptInput } from '@shared/models/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

const OFFLINE_QUEUE_PREFIX = 'ppdk_offline_attempt_queue';
const memoryQueues = new Map<string, SubmitAttemptInput[]>();

function queueStorageKey(studentId?: string): string {
  return studentId ? `${OFFLINE_QUEUE_PREFIX}:${studentId}` : OFFLINE_QUEUE_PREFIX;
}

function readQueue(studentId?: string): SubmitAttemptInput[] {
  if (!studentId) {
    const merged = new Map<string, SubmitAttemptInput>();
    for (const [key, items] of memoryQueues)
      if (key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`))
        for (const item of items) merged.set(item.clientId, item);
    try {
      if (typeof globalThis.localStorage?.length === 'number')
        for (let i = 0; i < globalThis.localStorage.length; i++) {
          const key = globalThis.localStorage.key(i);
          if (!key?.startsWith(`${OFFLINE_QUEUE_PREFIX}:`)) continue;
          const parsed = JSON.parse(globalThis.localStorage.getItem(key) ?? '[]');
          if (Array.isArray(parsed))
            for (const item of parsed as SubmitAttemptInput[]) merged.set(item.clientId, item);
        }
    } catch {
      /* keep the in-memory entries */
    }
    return [...merged.values()];
  }
  const key = queueStorageKey(studentId);
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const raw = globalThis.localStorage.getItem(key);
      if (!raw) return [...(memoryQueues.get(key) ?? [])];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryQueues.set(key, parsed as SubmitAttemptInput[]);
        return [...parsed] as SubmitAttemptInput[];
      }
      return [];
    }
  } catch (err) {
    clientLogger.warn('learning_engine.offline_queue_read_failed', {
      message: err instanceof Error ? err.message : 'Storage read failed',
    });
  }
  return [...(memoryQueues.get(key) ?? [])];
}

function writeQueue(items: SubmitAttemptInput[], studentId?: string): void {
  const key = queueStorageKey(studentId);
  memoryQueues.set(key, [...items]);
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(key, JSON.stringify(items));
    }
  } catch (err) {
    clientLogger.warn('learning_engine.offline_queue_write_failed', {
      message: err instanceof Error ? err.message : 'Storage write failed',
    });
  }
}

export function getOfflineAttemptQueue(studentId?: string): SubmitAttemptInput[] {
  return readQueue(studentId);
}

export function enqueueOfflineAttempt(input: SubmitAttemptInput): SubmitAttemptInput[] {
  const queue = readQueue(input.studentId);
  const exists = queue.some((item) => item.clientId === input.clientId);
  const next = exists
    ? queue.map((item) => (item.clientId === input.clientId ? input : item))
    : [...queue, input];
  writeQueue(next, input.studentId);
  return next;
}

export function removeOfflineAttempt(clientId: string, studentId?: string): SubmitAttemptInput[] {
  const next = readQueue(studentId).filter((item) => item.clientId !== clientId);
  writeQueue(next, studentId);
  return next;
}

export function clearOfflineAttemptQueue(studentId?: string): void {
  if (studentId) {
    writeQueue([], studentId);
    return;
  }
  for (const key of [...memoryQueues.keys()])
    if (key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`)) memoryQueues.delete(key);
  try {
    if (typeof globalThis.localStorage?.length === 'number')
      for (let i = globalThis.localStorage.length - 1; i >= 0; i--) {
        const key = globalThis.localStorage.key(i);
        if (key?.startsWith(`${OFFLINE_QUEUE_PREFIX}:`)) globalThis.localStorage.removeItem(key);
      }
  } catch {
    /* memory queue is already cleared */
  }
}
