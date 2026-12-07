/**
 * client/src/service/sync_manager
 * Responsibility: Monitors connectivity, auto-flushes queued offline updates on reconnect,
 * and exposes manual retry controls with observable sync state.
 */
import { syncQueue, type SyncQueueItem } from '@data/sync_queue/index.js';
import { clientLogger } from '@infra/logging_audit/index.js';
import { clientMonitor } from '@infra/monitoring/index.js';

export const CLIENT_SYNC_MANAGER_PACKAGE = 'service.sync_manager';

export interface SyncStatus {
  online: boolean;
  pendingCount: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncItemHandler = (item: SyncQueueItem) => Promise<void>;
type SyncListener = (status: SyncStatus) => void;

const handlers = new Map<SyncQueueItem['type'], SyncItemHandler>();
const listeners = new Set<SyncListener>();

let isSyncing = false;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;

function buildStatus(userId?: string): SyncStatus {
  return {
    online: clientMonitor.isOnline(),
    pendingCount: syncQueue.count(userId),
    isSyncing,
    lastSyncedAt,
    lastError,
  };
}

function notify(userId?: string): void {
  const snapshot = buildStatus(userId);
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export const syncManager = {
  registerHandler(type: SyncQueueItem['type'], handler: SyncItemHandler): void {
    handlers.set(type, handler);
  },

  getStatus(userId?: string): SyncStatus {
    return buildStatus(userId);
  },

  notifyChanged(userId?: string): void {
    notify(userId);
  },

  subscribe(listener: SyncListener, userId?: string): () => void {
    listeners.add(listener);
    listener(buildStatus(userId));
    const unsubscribeNet = clientMonitor.subscribeConnectivity((online) => {
      if (online && userId && syncQueue.count(userId) > 0) {
        void this.flush(userId);
      } else {
        notify(userId);
      }
    });
    return () => {
      listeners.delete(listener);
      unsubscribeNet();
    };
  },

  async flush(userId: string): Promise<{ synced: number; remaining: number }> {
    if (isSyncing) {
      return { synced: 0, remaining: syncQueue.count(userId) };
    }
    const items = syncQueue.list(userId);
    if (items.length === 0) {
      notify(userId);
      return { synced: 0, remaining: 0 };
    }
    if (!clientMonitor.isOnline()) {
      notify(userId);
      return { synced: 0, remaining: items.length };
    }

    isSyncing = true;
    lastError = null;
    notify(userId);

    let synced = 0;
    try {
      for (const item of items) {
        const handler = handlers.get(item.type);
        if (!handler) continue;
        try {
          await handler(item);
          syncQueue.remove(item.id);
          synced += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Sync failed';
          syncQueue.markFailed(item.id, message);
          lastError = message;
          clientLogger.warn('Deferred sync item failed; kept in queue for retry', {
            itemId: item.id,
            type: item.type,
            message,
          });
        }
      }
      if (synced > 0) {
        lastSyncedAt = new Date().toISOString();
      }
    } finally {
      isSyncing = false;
      notify(userId);
    }

    return { synced, remaining: syncQueue.count(userId) };
  },
};
