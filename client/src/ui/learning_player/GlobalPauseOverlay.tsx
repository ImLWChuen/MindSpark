import { useEffect, useRef } from 'react';
import { Eye } from 'lucide-react';
import type { ClassroomCommandRecord } from '@shared/models/index.js';

export interface GlobalPauseOverlayProps {
  command: ClassroomCommandRecord;
  onEducatorResume?: () => void;
}

export function GlobalPauseOverlay({ command, onEducatorResume }: GlobalPauseOverlayProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const customMessage =
    typeof command.payload?.message === 'string' && command.payload.message.trim()
      ? command.payload.message.trim()
      : 'Eyes on Teacher. Your lesson progress is safely paused.';

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const getFocusable = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    const items = getFocusable();
    (items[0] ?? container)?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab') return;
      const focusables = getFocusable();
      if (focusables.length === 0) {
        e.preventDefault();
        container?.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className="ms-pause-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="global-pause-title"
      data-testid="global-pause-overlay"
    >
      <div
        className="ms-pause-dialog"
        ref={dialogRef}
        tabIndex={-1}
        style={{ textAlign: 'center' }}
      >
        <div
          style={{
            width: '68px',
            height: '68px',
            margin: '0 auto 14px',
            borderRadius: '50%',
            background: 'var(--lp-accent-soft, #eaf2ff)',
            border: '2px solid var(--lp-border-strong, #c2cff0)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--lp-accent, #2563eb)',
          }}
          aria-hidden="true"
        >
          <Eye size={34} strokeWidth={2.2} />
        </div>
        <h2 id="global-pause-title" style={{ margin: '0 0 8px', fontSize: '1.5rem' }}>
          Eyes on Teacher
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: '1.05rem', color: 'var(--lp-muted, #485569)' }}>
          {customMessage}
        </p>
        <p style={{ margin: '0 0 18px', fontSize: '0.85rem', color: 'var(--lp-muted, #485569)' }}>
          Issued by {command.issuerName ?? 'your educator'}. Your current card and answers are
          saved.
        </p>
        {onEducatorResume && (
          <button type="button" className="btn btn-primary" onClick={onEducatorResume}>
            Resume Classroom Session
          </button>
        )}
      </div>
    </div>
  );
}
