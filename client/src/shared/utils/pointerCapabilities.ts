/**
 * client/src/shared/utils/pointerCapabilities.ts
 * Feature-detected Pointer Events, Apple Pencil / stylus telemetry, and touch coexistence helpers.
 * Uses only standard Web APIs (Pointer Events Level 2/3, CSS Media Queries Level 4) without
 * assuming native iPadOS PencilKit or UA-sniffed hardware capabilities.
 */

export type NormalizedPointerKind = 'pen' | 'touch' | 'mouse';

export interface PointerEnvironmentCapabilities {
  supportsPointerEvents: boolean;
  supportsCoalescedEvents: boolean;
  hasCoarsePointer: boolean;
  hasFinePointer: boolean;
  canHover: boolean;
  maxTouchPoints: number;
}

export interface NormalizedPointerSample {
  clientX: number;
  clientY: number;
  pointerType: NormalizedPointerKind;
  pointerId: number;
  pressure: number;
  tiltX: number;
  tiltY: number;
  twist: number;
  isPrimary: boolean;
}

export function normalizePointerType(pointerType?: string | null): NormalizedPointerKind {
  if (pointerType === 'pen') return 'pen';
  if (pointerType === 'touch') return 'touch';
  return 'mouse';
}

export function detectPointerCapabilities(): PointerEnvironmentCapabilities {
  if (typeof window === 'undefined') {
    return {
      supportsPointerEvents: false,
      supportsCoalescedEvents: false,
      hasCoarsePointer: false,
      hasFinePointer: true,
      canHover: true,
      maxTouchPoints: 0,
    };
  }

  const supportsPointerEvents = typeof window.PointerEvent !== 'undefined';
  const supportsCoalescedEvents =
    supportsPointerEvents &&
    typeof window.PointerEvent.prototype?.getCoalescedEvents === 'function';

  const safeMatchMedia = (query: string, fallback: boolean): boolean => {
    try {
      return typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback;
    } catch {
      return fallback;
    }
  };

  return {
    supportsPointerEvents,
    supportsCoalescedEvents,
    hasCoarsePointer: safeMatchMedia('(any-pointer: coarse)', false),
    hasFinePointer: safeMatchMedia('(any-pointer: fine)', true),
    canHover: safeMatchMedia('(hover: hover)', true),
    maxTouchPoints:
      typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
        ? navigator.maxTouchPoints
        : 0,
  };
}

/**
 * Normalizes raw PointerEvent pressure into [0.15, 1.0].
 * Safari/WebKit and desktop mice report 0 or 0.5 when hardware pressure is unavailable.
 */
export function normalizeStylusPressure(
  rawPressure: number | undefined,
  pointerType?: string | null,
): number {
  const kind = normalizePointerType(pointerType);
  if (kind !== 'pen') return 0.55;
  if (typeof rawPressure !== 'number' || !Number.isFinite(rawPressure) || rawPressure <= 0) {
    return 0.5;
  }
  return Math.max(0.15, Math.min(1, rawPressure));
}

/**
 * Extracts high-frequency coalesced pointer samples (e.g., 120 Hz ProMotion / Apple Pencil)
 * when the browser exposes `getCoalescedEvents()`, falling back safely to the single event.
 */
export function getCoalescedPointerSamples(nativeEvent: PointerEvent): PointerEvent[] {
  const ev = nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] };
  if (typeof ev.getCoalescedEvents === 'function') {
    try {
      const coalesced = ev.getCoalescedEvents();
      if (Array.isArray(coalesced) && coalesced.length > 0) {
        return coalesced;
      }
    } catch {
      // Safari / synthetic test events may throw; fall back cleanly to the source event
    }
  }
  return [nativeEvent];
}

export function extractNormalizedPointerSample(nativeEvent: PointerEvent): NormalizedPointerSample {
  const kind = normalizePointerType(nativeEvent.pointerType);
  const tiltX =
    typeof nativeEvent.tiltX === 'number' && Number.isFinite(nativeEvent.tiltX)
      ? Math.max(-90, Math.min(90, nativeEvent.tiltX))
      : 0;
  const tiltY =
    typeof nativeEvent.tiltY === 'number' && Number.isFinite(nativeEvent.tiltY)
      ? Math.max(-90, Math.min(90, nativeEvent.tiltY))
      : 0;
  const twist =
    typeof nativeEvent.twist === 'number' && Number.isFinite(nativeEvent.twist)
      ? Math.max(0, Math.min(359, nativeEvent.twist))
      : 0;

  return {
    clientX: nativeEvent.clientX,
    clientY: nativeEvent.clientY,
    pointerType: kind,
    pointerId: nativeEvent.pointerId,
    pressure: normalizeStylusPressure(nativeEvent.pressure, kind),
    tiltX,
    tiltY,
    twist,
    isPrimary: nativeEvent.isPrimary !== false,
  };
}

/**
 * Determines whether a pointer input should ink on the canvas or be routed to palm-safe
 * navigation (pan/select) when Apple Pencil / Stylus-Only drawing mode is enabled.
 */
export function shouldRouteTouchToNavigation(
  pointerType: string | null | undefined,
  stylusOnlyMode: boolean,
  isDrawingTool: boolean,
): boolean {
  return stylusOnlyMode && isDrawingTool && normalizePointerType(pointerType) === 'touch';
}

export function safeSetPointerCapture(target: Element | null, pointerId: number): boolean {
  if (!target || typeof (target as HTMLElement).setPointerCapture !== 'function') return false;
  try {
    (target as HTMLElement).setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function safeReleasePointerCapture(target: Element | null, pointerId: number): boolean {
  if (!target || typeof (target as HTMLElement).releasePointerCapture !== 'function') return false;
  try {
    if (
      typeof (target as HTMLElement).hasPointerCapture !== 'function' ||
      (target as HTMLElement).hasPointerCapture(pointerId)
    ) {
      (target as HTMLElement).releasePointerCapture(pointerId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
