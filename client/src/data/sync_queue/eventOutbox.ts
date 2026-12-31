/**
 * client/src/data/sync_queue/eventOutbox.ts
 * Responsibility: Durable Dexie/IndexedDB transactional outbox for LearningEvents,
 * pending Attempts, and Dead-Letter Quarantine (ADR-0003).
 *
 * Supports >= 10,000 queued events over 72h, strict account partitioning, capped exponential
 * backoff with full jitter, and non-destructive dead-letter quarantine for permanently invalid rows.
 */
import type { LearningEventInput, SubmitAttemptInput } from '@shared/models/index.js';
import {
  getOfflineDb,
  type DeadLetterRecord,
  type PendingAttemptRecord,
  type PendingEventRecord,
} from '../database_adapter/index.js';

const MAX_BACKOFF_MS = 60_000;
const BASE_BACKOFF_MS = 1_000;

// In-memory fallback when IndexedDB is unavailable or fails in restricted Safari contexts
const memEvents = new Map<string, PendingEventRecord>();
const memAttempts = new Map<string, PendingAttemptRecord>();
const memDeadLetters = new Map<string, DeadLetterRecord>();
let idbDegradedToMemory = false;

export function isOutboxDegradedToMemory(): boolean {
  return idbDegradedToMemory;
}

async function runWithIdbFallback<T>(
  idbTask: (db: NonNullable<ReturnType<typeof getOfflineDb>>) => Promise<T>,
  memTask: () => T | Promise<T>,
): Promise<T> {
  const db = getOfflineDb();
  if (!db) {
    return await memTask();
  }
  try {
    return await idbTask(db);
  } catch {
    // iOS/iPadOS Safari may throw InvalidStateError, AbortError, or QuotaExceededError
    // after backgrounding or under storage pressure; degrade seamlessly to memory outbox.
    idbDegradedToMemory = true;
    return await memTask();
  }
}

export function computeBackoffWithJitterMs(
  retryCount: number,
  retryAfterSeconds?: number,
  randomFn: () => number = Math.random,
): number {
  if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
    return Math.min(MAX_BACKOFF_MS, retryAfterSeconds * 1000);
  }
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, retryCount - 1));
  const jitterFactor = 0.5 + randomFn() * 0.5;
  return Math.max(250, Math.round(exp * jitterFactor));
}

export async function enqueueLearningEvent(
  accountId: string,
  event: LearningEventInput,
): Promise<PendingEventRecord> {
  const record: PendingEventRecord = {
    eventId: event.eventId,
    accountId,
    studentId: event.studentId,
    timestampUtc: event.timestampUtc,
    event,
    retryCount: 0,
    nextAttemptAt: 0,
    enqueuedAt: new Date().toISOString(),
  };

  return runWithIdbFallback(
    async (db) => {
      await db.pendingEvents.put(record);
      return record;
    },
    () => {
      memEvents.set(record.eventId, record);
      return record;
    },
  );
}

export async function enqueueLearningEventsBulk(
  accountId: string,
  events: LearningEventInput[],
): Promise<number> {
  if (events.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const records: PendingEventRecord[] = events.map((event) => ({
    eventId: event.eventId,
    accountId,
    studentId: event.studentId,
    timestampUtc: event.timestampUtc,
    event,
    retryCount: 0,
    nextAttemptAt: 0,
    enqueuedAt: nowIso,
  }));

  return runWithIdbFallback(
    async (db) => {
      await db.pendingEvents.bulkPut(records);
      return records.length;
    },
    () => {
      for (const r of records) memEvents.set(r.eventId, r);
      return records.length;
    },
  );
}

export async function getDuePendingEvents(
  accountId: string,
  limit = 100,
  nowMs = Date.now(),
): Promise<PendingEventRecord[]> {
  return runWithIdbFallback(
    async (db) => {
      const rows = await db.pendingEvents
        .where('accountId')
        .equals(accountId)
        .filter((r) => r.nextAttemptAt <= nowMs)
        .sortBy('timestampUtc');
      return rows.slice(0, limit);
    },
    () =>
      Array.from(memEvents.values())
        .filter((r) => r.accountId === accountId && r.nextAttemptAt <= nowMs)
        .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc))
        .slice(0, limit),
  );
}

export async function getPendingEventCount(accountId?: string): Promise<number> {
  return runWithIdbFallback(
    async (db) => {
      if (!accountId) return db.pendingEvents.count();
      return db.pendingEvents.where('accountId').equals(accountId).count();
    },
    () => {
      if (!accountId) return memEvents.size;
      let count = 0;
      for (const r of memEvents.values()) {
        if (r.accountId === accountId) count += 1;
      }
      return count;
    },
  );
}

export async function getEarliestPendingEventAttemptAt(accountId: string): Promise<number | null> {
  return runWithIdbFallback(
    async (db) => {
      const rows = await db.pendingEvents.where('accountId').equals(accountId).toArray();
      if (rows.length === 0) return null;
      let earliest = rows[0].nextAttemptAt;
      for (let i = 1; i < rows.length; i += 1) {
        if (rows[i].nextAttemptAt < earliest) earliest = rows[i].nextAttemptAt;
      }
      return earliest;
    },
    () => {
      let earliest: number | null = null;
      for (const r of memEvents.values()) {
        if (r.accountId !== accountId) continue;
        if (earliest === null || r.nextAttemptAt < earliest) {
          earliest = r.nextAttemptAt;
        }
      }
      return earliest;
    },
  );
}

