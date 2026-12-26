/**
 * client/src/service/sync_manager
 * Responsibility: Monitors connectivity, persists learning events locally before network
 * transmission, batches up to 100 events or flushes after 5 seconds (whichever comes first),
 * auto-syncs on reconnect with capped exponential backoff + jitter, classifies errors strictly,
 * quarantines permanently invalid payloads without silent loss, and exposes visible sync status.
 */
import type { LearningEventInput } from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';
import { apiFetch, tokenStorage } from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
  enqueueLearningEvent,
  enqueueLearningEventsBulk,
  getDeadLetterCount,
  getDuePendingEvents,
  getPendingEventCount,
  markEventsRetryableFailure,
  quarantineDeadLetterEvents,
  removeSyncedEvents,
} from '@data/sync_queue/index.js';
import { purgeCachedViewsForAccountSwitch } from '@data/local_cache/index.js';

export const CLIENT_SYNC_MANAGER_PACKAGE = 'service.sync_manager';

export const SYNC_BATCH_MAX_EVENTS = 100;
export const SYNC_FLUSH_INTERVAL_MS = 5_000;

export type SyncLifecycleStatus = 'idle' | 'syncing' | 'offline' | 'auth_paused' | 'error';

export interface SyncStatusSnapshot {
  status: SyncLifecycleStatus;
  pendingEventCount: number;
  deadLetterCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  isOnline: boolean;
}

export interface FlushEventsResult {
  sentBatches: number;
  accepted: number;
  duplicates: number;
  quarantined: number;
  remaining: number;
  pausedForAuth: boolean;
}

type SyncListener = (snapshot: SyncStatusSnapshot) => void;

export type TelemetryBatchSender = (
  events: LearningEventInput[],
) => Promise<TelemetryBatchIngestResponse>;

