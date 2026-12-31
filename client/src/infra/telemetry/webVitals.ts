/**
 * client/src/infra/telemetry/webVitals.ts
 * Responsibility: Lightweight, zero-PII Real-User Core Web Vitals observer (LCP, INP, CLS, TTFB)
 * using standard PerformanceObserver APIs with safe fallbacks for iOS/iPadOS Safari.
 */

export type WebVitalName = 'LCP' | 'INP' | 'CLS' | 'TTFB';
export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';

export interface WebVitalMetric {
  name: WebVitalName;
  value: number;
  rating: WebVitalRating;
  recordedAt: string;
  viewportClass: 'mobile' | 'tablet' | 'desktop';
}

export const WEB_VITAL_EVENT = 'ppdk:web-vital';

const THRESHOLDS: Record<WebVitalName, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  INP: { good: 200, poor: 500 },
  CLS: { good: 0.1, poor: 0.25 },
  TTFB: { good: 800, poor: 1800 },
};

export function rateWebVital(name: WebVitalName, value: number): WebVitalRating {
  const { good, poor } = THRESHOLDS[name];
  if (value <= good) return 'good';
  if (value <= poor) return 'needs-improvement';
  return 'poor';
}

function resolveViewportClass(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  if (width < 768) return 'mobile';
  if (width <= 1180) return 'tablet';
  return 'desktop';
}

const vitalsStore = new Map<WebVitalName, WebVitalMetric>();

export function getWebVitalsSnapshot(): Partial<Record<WebVitalName, WebVitalMetric>> {
  const snapshot: Partial<Record<WebVitalName, WebVitalMetric>> = {};
  for (const [name, metric] of vitalsStore.entries()) {
    snapshot[name] = { ...metric };
  }
  return snapshot;
}

export function resetWebVitalsForTesting(): void {
  vitalsStore.clear();
}

function recordMetric(name: WebVitalName, rawValue: number): void {
  if (!Number.isFinite(rawValue) || rawValue < 0) return;
  const rounded = name === 'CLS' ? Math.round(rawValue * 10000) / 10000 : Math.round(rawValue);
  const metric: WebVitalMetric = {
    name,
    value: rounded,
    rating: rateWebVital(name, rounded),
    recordedAt: new Date().toISOString(),
    viewportClass: resolveViewportClass(),
  };
  vitalsStore.set(name, metric);
  if (typeof window !== 'undefined') {
    (
      window as unknown as {
        __MINDSPARK_WEB_VITALS__?: Partial<Record<WebVitalName, WebVitalMetric>>;
      }
    ).__MINDSPARK_WEB_VITALS__ = getWebVitalsSnapshot();
    window.dispatchEvent(new CustomEvent(WEB_VITAL_EVENT, { detail: metric }));
  }
}

/**
 * Starts observing browser Core Web Vitals (TTFB, LCP, CLS, INP).
 * Returns a cleanup callback that disconnects all PerformanceObservers.
 */
export function initWebVitalsReporting(): () => void {
  if (typeof window === 'undefined' || typeof performance === 'undefined') {
    return () => {};
  }

  // 1. TTFB from Navigation Timing Level 2
  try {
    const navEntries = performance.getEntriesByType?.('navigation');
    const nav = navEntries?.[0] as PerformanceNavigationTiming | undefined;
    if (nav && typeof nav.responseStart === 'number' && nav.responseStart > 0) {
      recordMetric('TTFB', nav.responseStart);
    }
  } catch {
    // Ignore unsupported navigation timing
  }

  if (typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const observers: PerformanceObserver[] = [];
  const supported = Array.isArray(PerformanceObserver.supportedEntryTypes)
    ? new Set(PerformanceObserver.supportedEntryTypes)
    : null;

  const tryObserve = (
    type: string,
    opts: PerformanceObserverInit,
    handler: (entries: PerformanceEntry[]) => void,
  ) => {
    if (supported && !supported.has(type)) return;
    try {
      const obs = new PerformanceObserver((list) => {
        handler(list.getEntries());
      });
      obs.observe(opts);
      observers.push(obs);
    } catch {
      // Gracefully skip entry types unsupported in older Safari/WebKit versions
    }
  };

  // 2. Largest Contentful Paint (LCP)
  tryObserve(
    'largest-contentful-paint',
    { type: 'largest-contentful-paint', buffered: true },
    (entries) => {
      const last = entries[entries.length - 1];
      if (last && typeof last.startTime === 'number') {
        recordMetric('LCP', last.startTime);
      }
    },
  );

  // 3. Cumulative Layout Shift (CLS — session window max: <=1s gap, <=5s window)
  let maxClsValue = 0;
  let sessionValue = 0;
  let firstSessionEntryTime = 0;
  let lastSessionEntryTime = 0;
  tryObserve('layout-shift', { type: 'layout-shift', buffered: true }, (entries) => {
    let sawShift = false;
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
      if (!shift.hadRecentInput && typeof shift.value === 'number') {
        sawShift = true;
        const startTime = typeof shift.startTime === 'number' ? shift.startTime : 0;
        if (
          sessionValue > 0 &&
          (startTime - lastSessionEntryTime >= 1000 || startTime - firstSessionEntryTime >= 5000)
        ) {
          sessionValue = 0;
          firstSessionEntryTime = startTime;
        } else if (sessionValue === 0) {
          firstSessionEntryTime = startTime;
        }
        sessionValue += shift.value;
        lastSessionEntryTime = startTime;
        if (sessionValue > maxClsValue) {
          maxClsValue = sessionValue;
        }
      }
    }
    if (sawShift) {
      recordMetric('CLS', maxClsValue);
    }
  });

  // 4. Interaction to Next Paint (INP — distinct interactions, excluding 1 outlier per 50 interactions)
  const interactionDurations = new Map<number, number>();
  let lastRecordedInp: number | null = null;
  tryObserve(
    'event',
    { type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit,
    (entries) => {
      let updated = false;
      for (const entry of entries) {
        const evt = entry as PerformanceEntry & { interactionId?: number; duration?: number };
        if (evt.interactionId && evt.interactionId > 0 && typeof evt.duration === 'number') {
          const prev = interactionDurations.get(evt.interactionId) ?? 0;
          if (evt.duration > prev) {
            interactionDurations.set(evt.interactionId, evt.duration);
            updated = true;
          }
        }
      }
      if (!updated || interactionDurations.size === 0) return;
      const sortedDesc = Array.from(interactionDurations.values()).sort((a, b) => b - a);
      const targetIndex = Math.min(
        sortedDesc.length - 1,
        Math.floor(interactionDurations.size / 50),
      );
      const nextInp = sortedDesc[targetIndex];
      if (nextInp !== lastRecordedInp) {
        lastRecordedInp = nextInp;
        recordMetric('INP', nextInp);
      }
    },
  );

  return () => {
    for (const obs of observers) {
      try {
        obs.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
  };
}
