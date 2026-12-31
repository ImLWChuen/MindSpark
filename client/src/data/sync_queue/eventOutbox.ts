/**
 * client/src/data/sync_queue/eventOutbox.ts
 * Responsibility: Durable Dexie/IndexedDB transactional outbox for LearningEvents,
 * pending Attempts, and Dead-Letter Quarantine (ADR-0003).
 *
 * Supports >= 10,000 queued events over 72h, strict account partitioning, capped exponential
 * backoff with full jitter, non-destructive dead-letter quarantine, and reconciled in-memory
 * fallback/tombstone/retry overlays when Safari IndexedDB throws transient errors.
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

interface RetryOverlay {
  retryCount: number;
  nextAttemptAt: number;
  lastError: string;
}

// Reconciled memory stores & durable-mutation trackers for restricted/transient Safari IDB errors
const memEvents = new Map<string, PendingEventRecord>();
const memAttempts = new Map<string, PendingAttemptRecord>();
const memDeadLetters = new Map<string, DeadLetterRecord>();
const pendingDeleteEventIds = new Set<string>();
const pendingQuarantineEvents = new Map<string, DeadLetterRecord>();
const pendingRetryOverlays = new Map<string, RetryOverlay>();
const pendingDeleteAttemptIds = new Set<string>();
let idbDegradedToMemory = false;

export function isOutboxDegradedToMemory(): boolean {
  return idbDegradedToMemory;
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

function applyRetryOverlay(record: PendingEventRecord): PendingEventRecord {
  const overlay = pendingRetryOverlays.get(record.eventId);
  if (!overlay) return record;
  return {
    ...record,
    retryCount: Math.max(record.retryCount, overlay.retryCount),
    nextAttemptAt: Math.max(record.nextAttemptAt, overlay.nextAttemptAt),
    lastError: overlay.lastError,
  };
}

/**
 * Best-effort reconciliation of any memory-backed writes, failed durable deletes,
 * failed durable quarantines, and failed retry-metadata updates once IndexedDB recovers.
 * Tracked mutations are cleared ONLY after their durable IndexedDB write succeeds.
 */
async function reconcilePendingDurableMutations(
  db: NonNullable<ReturnType<typeof getOfflineDb>>,
): Promise<void> {
  if (pendingDeleteEventIds.size > 0) {
    const deleteIds = Array.from(pendingDeleteEventIds);
    try {
      await db.pendingEvents.bulkDelete(deleteIds);
      for (const id of deleteIds) {
        pendingDeleteEventIds.delete(id);
      }
    } catch {
      idbDegradedToMemory = true;
    }
  }

  if (pendingQuarantineEvents.size > 0) {
    const entries = Array.from(pendingQuarantineEvents.entries());
    const eventIds = entries.map(([eventId]) => eventId);
    const dlqItems = entries.map(([, dlq]) => dlq);
    try {
      await db.transaction('rw', db.pendingEvents, db.deadLetterQueue, async () => {
        await db.pendingEvents.bulkDelete(eventIds);
        await db.deadLetterQueue.bulkPut(dlqItems);
      });
      for (const [eventId, dlq] of entries) {
        if (pendingQuarantineEvents.get(eventId) === dlq) {
          pendingQuarantineEvents.delete(eventId);
        }
        if (memDeadLetters.get(dlq.id) === dlq) {
          memDeadLetters.delete(dlq.id);
        }
      }
    } catch {
      idbDegradedToMemory = true;
    }
  }

  if (memEvents.size > 0) {
    const entries = Array.from(memEvents.entries()).filter(
      ([eventId]) => !pendingDeleteEventIds.has(eventId) && !pendingQuarantineEvents.has(eventId),
    );
    if (entries.length > 0) {
      const recordsToPersist = entries.map(([, rec]) => applyRetryOverlay(rec));
      try {
        await db.pendingEvents.bulkPut(recordsToPersist);
        for (const [eventId, originalRec] of entries) {
          if (memEvents.get(eventId) === originalRec) {
            memEvents.delete(eventId);
          }
        }
      } catch {
        idbDegradedToMemory = true;
      }
    }
  }

  if (pendingRetryOverlays.size > 0) {
    const entries = Array.from(pendingRetryOverlays.entries());
    const eventIds = entries.map(([eventId]) => eventId);
    try {
      await db.transaction('rw', db.pendingEvents, async () => {
        const existingRows = await db.pendingEvents.bulkGet(eventIds);
        const updated: PendingEventRecord[] = [];
        for (let i = 0; i < eventIds.length; i += 1) {
          const row = existingRows[i];
          if (!row) continue;
          const overlay = entries[i][1];
          updated.push({
            ...row,
            retryCount: Math.max(row.retryCount, overlay.retryCount),
            nextAttemptAt: Math.max(row.nextAttemptAt, overlay.nextAttemptAt),
            lastError: overlay.lastError,
          });
        }
        if (updated.length > 0) {
          await db.pendingEvents.bulkPut(updated);
        }
      });
      for (const [eventId, overlay] of entries) {
        if (pendingRetryOverlays.get(eventId) === overlay) {
          pendingRetryOverlays.delete(eventId);
        }
      }
    } catch {
      idbDegradedToMemory = true;
    }
  }

  if (pendingDeleteAttemptIds.size > 0) {
    const attemptIds = Array.from(pendingDeleteAttemptIds);
    try {
      await db.pendingAttempts.bulkDelete(attemptIds);
      for (const id of attemptIds) {
        pendingDeleteAttemptIds.delete(id);
      }
    } catch {
      idbDegradedToMemory = true;
    }
  }

  if (memAttempts.size > 0) {
    const entries = Array.from(memAttempts.entries()).filter(
      ([clientId]) => !pendingDeleteAttemptIds.has(clientId),
    );
    if (entries.length > 0) {
      try {
        await db.pendingAttempts.bulkPut(entries.map(([, rec]) => rec));
        for (const [clientId, rec] of entries) {
          if (memAttempts.get(clientId) === rec) {
            memAttempts.delete(clientId);
          }
        }
      } catch {
        idbDegradedToMemory = true;
      }
    }
  }
}