function defaultBatchSender(events: LearningEventInput[]): Promise<TelemetryBatchIngestResponse> {
  return apiFetch<TelemetryBatchIngestResponse>('/telemetry/events/batch', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

function getActiveAccountId(): string {
  return tokenStorage.getUser()?.id ?? 'anonymous-device';
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

export class OfflineSyncManager {
  private readonly listeners = new Set<SyncListener>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlightFlush: Promise<FlushEventsResult> | null = null;
  private sender: TelemetryBatchSender;
  private state: SyncStatusSnapshot = {
    status: isBrowserOnline() ? 'idle' : 'offline',
    pendingEventCount: 0,
    deadLetterCount: 0,
    lastSyncedAt: null,
    lastError: null,
    isOnline: isBrowserOnline(),
  };

  constructor(sender: TelemetryBatchSender = defaultBatchSender) {
    this.sender = sender;
  }

  setBatchSenderForTests(sender: TelemetryBatchSender): void {
    this.sender = sender;
  }

  getSnapshot(): SyncStatusSnapshot {
    return { ...this.state };
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<SyncStatusSnapshot>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  async refreshCounts(accountId = getActiveAccountId()): Promise<SyncStatusSnapshot> {
    const [pendingEventCount, deadLetterCount] = await Promise.all([
      getPendingEventCount(accountId),
      getDeadLetterCount(accountId),
    ]);
    this.emit({
      pendingEventCount,
      deadLetterCount,
      isOnline: isBrowserOnline(),
      status: !isBrowserOnline()
        ? 'offline'
        : this.state.status === 'offline'
          ? 'idle'
          : this.state.status,
    });
    return this.getSnapshot();
  }

  /**
   * Persists a learning event locally BEFORE any network call.
   * Schedules a 5-second flush timer, or triggers an immediate flush when >= 100 events accumulate.
   */
  async recordEvent(event: LearningEventInput, accountId = getActiveAccountId()): Promise<void> {
    await enqueueLearningEvent(accountId, event);
    const pendingEventCount = await getPendingEventCount(accountId);
    this.emit({ pendingEventCount, isOnline: isBrowserOnline() });

    if (!isBrowserOnline()) {
      this.emit({ status: 'offline' });
      return;
    }

    if (pendingEventCount >= SYNC_BATCH_MAX_EVENTS) {
      this.clearFlushTimer();
      void this.flushPendingEvents(accountId);
    } else {
      this.scheduleFlush(accountId);
    }
  }

  async recordEventsBulk(
    events: LearningEventInput[],
    accountId = getActiveAccountId(),
  ): Promise<void> {
    await enqueueLearningEventsBulk(accountId, events);
    const pendingEventCount = await getPendingEventCount(accountId);
    this.emit({ pendingEventCount, isOnline: isBrowserOnline() });
  }

  private scheduleFlush(accountId: string): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = globalThis.setTimeout(() => {
      this.flushTimer = null;
      void this.flushPendingEvents(accountId);
    }, SYNC_FLUSH_INTERVAL_MS);
  }

  clearFlushTimer(): void {
    if (this.flushTimer !== null) {
      globalThis.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  /**
   * Drains due queued learning events in batches of at most 100 per request.
   * Bounded concurrency: overlapping calls share the active in-flight promise.
   */
  flushPendingEvents(
    accountId = getActiveAccountId(),
    options?: { maxBatches?: number; ignoreBackoff?: boolean },
  ): Promise<FlushEventsResult> {
    if (this.inFlightFlush) {
      return this.inFlightFlush;
    }
    this.inFlightFlush = this.runFlushLoop(accountId, options).finally(() => {
      this.inFlightFlush = null;
    });
    return this.inFlightFlush;
  }

  private async runFlushLoop(
    accountId: string,
    options?: { maxBatches?: number; ignoreBackoff?: boolean },
  ): Promise<FlushEventsResult> {
    this.clearFlushTimer();
    if (!isBrowserOnline()) {
      const remaining = await getPendingEventCount(accountId);
      this.emit({ status: 'offline', isOnline: false, pendingEventCount: remaining });
      return {
        sentBatches: 0,
        accepted: 0,
        duplicates: 0,
        quarantined: 0,
        remaining,
        pausedForAuth: false,
      };
    }

    this.emit({ status: 'syncing', lastError: null, isOnline: true });

    let sentBatches = 0;
    let accepted = 0;
    let duplicates = 0;
    let quarantined = 0;
    let pausedForAuth = false;
    const maxBatches = options?.maxBatches ?? 50;

    while (sentBatches < maxBatches) {
      const nowMs = options?.ignoreBackoff ? Number.MAX_SAFE_INTEGER : Date.now();
      const due = await getDuePendingEvents(accountId, SYNC_BATCH_MAX_EVENTS, nowMs);
      if (due.length === 0) break;

      try {
        const response = await this.sender(due.map((r) => r.event));
        sentBatches += 1;
        accepted += response.accepted;
        duplicates += response.duplicates;

        const rejectedByEventId = new Map<string, string>();
        for (const rej of response.rejected ?? []) {
          const target = rej.eventId ?? due[rej.index]?.eventId;
          if (target) rejectedByEventId.set(target, rej.reason);
        }

        const toQuarantine = due
          .filter((r) => rejectedByEventId.has(r.eventId))
          .map((record) => ({
            record,
            reason: rejectedByEventId.get(record.eventId) ?? 'Rejected by server validation',
            httpStatus: 400,
          }));
        const toRemove = due.filter((r) => !rejectedByEventId.has(r.eventId)).map((r) => r.eventId);

        if (toRemove.length > 0) {
          await removeSyncedEvents(toRemove);
        }
        if (toQuarantine.length > 0) {
          await quarantineDeadLetterEvents(toQuarantine);
          quarantined += toQuarantine.length;
        }
      } catch (err) {
        const status = err instanceof ApiClientError ? err.status : 0;
        const message = err instanceof Error ? err.message : 'Telemetry sync failed';

        // 401 Unauthorized: pause cleanly without dropping or retrying in a tight loop
        if (status === 401) {
          pausedForAuth = true;
          this.emit({
            status: 'auth_paused',
            lastError: 'Session expired. Sign in again to resume syncing queued learning events.',
          });
          break;
        }

        // 400/422 Permanent payload schema failure: quarantine batch without silent loss
        if (status === 400 || status === 422) {
          await quarantineDeadLetterEvents(
            due.map((record) => ({ record, reason: message, httpStatus: status })),
          );
          quarantined += due.length;
          clientLogger.warn('sync_manager.batch_quarantined', {
            count: due.length,
            status,
          });
          continue;
        }

        // Transient / 429 / 5xx / Network error: mark backoff with jitter and stop current flush
        const retryAfterSeconds = err instanceof ApiClientError ? err.retryAfterSeconds : undefined;
        await markEventsRetryableFailure(
          due.map((r) => r.eventId),
          message,
          { retryAfterSeconds },
        );
        this.emit({
          status: !isBrowserOnline() ? 'offline' : 'error',
          lastError: message,
        });
        break;
      }
    }

    const [remaining, deadLetterCount] = await Promise.all([
      getPendingEventCount(accountId),
      getDeadLetterCount(accountId),
    ]);

    if (!pausedForAuth && this.state.status === 'syncing') {
      this.emit({
        status: 'idle',
        pendingEventCount: remaining,
        deadLetterCount,
        lastSyncedAt: sentBatches > 0 ? new Date().toISOString() : this.state.lastSyncedAt,
      });
    } else {
      this.emit({ pendingEventCount: remaining, deadLetterCount });
    }

    return {
      sentBatches,
      accepted,
      duplicates,
      quarantined,
      remaining,
      pausedForAuth,
    };
  }

  /**
   * Called on logout or account switch: clears cached learner data of previous accounts
   * without touching unsynced outbox items.
   */
  async handleAccountSwitch(nextAccountId: string | null): Promise<void> {
    this.clearFlushTimer();
    await purgeCachedViewsForAccountSwitch(nextAccountId);
    if (nextAccountId) {
      await this.refreshCounts(nextAccountId);
    } else {
      this.emit({ status: 'idle', pendingEventCount: 0, deadLetterCount: 0, lastError: null });
    }
  }
}

export const offlineSyncManager = new OfflineSyncManager();
