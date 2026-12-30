import type { SubmitAttemptInput } from '@shared/models/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

const OFFLINE_QUEUE_PREFIX = 'ppdk_offline_attempt_queue';
export const OFFLINE_QUEUE_CHANGED_EVENT = 'ppdk:offline-queue-changed';
const memoryQueues = new Map<string, SubmitAttemptInput[]>();

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT));
  }
}

function queueStorageKey(studentId?: string): string {
  return studentId ? `${OFFLINE_QUEUE_PREFIX}:${studentId}` : OFFLINE_QUEUE_PREFIX;
}

function migrateLegacyQueue(): void {
  let legacyItems: SubmitAttemptInput[] = [];
  let hasLegacyStorageKey = false;
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_PREFIX);
      if (raw) {
        hasLegacyStorageKey = true;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          legacyItems = parsed as SubmitAttemptInput[];
        }
      }
    }
  } catch {
    return;
  }
  const memLegacy = memoryQueues.get(OFFLINE_QUEUE_PREFIX);
  if (memLegacy && memLegacy.length > 0) {
    const merged = new Map<string, SubmitAttemptInput>();
    for (const item of legacyItems) merged.set(item.clientId, item);
    for (const item of memLegacy) merged.set(item.clientId, item);
    legacyItems = [...merged.values()];
  }
  if (!hasLegacyStorageKey && legacyItems.length === 0) return;

  const grouped = new Map<string, SubmitAttemptInput[]>();
  for (const item of legacyItems) {
    if (!item?.studentId) continue;
    const list = grouped.get(item.studentId) ?? [];
    list.push(item);
    grouped.set(item.studentId, list);
  }

  let allPersisted = true;
  for (const [stuId, items] of grouped) {
    const key = queueStorageKey(stuId);
    const merged = new Map<string, SubmitAttemptInput>();
    try {
      const existingRaw = globalThis.localStorage?.getItem?.(key);
      if (existingRaw) {
        const existingParsed = JSON.parse(existingRaw);
        if (Array.isArray(existingParsed)) {
          for (const ex of existingParsed as SubmitAttemptInput[]) merged.set(ex.clientId, ex);
        }
      }
    } catch {
      /* ignore parse error on existing */
    }
    for (const memEx of memoryQueues.get(key) ?? []) merged.set(memEx.clientId, memEx);
    for (const item of items) merged.set(item.clientId, item);
    const nextList = [...merged.values()];
    memoryQueues.set(key, nextList);
    try {
      if (typeof globalThis.localStorage?.setItem === 'function') {
        globalThis.localStorage.setItem(key, JSON.stringify(nextList));
      } else {
        allPersisted = false;
      }
    } catch {
      allPersisted = false;
    }
  }

  if (allPersisted) {
    memoryQueues.delete(OFFLINE_QUEUE_PREFIX);
    try {
      if (hasLegacyStorageKey && typeof globalThis.localStorage?.removeItem === 'function') {
        globalThis.localStorage.removeItem(OFFLINE_QUEUE_PREFIX);
      }
    } catch {
      /* leave legacy key if removeItem fails */
    }
  }
}

function readQueue(studentId?: string): SubmitAttemptInput[] {
  migrateLegacyQueue();
  if (!studentId) {
    const merged = new Map<string, SubmitAttemptInput>();
    for (const [key, items] of memoryQueues)
      if (key === OFFLINE_QUEUE_PREFIX || key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`))
        for (const item of items) merged.set(item.clientId, item);
    try {
      if (typeof globalThis.localStorage?.length === 'number')
        for (let i = 0; i < globalThis.localStorage.length; i++) {
          const key = globalThis.localStorage.key(i);
          if (!key || (key !== OFFLINE_QUEUE_PREFIX && !key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`)))
            continue;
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
  const merged = new Map<string, SubmitAttemptInput>();
  for (const item of memoryQueues.get(key) ?? []) merged.set(item.clientId, item);
  for (const item of memoryQueues.get(OFFLINE_QUEUE_PREFIX) ?? []) {
    if (item.studentId === studentId) merged.set(item.clientId, item);
  }
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const raw = globalThis.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed as SubmitAttemptInput[]) merged.set(item.clientId, item);
        }
      }
      const legacyRaw = globalThis.localStorage.getItem(OFFLINE_QUEUE_PREFIX);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          for (const item of parsed as SubmitAttemptInput[]) {
            if (item.studentId === studentId) merged.set(item.clientId, item);
          }
        }
      }
    }
  } catch (err) {
    clientLogger.warn('learning_engine.offline_queue_read_failed', {
      message: err instanceof Error ? err.message : 'Storage read failed',
    });
  }
  const result = [...merged.values()];
  if (result.length > 0) memoryQueues.set(key, result);
  return result;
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
  notifyQueueChanged();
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
    if (key === OFFLINE_QUEUE_PREFIX || key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`))
      memoryQueues.delete(key);
  try {
    if (typeof globalThis.localStorage?.length === 'number')
      for (let i = globalThis.localStorage.length - 1; i >= 0; i--) {
        const key = globalThis.localStorage.key(i);
        if (key && (key === OFFLINE_QUEUE_PREFIX || key.startsWith(`${OFFLINE_QUEUE_PREFIX}:`)))
          globalThis.localStorage.removeItem(key);
      }
  } catch {
    /* memory queue is already cleared */
  }
  notifyQueueChanged();
}
