import type { DifficultyLevel, Response } from '@shared/models/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';

const PAUSED_SESSIONS_KEY = 'ppdk_paused_learning_sessions';
let memoryCheckpoints: Record<string, PausedSessionCheckpoint> = {};

export interface PausedSessionKey {
  studentId: string;
  activityId: string;
  difficulty: DifficultyLevel;
  assignmentId?: string;
}

export interface CardAttemptHistory {
  retryCount: number;
  disabledOptionIds: string[];
  hintUsed: boolean;
}

export interface PausedSessionCheckpoint extends PausedSessionKey {
  currentQuestionIndex: number;
  currentRetryCount: number;
  responses: Response[];
  startedAt: string;
  pausedAt: string;
  questionOrderIds?: string[];
  disabledOptionIds?: string[];
  hintUsedForCurrentCard?: boolean;
  requeueCounts?: Record<string, number>;
  cardHistoryByQuestionId?: Record<string, CardAttemptHistory>;
}

function buildCheckpointKey(key: PausedSessionKey): string {
  return [key.studentId, key.activityId, key.difficulty, key.assignmentId ?? ''].join('::');
}

function hasLocalStorage(): boolean {
  return (
    typeof globalThis.localStorage?.getItem === 'function' &&
    typeof globalThis.localStorage?.setItem === 'function'
  );
}

function readAllCheckpoints(): Record<string, PausedSessionCheckpoint> {
  if (!hasLocalStorage()) {
    return { ...memoryCheckpoints };
  }
  try {
    const raw = globalThis.localStorage.getItem(PAUSED_SESSIONS_KEY);
    if (!raw) return { ...memoryCheckpoints };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, PausedSessionCheckpoint>;
    }
    return {};
  } catch {
    return { ...memoryCheckpoints };
  }
}

function writeAllCheckpoints(map: Record<string, PausedSessionCheckpoint>): void {
  memoryCheckpoints = { ...map };
  if (!hasLocalStorage()) return;
  try {
    globalThis.localStorage.setItem(PAUSED_SESSIONS_KEY, JSON.stringify(map));
  } catch (err) {
    clientLogger.warn('learning_engine.paused_session_write_failed', {
      message: err instanceof Error ? err.message : 'Unable to persist paused session checkpoint',
    });
  }
}

export function getPausedSessionCheckpoint(key: PausedSessionKey): PausedSessionCheckpoint | null {
  const all = readAllCheckpoints();
  return all[buildCheckpointKey(key)] ?? null;
}

export function savePausedSessionCheckpoint(checkpoint: PausedSessionCheckpoint): void {
  const all = readAllCheckpoints();
  all[buildCheckpointKey(checkpoint)] = checkpoint;
  writeAllCheckpoints(all);
}

export function clearPausedSessionCheckpoint(key: PausedSessionKey): void {
  const all = readAllCheckpoints();
  const storageKey = buildCheckpointKey(key);
  if (storageKey in all) {
    delete all[storageKey];
    writeAllCheckpoints(all);
  }
}

export function clearAllPausedSessionCheckpoints(): void {
  writeAllCheckpoints({});
}
