import { useEffect, useState } from 'react';
import { clientConfig } from '@infra/configuration/index.js';
import { offlineSyncManager, type SyncStatusSnapshot } from '@service/sync_manager/index.js';

/**
 * Calm, sensory-safe connectivity & offline-sync indicator for MindSpark educators.
 * Surfaces a clear non-alarmist notice while offline, shows queued telemetry sync status,
 * and briefly confirms reconnection.
 */
export function ConnectivityBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<SyncStatusSnapshot>(() =>
    offlineSyncManager.getSnapshot(),
  );

  useEffect(() => {
    const unsubscribe = offlineSyncManager.subscribe((next) => setSyncState(next));
    let hideTimer: number | undefined;

    function handleOffline() {
      if (hideTimer) window.clearTimeout(hideTimer);
      setShowReconnected(false);
      setIsOnline(false);
    }

    function handleOnline() {
      setIsOnline(true);
      setShowReconnected(true);
      hideTimer = window.setTimeout(() => {
        setShowReconnected(false);
      }, clientConfig.defaultToastMs);
    }

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      unsubscribe();
      if (hideTimer) window.clearTimeout(hideTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const isMemoryFallback = syncState.storageMode === 'memory_fallback';

  if (
    isOnline &&
    !showReconnected &&
    syncState.pendingEventCount === 0 &&
    syncState.status !== 'auth_paused' &&
    !isMemoryFallback
  ) {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="ms-alert-error pr-no-print"
        style={{
          backgroundColor: '#FFFBEB',
          borderColor: '#FDE68A',
          color: '#92400E',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        <span aria-hidden="true" style={{ fontWeight: 700 }}>
          ●
        </span>
        <span>
          {isMemoryFallback
            ? `You are offline and persistent IndexedDB storage is unavailable on this browser. ${syncState.pendingEventCount} learning event(s) are held in temporary memory only — keep this tab open until reconnected.`
            : `You are currently offline. Completed sessions and educator notes are saved safely on this device and will sync automatically when you reconnect${syncState.pendingEventCount > 0 ? ` (${syncState.pendingEventCount} learning events queued in IndexedDB).` : '.'}`}
        </span>
      </div>
    );
  }

  if (isMemoryFallback && syncState.pendingEventCount === 0 && !showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="ms-alert-error pr-no-print"
        style={{
          backgroundColor: '#FFFBEB',
          borderColor: '#FDE68A',
          color: '#92400E',
          marginBottom: '12px',
        }}
      >
        Persistent offline storage (IndexedDB) is unavailable in this browser mode. Learning events
        sync normally while online, but temporary memory fallback does not survive page reloads if
        offline.
      </div>
    );
  }

  if (syncState.status === 'auth_paused') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="ms-alert-error pr-no-print"
        style={{ marginBottom: '12px' }}
      >
        Sync paused until sign-in is refreshed ({syncState.pendingEventCount} queued event(s) safely
        preserved on device).
      </div>
    );
  }

  if (syncState.pendingEventCount > 0 && !showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="ms-alert-success pr-no-print"
        style={{
          marginBottom: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <span>
          {syncState.status === 'syncing'
            ? `Syncing ${syncState.pendingEventCount} queued learning event(s)…`
            : `${syncState.pendingEventCount} learning event(s) awaiting sync.`}
        </span>
        <button
          type="button"
          className="btn"
          style={{ minHeight: '36px', fontSize: '0.8rem' }}
          onClick={() => void offlineSyncManager.flushPendingEvents()}
        >
          Sync now
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="ms-alert-success pr-no-print"
      style={{ marginBottom: '12px' }}
    >
      Back online — syncing any saved offline activities and observations.
    </div>
  );
}
