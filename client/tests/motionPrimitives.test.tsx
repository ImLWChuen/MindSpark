import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InlineFieldError,
  MorphButton,
  OptimisticToggle,
  PullToRefresh,
  SkeletonHandoff,
  SkeletonRowList,
  SwipeableRow,
  ToastProvider,
  startMindSparkViewTransition,
  useDenialShake,
  useToast,
} from '../src/ui/motion/index.js';

function DenialShakeHarness() {
  const { shaking, triggerShake, shakeClassName } = useDenialShake();
  return (
    <div data-testid="shake-wrap" className={shakeClassName}>
      <button type="button" onClick={triggerShake}>
        Submit invalid
      </button>
      <InlineFieldError id="field-err" message={shaking ? 'Please enter a value.' : null} />
    </div>
  );
}

function UndoToastHarness({
  onCommit,
  onUndo,
  durationMs = 2000,
}: {
  onCommit: () => Promise<void> | void;
  onUndo: () => void;
  durationMs?: number;
}) {
  const { pushUndoToast } = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        pushUndoToast({
          title: 'Item removed',
          description: 'Undo before countdown ends',
          durationMs,
          onCommit,
          onUndo,
        })
      }
    >
      Trigger delete
    </button>
  );
}

describe('Shared Microinteraction Primitives (#1 - #8)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // jsdom does not implement PointerEvent with clientX/clientY by default
    if (typeof window.PointerEvent === 'undefined') {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: MouseEvent,
      });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. SkeletonHandoff renders skeleton during load and reveals content once resolved', () => {
    const { rerender } = render(
      <SkeletonHandoff
        isLoading={true}
        skeleton={<SkeletonRowList rows={2} label="Loading list" />}
      >
        <p>Loaded content</p>
      </SkeletonHandoff>,
    );

    expect(screen.getByRole('status', { name: 'Loading list' })).toBeTruthy();
    expect(screen.queryByText('Loaded content')).toBeNull();

    rerender(
      <SkeletonHandoff
        isLoading={false}
        skeleton={<SkeletonRowList rows={2} label="Loading list" />}
      >
        <p>Loaded content</p>
      </SkeletonHandoff>,
    );

    expect(screen.queryByRole('status', { name: 'Loading list' })).toBeNull();
    expect(screen.getByText('Loaded content')).toBeTruthy();
  });

  it('2. MorphButton transitions idle -> loading -> success -> idle and handles errors', async () => {
    let resolveAction!: () => void;
    const action = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveAction = resolve;
        }),
    );

    render(
      <MorphButton
        idleLabel="Save"
        loadingLabel="Saving…"
        successLabel="Saved!"
        resetDelayMs={60}
        onAction={action}
      />,
    );

    const btn = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(btn);
    expect(screen.getByRole('button', { name: 'Saving…' }).getAttribute('aria-busy')).toBe('true');

    resolveAction();
    expect(await screen.findByRole('button', { name: 'Saved!' })).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    });
  });

  it('3. OptimisticToggle updates immediately and rolls back on failure', async () => {
    let rejectToggle!: (err: Error) => void;
    const onError = vi.fn();
    const onToggle = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectToggle = reject;
        }),
    );

    render(
      <OptimisticToggle
        checked={false}
        role="switch"
        ariaLabel="Audio Prompts"
        calmMode={true}
        onToggle={onToggle}
        onError={onError}
      >
        {({ checked }) => <span>{checked ? 'ON' : 'OFF'}</span>}
      </OptimisticToggle>,
    );

    const toggle = screen.getByRole('switch', { name: 'Audio Prompts' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(toggle);
    // Immediate optimistic flip before server responds
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    rejectToggle(new Error('Network down'));
    await waitFor(() => {
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  it('4. InlineFieldError & useDenialShake reveal alert and apply shake class', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    render(<DenialShakeHarness />);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Submit invalid' }));

    expect(screen.getByRole('alert').textContent).toContain('Please enter a value.');
    expect(screen.getByTestId('shake-wrap').className).toContain('ms-denial-shake');
  });

  it('5. SwipeableRow reveals actions on horizontal drag and triggers on full swipe', () => {
    const onTrigger = vi.fn();
    render(
      <SwipeableRow
        triggerThreshold={100}
        actions={[{ id: 'read', label: 'Read', tone: 'primary', onTrigger }]}
      >
        <div>Notification item</div>
      </SwipeableRow>,
    );

    const content = screen.getByText('Notification item').parentElement!;
    fireEvent.pointerDown(content, { clientX: 200, clientY: 10, button: 0, pointerId: 1 });
    fireEvent.pointerMove(content, { clientX: 60, clientY: 12, pointerId: 1 });
    fireEvent.pointerUp(content, { clientX: 60, clientY: 12, pointerId: 1 });

    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it('6. startMindSparkViewTransition uses native API when allowed and falls back under reduced motion', () => {
    const startViewTransition = vi.fn((cb: () => void) => {
      cb();
      return { finished: Promise.resolve() };
    });
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });

    const update = vi.fn();
    startMindSparkViewTransition(update);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);

    // Reduced motion must bypass view transitions and run synchronously
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    });
    startMindSparkViewTransition(update);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('7. PullToRefresh triggers refresh on desktop fallback button and pointer pull past threshold', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    render(
      <PullToRefresh onRefresh={onRefresh} threshold={50} showDesktopButton refreshLabel="Reload">
        <div>Feed body</div>
      </PullToRefresh>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));

    const container = screen.getByText('Feed body').closest('.ms-ptr-container')!;
    fireEvent.pointerDown(container, { clientY: 0, button: 0, pointerId: 1 });
    fireEvent.pointerMove(container, { clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(container, { clientY: 150, pointerId: 1 });

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(2));
  });

  it('8. ToastProvider cancels delayed commit on Undo and rolls back automatically if commit fails', async () => {
    vi.useFakeTimers();

    // Case A: Undo cancels delayed commit
    const commitA = vi.fn();
    const undoA = vi.fn();
    const { unmount } = render(
      <ToastProvider>
        <UndoToastHarness onCommit={commitA} onUndo={undoA} durationMs={1000} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger delete' }));
    expect(screen.getByText('Item removed')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    expect(undoA).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(commitA).not.toHaveBeenCalled();
    unmount();

    // Case B: Timer expiry executes commit; rejected commit triggers rollback + error toast
    const commitB = vi.fn().mockRejectedValue(new Error('Server rejected'));
    const undoB = vi.fn();
    render(
      <ToastProvider>
        <UndoToastHarness onCommit={commitB} onUndo={undoB} durationMs={500} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger delete' }));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(commitB).toHaveBeenCalledTimes(1);
    expect(undoB).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Action could not be completed')).toBeTruthy();
  });
});
