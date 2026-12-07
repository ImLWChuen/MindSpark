import type { SubmitAttemptInput } from '@shared/models/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

const OFFLINE_QUEUE_KEY = 'ppdk_offline_attempt_queue';
let memoryQueue: SubmitAttemptInput[] = [];

function readQueue(): SubmitAttemptInput[] {
  try {
    if (typeof globalThis.localStorage?.getItem === 'function') {
      const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!raw) return [...memoryQueue];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryQueue = parsed as SubmitAttemptInput[];
        return [...memoryQueue];
      }
      return [];
    }
  } catch (err) {
    clientLogger.warn('learning_engine.offline_queue_read_failed', {
      message: err instanceof Error ? err.message : 'Storage read failed',
    });
  }
  return [...memoryQueue];
}

function writeQueue(items: SubmitAttemptInput[]): void {
  memoryQueue = [...items];
  try {
    if (typeof globalThis.localStorage?.setItem === 'function') {
      globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
    }
  } catch (err) {
    clientLogger.warn('learning_engine.offline_queue_write_failed', {
      message: err instanceof Error ? err.message : 'Storage write failed',
    });
  }
}

export function getOfflineAttemptQueue(): SubmitAttemptInput[] {
  return readQueue();
}

export function enqueueOfflineAttempt(input: SubmitAttemptInput): SubmitAttemptInput[] {
  const queue = readQueue();
  const exists = queue.some((item) => item.clientId === input.clientId);
  const next = exists
    ? queue.map((item) => (item.clientId === input.clientId ? input : item))
    : [...queue, input];
  writeQueue(next);
  return next;
}

export function removeOfflineAttempt(clientId: string): SubmitAttemptInput[] {
  const next = readQueue().filter((item) => item.clientId !== clientId);
  writeQueue(next);
  return next;
}

export function clearOfflineAttemptQueue(): void {
  writeQueue([]);
}