export async function removeSyncedEvents(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  for (const id of eventIds) memEvents.delete(id);
  await runWithIdbFallback(
    async (db) => {
      await db.pendingEvents.bulkDelete(eventIds);
    },
    () => undefined,
  );
}

export async function markEventsRetryableFailure(
  eventIds: string[],
  errorMsg: string,
  options?: { retryAfterSeconds?: number; nowMs?: number },
): Promise<void> {
  if (eventIds.length === 0) return;
  const nowMs = options?.nowMs ?? Date.now();

  await runWithIdbFallback(
    async (db) => {
      await db.transaction('rw', db.pendingEvents, async () => {
        const existingRows = await db.pendingEvents.bulkGet(eventIds);
        const updated: PendingEventRecord[] = [];
        for (const row of existingRows) {
          if (!row) continue;
          const nextRetry = row.retryCount + 1;
          updated.push({
            ...row,
            retryCount: nextRetry,
            nextAttemptAt:
              nowMs + computeBackoffWithJitterMs(nextRetry, options?.retryAfterSeconds),
            lastError: errorMsg,
          });
        }
        if (updated.length > 0) {
          await db.pendingEvents.bulkPut(updated);
        }
      });
    },
    () => {
      for (const id of eventIds) {
        const existing = memEvents.get(id);
        if (!existing) continue;
        const nextRetry = existing.retryCount + 1;
        memEvents.set(id, {
          ...existing,
          retryCount: nextRetry,
          nextAttemptAt: nowMs + computeBackoffWithJitterMs(nextRetry, options?.retryAfterSeconds),
          lastError: errorMsg,
        });
      }
    },
  );
}

export async function quarantineDeadLetterEvents(
  records: Array<{ record: PendingEventRecord; reason: string; httpStatus?: number }>,
): Promise<void> {
  if (records.length === 0) return;
  const nowIso = new Date().toISOString();
  const dlqItems: DeadLetterRecord[] = records.map(({ record, reason, httpStatus }) => ({
    id: `dlq:event:${record.eventId}`,
    queueType: 'EVENT',
    accountId: record.accountId,
    itemId: record.eventId,
    reason,
    httpStatus,
    // Strictly PII-free diagnostic summary for logs; full event preserved locally for replay
    payloadSummary: JSON.stringify({
      eventType: record.event.eventType,
      lessonId: record.event.lessonId,
      cardId: record.event.cardId,
      schemaVersion: record.event.schemaVersion ?? 1,
    }),
    event: record.event,
    quarantinedAt: nowIso,
  }));

  await runWithIdbFallback(
    async (db) => {
      await db.transaction('rw', db.pendingEvents, db.deadLetterQueue, async () => {
        await db.pendingEvents.bulkDelete(records.map((r) => r.record.eventId));
        await db.deadLetterQueue.bulkPut(dlqItems);
      });
    },
    () => {
      for (const { record } of records) memEvents.delete(record.eventId);
      for (const item of dlqItems) memDeadLetters.set(item.id, item);
    },
  );
}

export async function listDeadLetterItems(accountId?: string): Promise<DeadLetterRecord[]> {
  return runWithIdbFallback(
    async (db) => {
      if (!accountId) return db.deadLetterQueue.toArray();
      return db.deadLetterQueue.where('accountId').equals(accountId).toArray();
    },
    () => {
      const all = Array.from(memDeadLetters.values());
      return accountId ? all.filter((d) => d.accountId === accountId) : all;
    },
  );
}

export async function getDeadLetterCount(accountId?: string): Promise<number> {
  return runWithIdbFallback(
    async (db) => {
      if (!accountId) return db.deadLetterQueue.count();
      return db.deadLetterQueue.where('accountId').equals(accountId).count();
    },
    async () => (await listDeadLetterItems(accountId)).length,
  );
}

// --- Durable Dexie Attempts Outbox ---
export async function enqueuePendingAttemptDexie(
  accountId: string,
  attempt: SubmitAttemptInput,
): Promise<void> {
  const rec: PendingAttemptRecord = {
    clientId: attempt.clientId,
    accountId,
    studentId: attempt.studentId,
    attempt,
    retryCount: 0,
    nextAttemptAt: 0,
    completedAt: attempt.completedAt,
  };
  await runWithIdbFallback(
    async (db) => {
      await db.pendingAttempts.put(rec);
    },
    () => {
      memAttempts.set(rec.clientId, rec);
    },
  );
}

export async function getPendingAttemptsDexie(accountId?: string): Promise<PendingAttemptRecord[]> {
  return runWithIdbFallback(
    async (db) => {
      if (!accountId) return db.pendingAttempts.toArray();
      return db.pendingAttempts.where('accountId').equals(accountId).toArray();
    },
    () => {
      const all = Array.from(memAttempts.values());
      return accountId ? all.filter((a) => a.accountId === accountId) : all;
    },
  );
}

export async function removePendingAttemptDexie(clientId: string): Promise<void> {
  memAttempts.delete(clientId);
  await runWithIdbFallback(
    async (db) => {
      await db.pendingAttempts.delete(clientId);
    },
    () => undefined,
  );
}

export async function clearOutboxMemoryFallback(): Promise<void> {
  memEvents.clear();
  memAttempts.clear();
  memDeadLetters.clear();
  idbDegradedToMemory = false;
}