async function getMergedPendingEvents(accountId?: string): Promise<PendingEventRecord[]> {
  const db = getOfflineDb();
  let durableRows: PendingEventRecord[] = [];

  if (db) {
    await reconcilePendingDurableMutations(db);
    try {
      durableRows = accountId
        ? await db.pendingEvents.where('accountId').equals(accountId).toArray()
        : await db.pendingEvents.toArray();
    } catch {
      idbDegradedToMemory = true;
      durableRows = [];
    }
  }

  const merged = new Map<string, PendingEventRecord>();

  for (const row of durableRows) {
    if (pendingDeleteEventIds.has(row.eventId) || pendingQuarantineEvents.has(row.eventId)) {
      continue;
    }
    merged.set(row.eventId, applyRetryOverlay(row));
  }

  for (const row of memEvents.values()) {
    if (accountId && row.accountId !== accountId) continue;
    if (pendingDeleteEventIds.has(row.eventId) || pendingQuarantineEvents.has(row.eventId)) {
      continue;
    }
    merged.set(row.eventId, applyRetryOverlay(row));
  }

  return Array.from(merged.values());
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

  pendingDeleteEventIds.delete(record.eventId);
  pendingQuarantineEvents.delete(record.eventId);
  pendingRetryOverlays.delete(record.eventId);

  const db = getOfflineDb();
  if (!db) {
    memEvents.set(record.eventId, record);
    return record;
  }

  try {
    await db.pendingEvents.put(record);
    memEvents.delete(record.eventId);
  } catch {
    idbDegradedToMemory = true;
    memEvents.set(record.eventId, record);
  }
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

  for (const r of records) {
    pendingDeleteEventIds.delete(r.eventId);
    pendingQuarantineEvents.delete(r.eventId);
    pendingRetryOverlays.delete(r.eventId);
  }

  const db = getOfflineDb();
  if (!db) {
    for (const r of records) memEvents.set(r.eventId, r);
    return records.length;
  }

  try {
    await db.pendingEvents.bulkPut(records);
    for (const r of records) memEvents.delete(r.eventId);
  } catch {
    idbDegradedToMemory = true;
    for (const r of records) memEvents.set(r.eventId, r);
  }
  return records.length;
}

