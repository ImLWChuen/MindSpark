import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export interface SwipeAction {
  id: string;
  label: string;
  tone?: 'primary' | 'danger';
  icon?: ReactNode;
  onTrigger: () => void;
}

interface SwipeableRowProps {
  actions: SwipeAction[];
  children: ReactNode;
  className?: string;
  /** Snap-open horizontal threshold in px. */
  snapThreshold?: number;
  /** Release-to-trigger horizontal threshold in px (triggers primary action). */
  triggerThreshold?: number;
  disabled?: boolean;
}

export function SwipeableRow({
  actions,
  children,
  className = '',
  snapThreshold = 60,
  triggerThreshold = 132,
  disabled = false,
}: SwipeableRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const offsetXRef = useRef(0);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const baseOffsetRef = useRef(0);
  const horizontalLockedRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  function updateOffset(next: number) {
    offsetXRef.current = next;
    setOffsetX(next);
  }

  const actionWidth = Math.max(84, actions.length * 88);

  if (disabled || actions.length === 0) {
    return <div className={className}>{children}</div>;
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Prevent stylus/pen taps or direct taps on secondary action controls from hijacking as swipe;
    // primary row buttons that opt in via data-swipe-surface="true" still allow horizontal swipe.
    if (e.pointerType === 'pen') return;
    const targetEl = e.target as HTMLElement | null;
    const interactiveEl = targetEl?.closest('button, a, input, select, textarea, canvas');
    if (interactiveEl && !interactiveEl.hasAttribute('data-swipe-surface')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = offsetXRef.current;
    horizontalLockedRef.current = false;
    suppressNextClickRef.current = false;
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (startXRef.current === null || startYRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (!horizontalLockedRef.current) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        startXRef.current = null;
        startYRef.current = null;
        return;
      }
      if (Math.abs(dx) < 8) return;
      horizontalLockedRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in jsdom / unsupported environments
      }
    }

    const raw = baseOffsetRef.current + dx;
    if (raw > 0) {
      // Gentle resistance when swiping right past closed position
      updateOffset(Math.min(14, raw * 0.18));
      return;
    }

    const absRaw = Math.abs(raw);
    if (absRaw <= actionWidth) {
      updateOffset(raw);
    } else {
      // Magnetic rubber-band resistance beyond action width
      const excess = absRaw - actionWidth;
      updateOffset(-(actionWidth + excess * 0.28));
    }
  }

  function finishDrag(e?: PointerEvent<HTMLDivElement>) {
    if (e && horizontalLockedRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    const wasDragging = horizontalLockedRef.current;
    startXRef.current = null;
    startYRef.current = null;
    horizontalLockedRef.current = false;
    setIsDragging(false);

    if (!wasDragging) return;
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 0);

    const currentOffset = offsetXRef.current;
    const absOffset = Math.abs(currentOffset);
    if (currentOffset < 0 && absOffset >= triggerThreshold && actions[0]) {
      updateOffset(0);
      actions[0].onTrigger();
      return;
    }

    if (currentOffset < 0 && absOffset >= snapThreshold) {
      updateOffset(-actionWidth);
    } else {
      updateOffset(0);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' && offsetXRef.current !== 0) {
      e.preventDefault();
      updateOffset(0);
    }
  }

  const isRevealed = isDragging || offsetX !== 0;

  return (
    <div className={`ms-swipe-row ${className}`.trim()} onKeyDown={handleKeyDown}>
      <div
        className={`ms-swipe-actions ${isRevealed ? '' : 'ms-swipe-actions--hidden'}`.trim()}
        aria-hidden={offsetX === 0}
      >
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            tabIndex={offsetX === 0 ? -1 : 0}
            className={`ms-swipe-action-btn ${
              action.tone === 'danger'
                ? 'ms-swipe-action-btn--danger'
                : 'ms-swipe-action-btn--primary'
            }`}
            onClick={() => {
              updateOffset(0);
              action.onTrigger();
            }}
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      <div
        className={`ms-swipe-content ${isRevealed ? 'ms-swipe-content--active' : ''} ${
          isDragging ? 'ms-swipe-content--dragging' : ''
        }`.trim()}
        style={{ transform: offsetX === 0 ? undefined : `translate3d(${offsetX}px, 0, 0)` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={(e) => {
          if (suppressNextClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressNextClickRef.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
