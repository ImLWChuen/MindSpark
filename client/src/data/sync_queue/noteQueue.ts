/**
 * client/src/data/sync_queue/noteQueue
 * Persistent queue of educator observation notes saved while offline (Development View,
 * data.sync_queue). Partitioned by educatorId so shared tablets never cross-post notes
 * between different educators, with an in-memory fallback when localStorage writes fail.
 */
import type { AssistanceLevel, ObservationCategory } from '@shared/models/index.js';

const NOTE_QUEUE_KEY = 'ppdk_offline_note_queue';
let memoryQueue: PendingNote[] = [];
let storageWriteFailed = false;

export interface PendingNote {
  localId: string;
  educatorId?: string;
  attemptId: string;
  studentId: string;
  assistanceLevel: AssistanceLevel;
  category?: ObservationCategory;
  text: string;
  createdAt: string;
}

function hasLocalStorage(): boolean {
  try {
    return (
      typeof globalThis.localStorage?.getItem === 'function' &&
      typeof globalThis.localStorage?.setItem === 'function'
    );
  } catch {
    return false;
  }
}

function readQueue(): PendingNote[] {
  if (!hasLocalStorage() || storageWriteFailed) {
    return [...memoryQueue];
  }
  try {
    const raw = globalThis.localStorage.getItem(NOTE_QUEUE_KEY);
    if (!raw) {
      memoryQueue = [];
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryQueue = parsed as PendingNote[];
      return [...memoryQueue];
    }
    return [];
  } catch {
    return [...memoryQueue];
  }
}

function writeQueue(items: PendingNote[]): void {
  memoryQueue = [...items];
  if (!hasLocalStorage()) {
    storageWriteFailed = true;
    return;
  }
  try {
    globalThis.localStorage.setItem(NOTE_QUEUE_KEY, JSON.stringify(items));
    storageWriteFailed = false;
  } catch {
    // Storage full or blocked: mark write failed so subsequent reads use memoryQueue until a write succeeds.
    storageWriteFailed = true;
  }
}

export function getPendingNotes(studentId?: string, educatorId?: string): PendingNote[] {
  let queue = readQueue();
  if (educatorId !== undefined) {
    queue = queue.filter((n) => n.educatorId === educatorId);
  }
  return studentId ? queue.filter((n) => n.studentId === studentId) : queue;
}

export function enqueuePendingNote(note: PendingNote): void {
  writeQueue([...readQueue().filter((n) => n.localId !== note.localId), note]);
}

export function removePendingNote(localId: string, educatorId?: string): void {
  writeQueue(
    readQueue().filter(
      (n) => !(n.localId === localId && (educatorId === undefined || n.educatorId === educatorId)),
    ),
  );
}

export function clearPendingNotes(): void {
  storageWriteFailed = false;
  writeQueue([]);
}