export async function getDuePendingEvents(
  accountId: string,
  limit = 100,
  nowMs = Date.now(),
): Promise<PendingEventRecord[]> {
  const merged = await getMergedPendingEvents(accountId);
  return merged
    .filter((r) => r.nextAttemptAt <= nowMs)
    .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc))
    .slice(0, limit);
}

export async function getPendingEventCount(accountId?: string): Promise<number> {
  const merged = await getMergedPendingEvents(accountId);
  return merged.length;
}

export async function getEarliestPendingEventAttemptAt(accountId: string): Promise<number | null> {
  const merged = await getMergedPendingEvents(accountId);
  if (merged.length === 0) return null;
  let earliest = merged[0].nextAttemptAt;
  for (let i = 1; i < merged.length; i += 1) {
    if (merged[i].nextAttemptAt < earliest) earliest = merged[i].nextAttemptAt;
  }
  return earliest;
}

export async function removeSyncedEvents(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  for (const id of eventIds) {
    memEvents.delete(id);
    pendingRetryOverlays.delete(id);
  }

  const db = getOfflineDb();
  if (!db) return;

  try {
    await db.pendingEvents.bulkDelete(eventIds);
    for (const id of eventIds) {
      pendingDeleteEventIds.delete(id);
    }
  } catch {
    // Track durable deletion tombstones so subsequent IDB reads never resurface removed rows
    // and the durable delete is retried before tracking is cleared.
    idbDegradedToMemory = true;
    for (const id of eventIds) {
      pendingDeleteEventIds.add(id);
    }
  }
}

export async function markEventsRetryableFailure(
  eventIds: string[],
  errorMsg: string,
  options?: { retryAfterSeconds?: number; nowMs?: number },
): Promise<void> {
  if (eventIds.length === 0) return;
  const nowMs = options?.nowMs ?? Date.now();

  const applyFallbackOverlay = (targetIds: string[]) => {
    for (const id of targetIds) {
      const existingMem = memEvents.get(id);
      const existingOverlay = pendingRetryOverlays.get(id);
      const currentRetry = Math.max(existingMem?.retryCount ?? 0, existingOverlay?.retryCount ?? 0);
      const nextRetry = currentRetry + 1;
      const nextAttemptAt =
        nowMs + computeBackoffWithJitterMs(nextRetry, options?.retryAfterSeconds);

      if (existingMem) {
        memEvents.set(id, {
          ...existingMem,
          retryCount: nextRetry,
          nextAttemptAt,
          lastError: errorMsg,
        });
      }
      pendingRetryOverlays.set(id, {
        retryCount: nextRetry,
        nextAttemptAt,
        lastError: errorMsg,
      });
    }
  };

  const db = getOfflineDb();
  if (!db) {
    applyFallbackOverlay(eventIds);
    return;
  }

  try {
    const updatedDurableIds = new Set<string>();
    await db.transaction('rw', db.pendingEvents, async () => {
      const existingRows = await db.pendingEvents.bulkGet(eventIds);
      const updated: PendingEventRecord[] = [];
      for (const row of existingRows) {
        if (!row) continue;
        const overlay = pendingRetryOverlays.get(row.eventId);
        const baseRetry = Math.max(row.retryCount, overlay?.retryCount ?? 0);
        const nextRetry = baseRetry + 1;
        updated.push({
          ...row,
          retryCount: nextRetry,
          nextAttemptAt: nowMs + computeBackoffWithJitterMs(nextRetry, options?.retryAfterSeconds),
          lastError: errorMsg,
        });
        updatedDurableIds.add(row.eventId);
      }
      if (updated.length > 0) {
        await db.pendingEvents.bulkPut(updated);
      }
    });

    for (const id of updatedDurableIds) {
      pendingRetryOverlays.delete(id);
    }

    // Also update any memory-only rows not present in IndexedDB
    const memOnlyIds = eventIds.filter((id) => !updatedDurableIds.has(id) && memEvents.has(id));
    if (memOnlyIds.length > 0) {
      applyFallbackOverlay(memOnlyIds);
    }
  } catch {
    // Preserve retry deadlines (e.g., HTTP 429 Retry-After) via overlay even for IDB-only rows
    idbDegradedToMemory = true;
    applyFallbackOverlay(eventIds);
  }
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

  for (const { record } of records) {
    memEvents.delete(record.eventId);
    pendingRetryOverlays.delete(record.eventId);
  }

  const db = getOfflineDb();
  if (!db) {
    for (const item of dlqItems) memDeadLetters.set(item.id, item);
    return;
  }

  try {
    await db.transaction('rw', db.pendingEvents, db.deadLetterQueue, async () => {
      await db.pendingEvents.bulkDelete(records.map((r) => r.record.eventId));
      await db.deadLetterQueue.bulkPut(dlqItems);
    });
    for (let i = 0; i < records.length; i += 1) {
      pendingQuarantineEvents.delete(records[i].record.eventId);
      memDeadLetters.delete(dlqItems[i].id);
    }
  } catch {
    // Track quarantine tombstones & DLQ items across both stores until durable transaction succeeds
    idbDegradedToMemory = true;
    for (let i = 0; i < records.length; i += 1) {
      pendingQuarantineEvents.set(records[i].record.eventId, dlqItems[i]);
      memDeadLetters.set(dlqItems[i].id, dlqItems[i]);
    }
  }
}

