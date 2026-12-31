import { useCallback, useEffect, useState } from 'react';
import { clientConfig } from '@infra/configuration/index.js';
import './LivePingBadge.css';

const LIVE_PING_EVENT = 'ms:live-ping-pref-changed';

export type PingQuality = 'good' | 'fair' | 'laggy' | 'measuring';

export function classifyPingQuality(latencyMs: number | null, offline: boolean): PingQuality {
  if (offline) return 'laggy';
  if (latencyMs === null) return 'measuring';
  if (latencyMs <= 150) return 'good';
  if (latencyMs <= 350) return 'fair';
  return 'laggy';
}

function storageKeyFor(studentId: string): string {
  return `ms_learner_show_ping_v1:${studentId}`;
}

export function readShowLivePing(studentId: string): boolean {
  if (!studentId || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(storageKeyFor(studentId)) === 'true';
  } catch {
    return false;
  }
}

export function writeShowLivePing(studentId: string, enabled: boolean): void {
  if (!studentId || typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(storageKeyFor(studentId), 'true');
    } else {
      window.localStorage.removeItem(storageKeyFor(studentId));
    }
  } catch {
    // Ignore restricted storage
  }
  window.dispatchEvent(
    new CustomEvent<{ studentId: string; enabled: boolean }>(LIVE_PING_EVENT, {
      detail: { studentId, enabled },
    }),
  );
}

export function useLivePingPreference(studentId: string): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => readShowLivePing(studentId));

  useEffect(() => {
    setEnabledState(readShowLivePing(studentId));
    if (typeof window === 'undefined') return undefined;
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ studentId: string; enabled: boolean }>).detail;
      if (detail?.studentId === studentId) {
        setEnabledState(detail.enabled);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKeyFor(studentId)) {
        setEnabledState(e.newValue === 'true');
      }
    };
    window.addEventListener(LIVE_PING_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LIVE_PING_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [studentId]);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      writeShowLivePing(studentId, next);
    },
    [studentId],
  );

  return [enabled, setEnabled];
}

export interface LivePingBadgeProps {
  enabled: boolean;
  pollIntervalMs?: number;
  compact?: boolean;
}

export function LivePingBadge({
  enabled,
  pollIntervalMs = 5000,
  compact = false,
}: LivePingBadgeProps) {
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [offline, setOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    let controller: AbortController | null = null;

    async function measurePing() {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setOffline(true);
        setLatencyMs(null);
        return;
      }
      controller?.abort();
      controller = new AbortController();
      const started = performance.now();
      try {
        const res = await fetch(`${clientConfig.apiBaseUrl}/health`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!active) return;
        const elapsed = Math.max(1, Math.round(performance.now() - started));
        if (res.ok) {
          setOffline(false);
          setLatencyMs(elapsed);
        } else {
          setOffline(true);
          setLatencyMs(elapsed);
        }
      } catch {
        if (!active || controller.signal.aborted) return;
        setOffline(true);
        setLatencyMs(null);
      }
    }

    void measurePing();
    const timer = window.setInterval(() => {
      void measurePing();
    }, pollIntervalMs);
    const onOnline = () => {
      setOffline(false);
      void measurePing();
    };
    const onOffline = () => {
      setOffline(true);
      setLatencyMs(null);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void measurePing();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, pollIntervalMs]);

  if (!enabled) return null;

  const quality = classifyPingQuality(latencyMs, offline);
  const statusWord =
    quality === 'good'
      ? 'Good'
      : quality === 'fair'
        ? 'Slow'
        : quality === 'laggy'
          ? offline && latencyMs === null
            ? 'Offline'
            : 'Laggy'
          : 'Checking';

  const displayText = latencyMs !== null ? `${latencyMs} ms` : offline ? 'Offline' : 'Ping…';

  return (
    <span
      className={`ms-live-ping ms-live-ping--${quality} ${compact ? 'ms-live-ping--compact' : ''}`}
      role="status"
      aria-label={`Network latency: ${displayText} (${statusWord})`}
      title={`Live ping: ${displayText} · ${statusWord} (Green <=150ms, Yellow 151–350ms, Red >350ms)`}
      data-testid="live-ping-badge"
      data-ping-quality={quality}
    >
      <span className="ms-live-ping-dot" aria-hidden="true" />
      <span className="ms-live-ping-value">{displayText}</span>
    </span>
  );
}
