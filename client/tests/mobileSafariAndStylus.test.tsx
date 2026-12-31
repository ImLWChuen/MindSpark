import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  detectPointerCapabilities,
  extractNormalizedPointerSample,
  getCoalescedPointerSamples,
  normalizePointerType,
  normalizeStylusPressure,
  safeReleasePointerCapture,
  safeSetPointerCapture,
  shouldRouteTouchToNavigation,
} from '@shared/utils/pointerCapabilities.js';
import {
  ACTIVE_SESSION_DATASET_KEY,
  createSwReloadGuard,
  isLearningSessionActive,
  setLearningSessionActive,
} from '@shared/utils/swUpdateGuard.js';
import {
  clearOutboxMemoryFallback,
  enqueueLearningEvent,
  getDuePendingEvents,
  getPendingEventCount,
  removeSyncedEvents,
} from '@data/sync_queue/eventOutbox.js';
import * as dbAdapter from '@data/database_adapter/index.js';
import { OfflineSyncManager } from '@service/sync_manager/index.js';
import { WhiteboardCanvas } from '@ui/whiteboard/WhiteboardCanvas.js';
import { DEFAULT_SENSORY_CONFIG, type LearningEventInput } from '@shared/models/index.js';

function makeEvent(id: string): LearningEventInput {
  return {
    eventId: id,
    studentId: 'student-safari-1',
    lessonId: 'act-1',
    cardId: 'q-1',
    eventType: 'attempt_correct',
    timestampUtc: new Date().toISOString(),
    activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
    schemaVersion: 1,
    payload: { correct: true },
  };
}

describe('Pointer & Apple Pencil capability utilities', () => {
  it('normalizes pointer types and stylus pressure bounds safely', () => {
    expect(normalizePointerType('pen')).toBe('pen');
    expect(normalizePointerType('touch')).toBe('touch');
    expect(normalizePointerType('mouse')).toBe('mouse');
    expect(normalizePointerType(undefined)).toBe('mouse');

    expect(normalizeStylusPressure(0.72, 'pen')).toBe(0.72);
    expect(normalizeStylusPressure(0.02, 'pen')).toBe(0.15);
    expect(normalizeStylusPressure(1.8, 'pen')).toBe(1);
    expect(normalizeStylusPressure(0, 'pen')).toBe(0.5);
    expect(normalizeStylusPressure(0.9, 'touch')).toBe(0.55);
  });

  it('extracts coalesced pointer samples and falls back cleanly when unsupported or throwing', () => {
    const sampleA = { clientX: 10, clientY: 20, pressure: 0.4, pointerType: 'pen' } as PointerEvent;
    const sampleB = { clientX: 14, clientY: 25, pressure: 0.6, pointerType: 'pen' } as PointerEvent;

    const coalescedEvent = {
      ...sampleB,
      getCoalescedEvents: () => [sampleA, sampleB],
    } as unknown as PointerEvent;
    expect(getCoalescedPointerSamples(coalescedEvent)).toEqual([sampleA, sampleB]);

    const throwingEvent = {
      ...sampleA,
      getCoalescedEvents: () => {
        throw new Error('Safari synthetic event failure');
      },
    } as unknown as PointerEvent;
    expect(getCoalescedPointerSamples(throwingEvent)).toEqual([throwingEvent]);

    const plainEvent = { clientX: 5, clientY: 8, pointerType: 'touch' } as PointerEvent;
    expect(getCoalescedPointerSamples(plainEvent)).toEqual([plainEvent]);
  });

  it('clamps tiltX, tiltY, and twist telemetry and routes touch-to-navigation in stylus-only mode', () => {
    const sample = extractNormalizedPointerSample({
      clientX: 120,
      clientY: 240,
      pointerType: 'pen',
      pointerId: 7,
      pressure: 0.65,
      tiltX: 140,
      tiltY: -120,
      twist: 420,
      isPrimary: true,
    } as PointerEvent);

    expect(sample.tiltX).toBe(90);
    expect(sample.tiltY).toBe(-90);
    expect(sample.twist).toBe(359);
    expect(sample.pressure).toBe(0.65);

    expect(shouldRouteTouchToNavigation('touch', true, true)).toBe(true);
    expect(shouldRouteTouchToNavigation('pen', true, true)).toBe(false);
    expect(shouldRouteTouchToNavigation('touch', false, true)).toBe(false);
    expect(shouldRouteTouchToNavigation('touch', true, false)).toBe(false);
  });

  it('detects pointer capabilities and safely guards pointer capture APIs', () => {
    const caps = detectPointerCapabilities();
    expect(typeof caps.supportsPointerEvents).toBe('boolean');
    expect(typeof caps.maxTouchPoints).toBe('number');

    const el = document.createElement('div');
    expect(safeSetPointerCapture(el, 1)).toBe(false);
    expect(safeReleasePointerCapture(el, 1)).toBe(false);
  });
});

describe('Service Worker active-session reload guard', () => {
  afterEach(() => {
    setLearningSessionActive(false);
    delete document.documentElement.dataset[ACTIVE_SESSION_DATASET_KEY];
  });

  it('never reloads on initial first-time SW claim', () => {
    const onReload = vi.fn();
    const guard = createSwReloadGuard({ hadController: false, onReload });
    guard.handleControllerChange();
    expect(onReload).not.toHaveBeenCalled();
    expect(guard.hasPendingReload()).toBe(false);
    guard.dispose();
  });

  it('defers reload during an active learner session and executes once when the session ends', () => {
    const onReload = vi.fn();
    const guard = createSwReloadGuard({ hadController: true, onReload });

    setLearningSessionActive(true);
    expect(isLearningSessionActive()).toBe(true);

    guard.handleControllerChange();
    expect(onReload).not.toHaveBeenCalled();
    expect(guard.hasPendingReload()).toBe(true);

    // Ending the session triggers the deferred reload cleanly exactly once
    setLearningSessionActive(false);
    expect(isLearningSessionActive()).toBe(false);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(guard.hasPendingReload()).toBe(false);

    // Subsequent session-end events never trigger a duplicate reload
    setLearningSessionActive(true);
    setLearningSessionActive(false);
    expect(onReload).toHaveBeenCalledTimes(1);

    guard.dispose();
  });
});

