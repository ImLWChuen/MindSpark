/**
 * client/src/data/sync_queue/noteQueue
 * Persistent queue of educator observation notes saved while offline (Development View,
 * data.sync_queue). The progress service flushes it to the server when connectivity returns.
 */
import type { AssistanceLevel } from '@shared/models/index.js';

const NOTE_QUEUE_KEY = 'ppdk_offline_note_queue';
let memoryQueue: PendingNote[] = [];

export interface PendingNote {
  localId: string;
  attemptId: string;
  studentId: string;
  assistanceLevel: AssistanceLevel;
  text: string;
  createdAt: string;
}

function hasLocalStorage(): boolean {
  try {
    return typeof globalThis.localStorage?.getItem === 'function';
  } catch {
    return false;
  }
}

function readQueue(): PendingNote[] {
  if (!hasLocalStorage()) return [...memoryQueue];
  try {
    const raw = globalThis.localStorage.getItem(NOTE_QUEUE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingNote[]) : [];
  } catch {
    return [...memoryQueue];
  }
}

function writeQueue(items: PendingNote[]): void {
  memoryQueue = [...items];
  if (!hasLocalStorage()) return;
  try {
    globalThis.localStorage.setItem(NOTE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the in-memory copy still holds the note for this tab.
  }
}

export function getPendingNotes(studentId?: string): PendingNote[] {
  const queue = readQueue();
  return studentId ? queue.filter((n) => n.studentId === studentId) : queue;
}

export function enqueuePendingNote(note: PendingNote): void {
  writeQueue([...readQueue().filter((n) => n.localId !== note.localId), note]);
}

export function removePendingNote(localId: string): void {
  writeQueue(readQueue().filter((n) => n.localId !== localId));
}
