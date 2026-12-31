/**
 * client/src/service/sync_manager
 * Responsibility: Monitors connectivity, persists learning events locally before network
 * transmission, batches up to 100 events or flushes after 5 seconds (whichever comes first),
 * auto-syncs on reconnect with capped exponential backoff + jitter, classifies errors strictly,
 * quarantines permanently invalid payloads without silent loss, and exposes visible sync status.
 */
import type { LearningEventInput } from '@shared/models/index.js';
import type { TelemetryBatchIngestResponse } from '@shared/types/index.js';
import {
  apiFetch,
  isLearnerSessionActive,
  learnerApiFetch,
  learnerTokenStorage,
  tokenStorage,
} from '@infra/authentication/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import {
  enqueueLearningEvent,
  enqueueLearningEventsBulk,
  getDeadLetterCount,
  getDuePendingEvents,
  getEarliestPendingEventAttemptAt,
  getPendingEventCount,
  isOutboxDegradedToMemory,
  markEventsRetryableFailure,
  quarantineDeadLetterEvents,
  removeSyncedEvents,
} from '@data/sync_queue/index.js';
import { isIndexedDbAvailable, type PendingEventRecord } from '@data/database_adapter/index.js';
import { purgeCachedViewsForAccountSwitch } from '@data/local_cache/index.js';

export const CLIENT_SYNC_MANAGER_PACKAGE = 'service.sync_manager';

export const SYNC_BATCH_MAX_EVENTS = 100;
export const SYNC_FLUSH_INTERVAL_MS = 5_000;

export type SyncLifecycleStatus = 'idle' | 'syncing' | 'offline' | 'auth_paused' | 'error';
export type OfflineStorageMode = 'indexeddb' | 'memory_fallback';