describe('Safari tab-lifecycle sync hooks & IndexedDB error degradation', () => {
  beforeEach(async () => {
    await clearOutboxMemoryFallback();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await clearOutboxMemoryFallback();
  });

  it('degrades transparently to memory outbox when Safari IndexedDB throws InvalidStateError', async () => {
    const brokenDb = {
      pendingEvents: {
        put: vi.fn().mockRejectedValue(new DOMException('Database closing', 'InvalidStateError')),
        where: vi.fn().mockImplementation(() => {
          throw new DOMException('Database closing', 'InvalidStateError');
        }),
        count: vi.fn().mockRejectedValue(new DOMException('Database closing', 'InvalidStateError')),
        bulkDelete: vi
          .fn()
          .mockRejectedValue(new DOMException('Database closing', 'InvalidStateError')),
      },
    } as unknown as ReturnType<typeof dbAdapter.getOfflineDb>;

    vi.spyOn(dbAdapter, 'getOfflineDb').mockReturnValue(brokenDb);

    await enqueueLearningEvent('acc-safari', makeEvent('evt-fallback-1'));
    expect(await getPendingEventCount('acc-safari')).toBe(1);

    const due = await getDuePendingEvents('acc-safari');
    expect(due).toHaveLength(1);
    expect(due[0].eventId).toBe('evt-fallback-1');

    await removeSyncedEvents(['evt-fallback-1']);
    expect(await getPendingEventCount('acc-safari')).toBe(0);
  });

  it('flushes queued events on visibilitychange (hidden), pagehide, and online transitions', async () => {
    const sender = vi.fn().mockResolvedValue({
      accepted: 1,
      duplicates: 0,
      rejected: [],
    });
    const manager = new OfflineSyncManager(sender);
    const unbind = manager.bindBrowserLifecycle(() => 'acc-lifecycle');

    await enqueueLearningEvent('acc-lifecycle', makeEvent('evt-vis-1'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(sender).toHaveBeenCalledTimes(1);
    });

    await enqueueLearningEvent('acc-lifecycle', makeEvent('evt-pagehide-2'));
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(() => {
      expect(sender).toHaveBeenCalledTimes(2);
    });

    window.dispatchEvent(new Event('offline'));
    expect(manager.getSnapshot().status).toBe('offline');
    expect(manager.getSnapshot().isOnline).toBe(false);

    window.dispatchEvent(new Event('online'));
    expect(manager.getSnapshot().isOnline).toBe(true);

    unbind();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });
});

function dispatchPointer(
  target: Element,
  type: string,
  init: {
    pointerId: number;
    pointerType: string;
    clientX: number;
    clientY: number;
    pressure?: number;
  },
) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(ev, {
    pointerId: { value: init.pointerId },
    pointerType: { value: init.pointerType },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
    pressure: { value: init.pressure ?? 0.5 },
    isPrimary: { value: true },
    button: { value: 0 },
    buttons: { value: type === 'pointerup' ? 0 : 1 },
  });
  fireEvent(target, ev);
}

describe('WhiteboardCanvas stylus pointer interruption and ref-driven hover', () => {
  it('completes and cleans up a pen stroke safely on lostpointercapture without throwing', () => {
    const onCommitStroke = vi.fn();
    const onPenDetected = vi.fn();

    render(
      <WhiteboardCanvas
        strokes={[]}
        objects={[]}
        tool="pen"
        selectSubMode="pointer"
        shapeKind="rectangle"
        stickyColor="butter"
        color="#1d4ed8"
        laserColor="#ef4444"
        opacity={1}
        sizePreset="medium"
        template="blank"
        theme="soft_cream"
        penOnly={false}
        viewport={{ zoom: 1, panX: 0, panY: 0 }}
        selection={[]}
        onViewportChange={vi.fn()}
        onSelectionChange={vi.fn()}
        onPenDetected={onPenDetected}
        onCommitStroke={onCommitStroke}
        onCommitObject={vi.fn()}
        onCommitSceneTransform={vi.fn()}
      />,
    );

    const canvas = screen.getByLabelText('Interactive classroom whiteboard canvas');
    dispatchPointer(canvas, 'pointerdown', {
      pointerId: 11,
      pointerType: 'pen',
      clientX: 40,
      clientY: 50,
      pressure: 0.6,
    });
    dispatchPointer(canvas, 'pointermove', {
      pointerId: 11,
      pointerType: 'pen',
      clientX: 80,
      clientY: 95,
      pressure: 0.7,
    });
    dispatchPointer(canvas, 'lostpointercapture', {
      pointerId: 11,
      pointerType: 'pen',
      clientX: 80,
      clientY: 95,
    });

    expect(onPenDetected).toHaveBeenCalledTimes(1);
    expect(onCommitStroke).toHaveBeenCalledTimes(1);
    expect(onCommitStroke.mock.calls[0][0].isPenInput).toBe(true);
    expect(onCommitStroke.mock.calls[0][0].points.length).toBeGreaterThanOrEqual(2);
  });
});
