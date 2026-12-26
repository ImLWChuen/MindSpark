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

// In-memory fallback when IndexedDB is unavailable in restricted environments
const memEvents = new Map<string, PendingEventRecord>();
const memAttempts = new Map<string, PendingAttemptRecord>();
const memDeadLetters = new Map<string, DeadLetterRecord>();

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

  const db = getOfflineDb();
  if (!db) {
    memEvents.set(record.eventId, record);
    return record;
  }

  await db.pendingEvents.put(record);
  return record;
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

  const db = getOfflineDb();
  if (!db) {
    for (const r of records) memEvents.set(r.eventId, r);
    return records.length;
  }

  await db.pendingEvents.bulkPut(records);
  return records.length;
}

export async function getDuePendingEvents(
  accountId: string,
  limit = 100,
  nowMs = Date.now(),
): Promise<PendingEventRecord[]> {
  const db = getOfflineDb();
  if (!db) {
    return Array.from(memEvents.values())
      .filter((r) => r.accountId === accountId && r.nextAttemptAt <= nowMs)
      .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc))
      .slice(0, limit);
  }

  const rows = await db.pendingEvents
    .where('accountId')
    .equals(accountId)
    .filter((r) => r.nextAttemptAt <= nowMs)
    .sortBy('timestampUtc');
  return rows.slice(0, limit);
}

export async function getPendingEventCount(accountId?: string): Promise<number> {
  const db = getOfflineDb();
  if (!db) {
    if (!accountId) return memEvents.size;
    let count = 0;
    for (const r of memEvents.values()) {
      if (r.accountId === accountId) count += 1;
    }
    return count;
  }
  if (!accountId) return db.pendingEvents.count();
  return db.pendingEvents.where('accountId').equals(accountId).count();
}

export async function getEarliestPendingEventAttemptAt(accountId: string): Promise<number | null> {
  const db = getOfflineDb();
  if (!db) {
    let earliest: number | null = null;
    for (const r of memEvents.values()) {
      if (r.accountId !== accountId) continue;
      if (earliest === null || r.nextAttemptAt < earliest) {
        earliest = r.nextAttemptAt;
      }
    }
    return earliest;
  }
  const rows = await db.pendingEvents.where('accountId').equals(accountId).toArray();
  if (rows.length === 0) return null;
  let earliest = rows[0].nextAttemptAt;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].nextAttemptAt < earliest) earliest = rows[i].nextAttemptAt;
  }
  return earliest;
}

export async function removeSyncedEvents(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  const db = getOfflineDb();
  if (!db) {
    for (const id of eventIds) memEvents.delete(id);
    return;
  }
  await db.pendingEvents.bulkDelete(eventIds);
}

export async function markEventsRetryableFailure(
  eventIds: string[],
  errorMsg: string,
  options?: { retryAfterSeconds?: number; nowMs?: number },
): Promise<void> {
  if (eventIds.length === 0) return;
  const nowMs = options?.nowMs ?? Date.now();
  const db = getOfflineDb();

  if (!db) {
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
    return;
  }

  await db.transaction('rw', db.pendingEvents, async () => {
    const existingRows = await db.pendingEvents.bulkGet(eventIds);
    const updated: PendingEventRecord[] = [];
    for (const row of existingRows) {
      if (!row) continue;
      const nextRetry = row.retryCount + 1;
      updated.push({
        ...row,
        retryCount: nextRetry,
        nextAttemptAt: nowMs + computeBackoffWithJitterMs(nextRetry, options?.retryAfterSeconds),
        lastError: errorMsg,
      });
    }
    if (updated.length > 0) {
      await db.pendingEvents.bulkPut(updated);
    }
  });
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

  const db = getOfflineDb();
  if (!db) {
    for (const { record } of records) memEvents.delete(record.eventId);
    for (const item of dlqItems) memDeadLetters.set(item.id, item);
    return;
  }

  await db.transaction('rw', db.pendingEvents, db.deadLetterQueue, async () => {
    await db.pendingEvents.bulkDelete(records.map((r) => r.record.eventId));
    await db.deadLetterQueue.bulkPut(dlqItems);
  });
}

export async function listDeadLetterItems(accountId?: string): Promise<DeadLetterRecord[]> {
  const db = getOfflineDb();
  if (!db) {
    const all = Array.from(memDeadLetters.values());
    return accountId ? all.filter((d) => d.accountId === accountId) : all;
  }
  if (!accountId) return db.deadLetterQueue.toArray();
  return db.deadLetterQueue.where('accountId').equals(accountId).toArray();
}

export async function getDeadLetterCount(accountId?: string): Promise<number> {
  const db = getOfflineDb();
  if (!db) {
    return (await listDeadLetterItems(accountId)).length;
  }
  if (!accountId) return db.deadLetterQueue.count();
  return db.deadLetterQueue.where('accountId').equals(accountId).count();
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
  const db = getOfflineDb();
  if (!db) {
    memAttempts.set(rec.clientId, rec);
    return;
  }
  await db.pendingAttempts.put(rec);
}

export async function getPendingAttemptsDexie(accountId?: string): Promise<PendingAttemptRecord[]> {
  const db = getOfflineDb();
  if (!db) {
    const all = Array.from(memAttempts.values());
    return accountId ? all.filter((a) => a.accountId === accountId) : all;
  }
  if (!accountId) return db.pendingAttempts.toArray();
  return db.pendingAttempts.where('accountId').equals(accountId).toArray();
}

export async function removePendingAttemptDexie(clientId: string): Promise<void> {
  memAttempts.delete(clientId);
  const db = getOfflineDb();
  if (!db) return;
  await db.pendingAttempts.delete(clientId);
}

export async function clearOutboxMemoryFallback(): Promise<void> {
  memEvents.clear();
  memAttempts.clear();
  memDeadLetters.clear();
}
