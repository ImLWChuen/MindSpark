/**
 * client/src/infra/monitoring
 * Responsibility: Client-side latency measurement (<100ms local feedback SLA,
 * <2000ms server request p95 SLA) and online/offline connectivity listeners.
 */
import { clientLogger } from '../logging_audit/index.js';

export const CLIENT_INFRA_MONITORING_PACKAGE = 'infra.monitoring';

export const LOCAL_FEEDBACK_SLA_MS = 100;
export const SERVER_REQUEST_SLA_MS = 2000;

export interface LatencySummary {
  metric: string;
  count: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  withinSla: boolean;
}

const MAX_SAMPLES = 200;
const samples = new Map<string, number[]>();

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export const clientMonitor = {
  recordLatency(metric: string, durationMs: number, slaMs = SERVER_REQUEST_SLA_MS): void {
    const rounded = Number(Math.max(0, durationMs).toFixed(2));
    const list = samples.get(metric) ?? [];
    list.push(rounded);
    if (list.length > MAX_SAMPLES) {
      list.shift();
    }
    samples.set(metric, list);

    if (rounded > slaMs) {
      clientLogger.warn('Client latency exceeded SLA target', {
        metric,
        durationMs: rounded,
        slaMs,
      });
    }
  },

  measureLocal<T>(metric: string, fn: () => T): T {
    const start = nowMs();
    try {
      return fn();
    } finally {
      this.recordLatency(metric, nowMs() - start, LOCAL_FEEDBACK_SLA_MS);
    }
  },

  getSummary(metric: string, slaMs = SERVER_REQUEST_SLA_MS): LatencySummary {
    const list = samples.get(metric) ?? [];
    const sorted = [...list].sort((a, b) => a - b);
    const p95Ms = percentile(sorted, 95);
    return {
      metric,
      count: sorted.length,
      p50Ms: percentile(sorted, 50),
      p95Ms,
      maxMs: sorted[sorted.length - 1] ?? 0,
      withinSla: p95Ms <= slaMs,
    };
  },

  reset(): void {
    samples.clear();
  },

  isOnline(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
      return true;
    }
    return navigator.onLine;
  },

  subscribeConnectivity(listener: (online: boolean) => void): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }
    const handleOnline = () => listener(true);
    const handleOffline = () => listener(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  },
};
