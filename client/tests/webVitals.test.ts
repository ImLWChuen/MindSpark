import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWebVitalsSnapshot,
  initWebVitalsReporting,
  rateWebVital,
  resetWebVitalsForTesting,
  WEB_VITAL_EVENT,
  type WebVitalMetric,
} from '../src/infra/telemetry/webVitals.js';

describe('Real-User Core Web Vitals reporting', () => {
  afterEach(() => {
    resetWebVitalsForTesting();
    vi.restoreAllMocks();
  });

  it('rates LCP, INP, CLS, and TTFB according to Core Web Vitals thresholds', () => {
    expect(rateWebVital('LCP', 1800)).toBe('good');
    expect(rateWebVital('LCP', 3200)).toBe('needs-improvement');
    expect(rateWebVital('LCP', 4500)).toBe('poor');

    expect(rateWebVital('INP', 120)).toBe('good');
    expect(rateWebVital('INP', 350)).toBe('needs-improvement');
    expect(rateWebVital('INP', 650)).toBe('poor');

    expect(rateWebVital('CLS', 0.05)).toBe('good');
    expect(rateWebVital('CLS', 0.18)).toBe('needs-improvement');
    expect(rateWebVital('CLS', 0.31)).toBe('poor');

    expect(rateWebVital('TTFB', 400)).toBe('good');
    expect(rateWebVital('TTFB', 1200)).toBe('needs-improvement');
    expect(rateWebVital('TTFB', 2000)).toBe('poor');
  });

  it('records TTFB and observed LCP/CLS/INP entries and cleans up observers safely', () => {
    const callbacks = new Map<string, (list: { getEntries: () => PerformanceEntry[] }) => void>();
    const disconnectSpy = vi.fn();

    class FakePerformanceObserver {
      static supportedEntryTypes = ['largest-contentful-paint', 'layout-shift', 'event'];
      private cb: (list: { getEntries: () => PerformanceEntry[] }) => void;
      constructor(cb: (list: { getEntries: () => PerformanceEntry[] }) => void) {
        this.cb = cb;
      }
      observe(opts: PerformanceObserverInit) {
        if (opts.type) callbacks.set(opts.type, this.cb);
      }
      disconnect() {
        disconnectSpy();
      }
    }

    vi.stubGlobal('PerformanceObserver', FakePerformanceObserver);
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { responseStart: 320 } as unknown as PerformanceEntry,
    ]);

    const received: WebVitalMetric[] = [];
    const listener = (e: Event) => {
      received.push((e as CustomEvent<WebVitalMetric>).detail);
    };
    window.addEventListener(WEB_VITAL_EVENT, listener);

    const stop = initWebVitalsReporting();
    callbacks.get('largest-contentful-paint')?.({
      getEntries: () => [{ startTime: 1450 } as PerformanceEntry],
    });
    callbacks.get('layout-shift')?.({
      getEntries: () => [
        { value: 0.03, hadRecentInput: false } as unknown as PerformanceEntry,
        { value: 0.5, hadRecentInput: true } as unknown as PerformanceEntry,
      ],
    });
    callbacks.get('event')?.({
      getEntries: () => [{ interactionId: 7, duration: 96 } as unknown as PerformanceEntry],
    });

    const snapshot = getWebVitalsSnapshot();
    expect(snapshot.TTFB?.value).toBe(320);
    expect(snapshot.TTFB?.rating).toBe('good');
    expect(snapshot.LCP?.value).toBe(1450);
    expect(snapshot.LCP?.rating).toBe('good');
    expect(snapshot.CLS?.value).toBe(0.03);
    expect(snapshot.CLS?.rating).toBe('good');
    expect(snapshot.INP?.value).toBe(96);
    expect(snapshot.INP?.rating).toBe('good');
    expect(received.length).toBe(4);

    stop();
    expect(disconnectSpy).toHaveBeenCalledTimes(3);
    window.removeEventListener(WEB_VITAL_EVENT, listener);
  });
});
