import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

interface OptimisticToggleProps {
  checked: boolean;
  onToggle: (nextChecked: boolean) => Promise<void>;
  onError?: (err: unknown) => void;
  role?: 'switch' | 'button';
  ariaLabel?: string;
  disabled?: boolean;
  /** Disable burst/pop animations for sensory-safe / calm learner mode. */
  calmMode?: boolean;
  className?: string;
  activeClassName?: string;
  style?: CSSProperties;
  children: (state: { checked: boolean; pending: boolean }) => ReactNode;
}

export function OptimisticToggle({
  checked,
  onToggle,
  onError,
  role = 'button',
  ariaLabel,
  disabled = false,
  calmMode = false,
  className = '',
  activeClassName = '',
  style,
  children,
}: OptimisticToggleProps) {
  const [optimistic, setOptimistic] = useState(checked);
  const [pending, setPending] = useState(false);
  const [popping, setPopping] = useState(false);
  const popTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!pending) {
      setOptimistic(checked);
    }
  }, [checked, pending]);

  async function handleClick() {
    if (disabled || pending) return;
    const previous = optimistic;
    const next = !previous;
    setOptimistic(next);
    setPending(true);

    if (!calmMode) {
      setPopping(false);
      window.requestAnimationFrame(() => {
        if (!mountedRef.current) return;
        setPopping(true);
        if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
        popTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setPopping(false);
        }, 380);
      });
    }

    try {
      await onToggle(next);
    } catch (err) {
      if (mountedRef.current) {
        setOptimistic(previous);
      }
      onError?.(err);
    } finally {
      if (mountedRef.current) {
        setPending(false);
      }
    }
  }

  const ariaProps =
    role === 'switch'
      ? { role: 'switch' as const, 'aria-checked': optimistic }
      : { 'aria-pressed': optimistic };

  return (
    <button
      type="button"
      {...ariaProps}
      aria-label={ariaLabel}
      aria-busy={pending || undefined}
      disabled={disabled || pending}
      style={style}
      className={`ms-opt-toggle ${popping ? 'ms-opt-toggle--pop' : ''} ${
        optimistic ? activeClassName : ''
      } ${className}`.trim()}
      onClick={() => void handleClick()}
    >
      {!calmMode && <span className="ms-opt-burst-ring" aria-hidden="true" />}
      {children({ checked: optimistic, pending })}
    </button>
  );
}
