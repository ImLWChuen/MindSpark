import { Eye } from 'lucide-react';
import type { ClassroomCommandRecord } from '@shared/models/index.js';

export interface GlobalPauseOverlayProps {
  command: ClassroomCommandRecord;
  onEducatorResume?: () => void;
}

export function GlobalPauseOverlay({ command, onEducatorResume }: GlobalPauseOverlayProps) {
  const customMessage =
    typeof command.payload?.message === 'string' && command.payload.message.trim()
      ? command.payload.message.trim()
      : 'Eyes on Teacher — your lesson progress is safely paused.';

  return (
    <div
      className="ms-pause-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="global-pause-title"
      data-testid="global-pause-overlay"
    >
      <div className="ms-pause-dialog" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: '68px',
            height: '68px',
            margin: '0 auto 14px',
            borderRadius: '50%',
            background: '#E8F9FF',
            border: '3px solid #0066CC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#0066CC',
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
