import { useEffect, useState } from 'react';
import { clientConfig } from '@infra/configuration/index.js';

/**
 * Calm, sensory-safe connectivity indicator for MindSpark educators.
 * Surfaces a clear non-alarmist notice while offline and briefly confirms reconnection.
 */
export function ConnectivityBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [showReconnected, setShowReconnected] = useState<boolean>(false);

  useEffect(() => {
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
      if (hideTimer) window.clearTimeout(hideTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (isOnline && !showReconnected) {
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
          You are currently offline. Completed sessions and educator notes are saved safely on this
          device and will sync automatically when you reconnect.
        </span>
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
