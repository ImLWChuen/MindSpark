import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';

export function useDenialShake() {
  const [shaking, setShaking] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerShake = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
      timerRef.current = window.setTimeout(() => {
        setShaking(false);
        timerRef.current = null;
      }, 340);
    });
  }, []);

  return {
    shaking,
    triggerShake,
    shakeClassName: shaking ? 'ms-denial-shake' : '',
  };
}

interface InlineFieldErrorProps {
  id: string;
  message?: string | null;
}

export function InlineFieldError({ id, message }: InlineFieldErrorProps) {
  const open = Boolean(message);
  return (
    <div
      className={`ms-inline-error-collapse ${open ? 'ms-inline-error-collapse--open' : ''}`}
      aria-live="polite"
    >
      <div className="ms-inline-error-inner">
        {open && (
          <p id={id} role="alert" className="ms-inline-error-text">
            <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
            <span>{message}</span>
          </p>
        )}
      </div>
    </div>
  );
}
