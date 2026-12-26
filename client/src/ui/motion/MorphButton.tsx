import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

export type MorphState = 'idle' | 'loading' | 'success' | 'error';

interface MorphButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  state?: MorphState;
  idleLabel: ReactNode;
  loadingLabel?: ReactNode;
  successLabel?: ReactNode;
  errorLabel?: ReactNode;
  idleIcon?: ReactNode;
  /** Optional async click handler that automatically drives idle -> loading -> success/error -> idle. */
  onAction?: () => Promise<void | boolean>;
  resetDelayMs?: number;
  stickySuccess?: boolean;
}

export function MorphButton({
  state: controlledState,
  idleLabel,
  loadingLabel = 'Working…',
  successLabel = 'Done',
  errorLabel = 'Try again',
  idleIcon,
  onAction,
  resetDelayMs = 1800,
  stickySuccess = false,
  className = '',
  disabled,
  onClick,
  type = 'button',
  ...rest
}: MorphButtonProps) {
  const [internalState, setInternalState] = useState<MorphState>('idle');
  const resetTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const currentState: MorphState = controlledState ?? internalState;

  async function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    onClick?.(e);
    if (e.defaultPrevented || !onAction || currentState === 'loading') return;

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    setInternalState('loading');
    try {
      const outcome = await onAction();
      if (!mountedRef.current) return;
      if (outcome === false) {
        setInternalState('idle');
        return;
      }
      setInternalState('success');
      if (!stickySuccess) {
        resetTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setInternalState('idle');
        }, resetDelayMs);
      }
    } catch {
      if (!mountedRef.current) return;
      setInternalState('error');
      resetTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setInternalState('idle');
      }, resetDelayMs + 400);
    }
  }

  const stateClass =
    currentState === 'loading'
      ? 'ms-morph-btn--loading'
      : currentState === 'success'
        ? 'ms-morph-btn--success'
        : currentState === 'error'
          ? 'ms-morph-btn--error'
          : '';

  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || currentState === 'loading'}
      aria-busy={currentState === 'loading' || undefined}
      className={`ms-morph-btn ${stateClass} ${className}`.trim()}
      onClick={(e) => void handleClick(e)}
    >
      {currentState === 'loading' && (
        <>
          <Loader2 size={16} strokeWidth={2.2} className="ms-morph-spinner" aria-hidden="true" />
          <span>{loadingLabel}</span>
        </>
      )}
      {currentState === 'success' && (
        <>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path className="ms-morph-check-path" d="M5 13l4 4L19 7" />
          </svg>
          <span>{successLabel}</span>
        </>
      )}
      {currentState === 'error' && (
        <>
          <AlertCircle size={16} strokeWidth={2.2} aria-hidden="true" />
          <span>{errorLabel}</span>
        </>
      )}
      {currentState === 'idle' && (
        <>
          {idleIcon}
          <span>{idleLabel}</span>
        </>
      )}
    </button>
  );
}