export interface SyncStatusSnapshot {
  status: SyncLifecycleStatus;
  storageMode: OfflineStorageMode;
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
  if (isLearnerSessionActive()) {
    return learnerApiFetch<TelemetryBatchIngestResponse>(
      '/learner-auth/me/telemetry/events/batch',
      {
        method: 'POST',
        body: JSON.stringify({ events }),
      },
    );
  }
  return apiFetch<TelemetryBatchIngestResponse>('/telemetry/events/batch', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

function getActiveAccountId(): string {
  return tokenStorage.getUser()?.id ?? learnerTokenStorage.getLearner()?.id ?? 'anonymous-device';
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function detectStorageMode(): OfflineStorageMode {
  return isIndexedDbAvailable() && !isOutboxDegradedToMemory() ? 'indexeddb' : 'memory_fallback';
}

export class OfflineSyncManager {
  private readonly listeners = new Set<SyncListener>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private continuationTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlightFlush: Promise<FlushEventsResult> | null = null;
  private activeFlushAccountId: string | null = null;
  private activeFlushVersion = -1;
  private accountSessionVersion = 0;
  private lifecycleCleanup: (() => void) | null = null;
  private sender: TelemetryBatchSender;
  private state: SyncStatusSnapshot = {
    status: isBrowserOnline() ? 'idle' : 'offline',
    storageMode: detectStorageMode(),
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
    return { ...this.state, storageMode: detectStorageMode() };
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<SyncStatusSnapshot>): void {
    this.state = { ...this.state, storageMode: detectStorageMode(), ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  async refreshCounts(accountId = getActiveAccountId()): Promise<SyncStatusSnapshot> {
    const version = this.accountSessionVersion;
    const [pendingEventCount, deadLetterCount] = await Promise.all([
      getPendingEventCount(accountId),
      getDeadLetterCount(accountId),
    ]);
    if (version !== this.accountSessionVersion) {
      return this.getSnapshot();
    }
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
    const version = this.accountSessionVersion;
    await enqueueLearningEvent(accountId, event);
    const pendingEventCount = await getPendingEventCount(accountId);
    if (version !== this.accountSessionVersion) return;

    this.emit({ pendingEventCount, isOnline: isBrowserOnline() });

    if (!isBrowserOnline()) {
      this.emit({ status: 'offline' });
      return;
    }

    if (pendingEventCount >= SYNC_BATCH_MAX_EVENTS) {
      this.clearFlushTimer();
      void this.flushPendingEvents(accountId);
    } else {
      this.scheduleFlush(accountId, version);
    }
  }

  async recordEventsBulk(
    events: LearningEventInput[],
    accountId = getActiveAccountId(),
  ): Promise<void> {
    const version = this.accountSessionVersion;
    await enqueueLearningEventsBulk(accountId, events);
    const pendingEventCount = await getPendingEventCount(accountId);
    if (version !== this.accountSessionVersion) return;
    this.emit({ pendingEventCount, isOnline: isBrowserOnline() });
  }

  private scheduleFlush(accountId: string, version: number): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = globalThis.setTimeout(() => {
      this.flushTimer = null;
      if (version !== this.accountSessionVersion) return;
      void this.flushPendingEvents(accountId);
    }, SYNC_FLUSH_INTERVAL_MS);
  }

  private scheduleContinuationFlush(accountId: string, version: number, delayMs = 250): void {
    if (this.continuationTimer !== null) return;
    this.continuationTimer = globalThis.setTimeout(() => {
      this.continuationTimer = null;
      if (version !== this.accountSessionVersion || !isBrowserOnline()) return;
      void this.flushPendingEvents(accountId);
    }, delayMs);
  }

  private scheduleRetryFlush(accountId: string, version: number, delayMs: number): void {
    if (this.retryTimer !== null) {
      globalThis.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const clampedDelay = Math.max(250, Math.min(delayMs, 60_000));
    this.retryTimer = globalThis.setTimeout(() => {
      this.retryTimer = null;
      if (version !== this.accountSessionVersion || !isBrowserOnline()) return;
      void this.flushPendingEvents(accountId);
    }, clampedDelay);
  }

  clearFlushTimer(): void {
    if (this.flushTimer !== null) {
      globalThis.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearFlushTimer();
    if (this.retryTimer !== null) {
      globalThis.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.continuationTimer !== null) {
      globalThis.clearTimeout(this.continuationTimer);
      this.continuationTimer = null;
    }
  }

  /**
   * Drains due queued learning events in batches of at most 100 per request.
   * Bounded concurrency scoped per account & session version so account switches
   * can never join or bleed state from a previous account's in-flight flush.
   */
  flushPendingEvents(
    accountId = getActiveAccountId(),
    options?: { maxBatches?: number; ignoreBackoff?: boolean },
  ): Promise<FlushEventsResult> {
    const version = this.accountSessionVersion;
    if (
      this.inFlightFlush &&
      this.activeFlushAccountId === accountId &&
      this.activeFlushVersion === version
    ) {
      return this.inFlightFlush;
    }

    const run = this.runFlushLoop(accountId, version, options).finally(() => {
      if (this.inFlightFlush === run) {
        this.inFlightFlush = null;
        this.activeFlushAccountId = null;
        this.activeFlushVersion = -1;
      }
    });
    this.inFlightFlush = run;
    this.activeFlushAccountId = accountId;
    this.activeFlushVersion = version;
    return run;
  }

  private async sendBatchWithBisection(
    due: PendingEventRecord[],
    sessionVersion: number,
  ): Promise<{ sentBatches: number; accepted: number; duplicates: number; quarantined: number }> {
    if (due.length === 0 || sessionVersion !== this.accountSessionVersion) {
      return { sentBatches: 0, accepted: 0, duplicates: 0, quarantined: 0 };
    }

    try {
      const response = await this.sender(due.map((r) => r.event));
      if (sessionVersion !== this.accountSessionVersion) {
        return {
          sentBatches: 1,
          accepted: response.accepted,
          duplicates: response.duplicates,
          quarantined: 0,
        };
      }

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
      }

      return {
        sentBatches: 1,
        accepted: response.accepted,
        duplicates: response.duplicates,
        quarantined: toQuarantine.length,
      };
    } catch (err) {
      const status = err instanceof ApiClientError ? err.status : 0;
      const message = err instanceof Error ? err.message : 'Telemetry sync failed';

      // On 400/422 batch-level rejection, bisect down to single events so valid siblings are never quarantined
      if (status === 400 || status === 422) {
        if (sessionVersion !== this.accountSessionVersion) {
          return { sentBatches: 0, accepted: 0, duplicates: 0, quarantined: 0 };
        }
        if (due.length === 1) {
          await quarantineDeadLetterEvents([
            { record: due[0], reason: message, httpStatus: status },
          ]);
          clientLogger.warn('sync_manager.event_quarantined', {
            count: 1,
            status,
          });
          return { sentBatches: 1, accepted: 0, duplicates: 0, quarantined: 1 };
        }
        const mid = Math.floor(due.length / 2);
        const left = await this.sendBatchWithBisection(due.slice(0, mid), sessionVersion);
        const right = await this.sendBatchWithBisection(due.slice(mid), sessionVersion);
        return {
          sentBatches: left.sentBatches + right.sentBatches,
          accepted: left.accepted + right.accepted,
          duplicates: left.duplicates + right.duplicates,
          quarantined: left.quarantined + right.quarantined,
        };
      }

      throw err;
    }
  }

  private async runFlushLoop(
    accountId: string,
    sessionVersion: number,
    options?: { maxBatches?: number; ignoreBackoff?: boolean },
  ): Promise<FlushEventsResult> {
    this.clearFlushTimer();
    if (sessionVersion !== this.accountSessionVersion) {
      return {
        sentBatches: 0,
        accepted: 0,
        duplicates: 0,
        quarantined: 0,
        remaining: 0,
        pausedForAuth: false,
      };
    }

    if (!isBrowserOnline()) {
      const remaining = await getPendingEventCount(accountId);
      if (sessionVersion === this.accountSessionVersion) {
        this.emit({ status: 'offline', isOnline: false, pendingEventCount: remaining });
      }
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
    let hadRetryableFailure = false;
    const maxBatches = options?.maxBatches ?? 50;

    while (sentBatches < maxBatches) {
      if (sessionVersion !== this.accountSessionVersion) break;
      const nowMs = options?.ignoreBackoff ? Number.MAX_SAFE_INTEGER : Date.now();
      const due = await getDuePendingEvents(accountId, SYNC_BATCH_MAX_EVENTS, nowMs);
      if (due.length === 0 || sessionVersion !== this.accountSessionVersion) break;

      try {
        const outcome = await this.sendBatchWithBisection(due, sessionVersion);
        sentBatches += outcome.sentBatches;
        accepted += outcome.accepted;
        duplicates += outcome.duplicates;
        quarantined += outcome.quarantined;
      } catch (err) {
        if (sessionVersion !== this.accountSessionVersion) break;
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

        // Transient / 429 / 5xx / Network error: mark backoff with jitter and schedule wake-up retry
        hadRetryableFailure = true;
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

    if (sessionVersion === this.accountSessionVersion) {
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

      if (remaining > 0 && !pausedForAuth && isBrowserOnline()) {
        if (hadRetryableFailure) {
          const earliestAttemptAt = await getEarliestPendingEventAttemptAt(accountId);
          if (earliestAttemptAt !== null && sessionVersion === this.accountSessionVersion) {
            this.scheduleRetryFlush(accountId, sessionVersion, earliestAttemptAt - Date.now());
          }
        } else if (sentBatches >= maxBatches) {
          this.scheduleContinuationFlush(accountId, sessionVersion);
        }
      }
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
   * Called on logout or account switch: invalidates in-flight session version, clears pending
   * timers and cached learner views of previous accounts without discarding unsynced outbox items.
   */
  async handleAccountSwitch(nextAccountId: string | null): Promise<void> {
    this.accountSessionVersion += 1;
    this.clearAllTimers();
    this.inFlightFlush = null;
    this.activeFlushAccountId = null;
    this.activeFlushVersion = -1;
    this.emit({
      status: isBrowserOnline() ? 'idle' : 'offline',
      pendingEventCount: 0,
      deadLetterCount: 0,
      lastError: null,
    });
    await purgeCachedViewsForAccountSwitch(nextAccountId);
    if (nextAccountId) {
      await this.refreshCounts(nextAccountId);
    }
  }

  /**
   * Attaches browser lifecycle listeners tailored for mobile Safari / iPadOS PWA suspension:
   * - `online`: immediately drains queued events and clears offline state.
   * - `offline`: pauses timers and reflects offline status visibly.
   * - `visibilitychange`: flushes before background suspension (`hidden`) and resumes on `visible`.
   * - `pagehide`: attempts a best-effort flush before Safari freezes/terminates the tab.
   */
  bindBrowserLifecycle(
    resolveAccountId: () => string | null = () => getActiveAccountId(),
  ): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => undefined;
    }
    this.lifecycleCleanup?.();

    const triggerFlush = () => {
      const accountId = resolveAccountId();
      if (!accountId || !isBrowserOnline()) return;
      void this.flushPendingEvents(accountId);
    };

    const handleOnline = () => {
      this.emit({
        isOnline: true,
        status: this.state.status === 'offline' ? 'idle' : this.state.status,
      });
      triggerFlush();
    };

    const handleOffline = () => {
      this.clearAllTimers();
      this.emit({ isOnline: false, status: 'offline' });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerFlush();
      } else if (document.visibilityState === 'visible') {
        const accountId = resolveAccountId();
        if (accountId) {
          const sessionVersion = this.accountSessionVersion;
          void this.refreshCounts(accountId).then(() => {
            if (
              sessionVersion === this.accountSessionVersion &&
              this.lifecycleCleanup === dispose &&
              isBrowserOnline()
            ) {
              void this.flushPendingEvents(accountId);
            }
          });
        }
      }
    };

    const handlePageHide = () => {
      triggerFlush();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const dispose = () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (this.lifecycleCleanup === dispose) {
        this.lifecycleCleanup = null;
      }
    };

    this.lifecycleCleanup = dispose;
    return dispose;
  }
}

export const offlineSyncManager = new OfflineSyncManager();
