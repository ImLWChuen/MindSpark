/**
 * client/src/data/sync_queue
 * Responsibility: Persistent on-device queues of data awaiting server synchronization
 * (Dexie IndexedDB learning-event outbox, durable offline attempts, dead-letter quarantine,
 * and educator observation notes).
 */
export const CLIENT_SYNC_QUEUE_PACKAGE = 'data.sync_queue';

export {
  clearPendingNotes,
  enqueuePendingNote,
  getPendingNotes,
  removePendingNote,
  type PendingNote,
} from './noteQueue.js';

export {
  clearOutboxMemoryFallback,
  computeBackoffWithJitterMs,
  enqueueLearningEvent,
  enqueueLearningEventsBulk,
  enqueuePendingAttemptDexie,
  getDeadLetterCount,
  getDuePendingEvents,
  getEarliestPendingEventAttemptAt,
  getPendingAttemptsDexie,
  getPendingEventCount,
  isOutboxDegradedToMemory,
  listDeadLetterItems,
  markEventsRetryableFailure,
  quarantineDeadLetterEvents,
  removePendingAttemptDexie,
  removeSyncedEvents,
} from './eventOutbox.js';
