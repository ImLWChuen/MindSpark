import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ArrowDown, Loader2, RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  children: ReactNode;
  threshold?: number;
  maxPull?: number;
  className?: string;
  showDesktopButton?: boolean;
  refreshLabel?: string;
}

export function PullToRefresh({
  onRefresh,
  children,
  threshold = 64,
  maxPull = 96,
  className = '',
  showDesktopButton = false,
  refreshLabel = 'Refresh',
}: PullToRefreshProps) {
  const [pullPx, setPullPx] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const pullPxRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const startYRef = useRef<number | null>(null);

  function updatePull(next: number) {
    pullPxRef.current = next;
    setPullPx(next);
  }

  function isAtScrollTop(): boolean {
    const el = containerRef.current;
    const elTop = el ? el.scrollTop <= 0 : true;
    const winTop = typeof window !== 'undefined' ? window.scrollY <= 0 : true;
    return elTop && winTop;
  }

  async function executeRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
      updatePull(0);
    }
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (isRefreshing || !isAtScrollTop()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Stylus/pen strokes and interactions on form controls/canvases must not trigger pull-to-refresh
    if (e.pointerType === 'pen') return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('canvas, input, textarea, select, [data-no-ptr="true"]')) return;
    startYRef.current = e.clientY;
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (startYRef.current === null || isRefreshing) return;
    const dy = e.clientY - startYRef.current;
    if (dy <= 6) {
      if (isDragging) updatePull(0);
      return;
    }
    if (!isAtScrollTop()) {
      startYRef.current = null;
      setIsDragging(false);
      updatePull(0);
      return;
    }
    setIsDragging(true);
    // Calibrated elastic resistance curve
    const damped = Math.min(maxPull, Math.round(dy * 0.48));
    updatePull(damped);
  }

  function handlePointerEnd() {
    if (startYRef.current === null) return;
    startYRef.current = null;
    setIsDragging(false);
    if (pullPxRef.current >= threshold) {
      updatePull(52);
      void executeRefresh();
    } else {
      updatePull(0);
    }
  }

  const ready = pullPx >= threshold;
  const ratio = Math.min(1, pullPx / threshold);
  const indicatorHeight = isRefreshing ? 48 : pullPx;

  return (
    <div
      ref={containerRef}
      className={`ms-ptr-container ${className}`.trim()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <div
        className={`ms-ptr-indicator-wrap ${isDragging ? 'ms-ptr-indicator-wrap--dragging' : ''}`}
        style={{
          height: `${indicatorHeight}px`,
          opacity: indicatorHeight > 4 ? 1 : 0,
        }}
        aria-live="polite"
      >
        <div
          className={`ms-ptr-droplet ${ready || isRefreshing ? 'ms-ptr-droplet--ready' : ''}`}
          style={{
            transform: isRefreshing
              ? 'scale(1)'
              : `scaleX(${(0.9 + ratio * 0.14).toFixed(2)}) scaleY(${(0.86 + ratio * 0.18).toFixed(2)})`,
          }}
        >
          {isRefreshing ? (
            <>
              <Loader2
                size={14}
                strokeWidth={2.4}
                className="ms-morph-spinner"
                aria-hidden="true"
              />
              <span>Refreshing…</span>
            </>
          ) : (
            <>
              <ArrowDown
                size={14}
                strokeWidth={2.4}
                aria-hidden="true"
                style={{
                  transform: ready ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 160ms ease',
                }}
              />
              <span>{ready ? 'Release to refresh' : 'Pull to refresh'}</span>
            </>
          )}
        </div>
      </div>

      {showDesktopButton && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
          <button
            type="button"
            className="btn pr-small-btn"
            disabled={isRefreshing}
            aria-label={refreshLabel}
            onClick={() => void executeRefresh()}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={isRefreshing ? 'ms-morph-spinner' : undefined}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing…' : refreshLabel}</span>
          </button>
        </div>
      )}

      {children}
    </div>
  );
}