export async function listDeadLetterItems(accountId?: string): Promise<DeadLetterRecord[]> {
  const db = getOfflineDb();
  let durableRows: DeadLetterRecord[] = [];
  if (db) {
    await reconcilePendingDurableMutations(db);
    try {
      durableRows = accountId
        ? await db.deadLetterQueue.where('accountId').equals(accountId).toArray()
        : await db.deadLetterQueue.toArray();
    } catch {
      idbDegradedToMemory = true;
      durableRows = [];
    }
  }

  const merged = new Map<string, DeadLetterRecord>();
  for (const row of durableRows) merged.set(row.id, row);
  for (const row of memDeadLetters.values()) {
    if (accountId && row.accountId !== accountId) continue;
    merged.set(row.id, row);
  }
  for (const row of pendingQuarantineEvents.values()) {
    if (accountId && row.accountId !== accountId) continue;
    merged.set(row.id, row);
  }
  return Array.from(merged.values());
}

export async function getDeadLetterCount(accountId?: string): Promise<number> {
  return (await listDeadLetterItems(accountId)).length;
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
  pendingDeleteAttemptIds.delete(rec.clientId);

  const db = getOfflineDb();
  if (!db) {
    memAttempts.set(rec.clientId, rec);
    return;
  }

  try {
    await db.pendingAttempts.put(rec);
    memAttempts.delete(rec.clientId);
  } catch {
    idbDegradedToMemory = true;
    memAttempts.set(rec.clientId, rec);
  }
}

export async function getPendingAttemptsDexie(accountId?: string): Promise<PendingAttemptRecord[]> {
  const db = getOfflineDb();
  let durableRows: PendingAttemptRecord[] = [];
  if (db) {
    await reconcilePendingDurableMutations(db);
    try {
      durableRows = accountId
        ? await db.pendingAttempts.where('accountId').equals(accountId).toArray()
        : await db.pendingAttempts.toArray();
    } catch {
      idbDegradedToMemory = true;
      durableRows = [];
    }
  }

  const merged = new Map<string, PendingAttemptRecord>();
  for (const row of durableRows) {
    if (pendingDeleteAttemptIds.has(row.clientId)) continue;
    merged.set(row.clientId, row);
  }
  for (const row of memAttempts.values()) {
    if (accountId && row.accountId !== accountId) continue;
    if (pendingDeleteAttemptIds.has(row.clientId)) continue;
    merged.set(row.clientId, row);
  }
  return Array.from(merged.values());
}

export async function removePendingAttemptDexie(clientId: string): Promise<void> {
  memAttempts.delete(clientId);
  const db = getOfflineDb();
  if (!db) return;

  try {
    await db.pendingAttempts.delete(clientId);
    pendingDeleteAttemptIds.delete(clientId);
  } catch {
    idbDegradedToMemory = true;
    pendingDeleteAttemptIds.add(clientId);
  }
}

export async function clearOutboxMemoryFallback(): Promise<void> {
  memEvents.clear();
  memAttempts.clear();
  memDeadLetters.clear();
  pendingDeleteEventIds.clear();
  pendingQuarantineEvents.clear();
  pendingRetryOverlays.clear();
  pendingDeleteAttemptIds.clear();
  idbDegradedToMemory = false;
}
