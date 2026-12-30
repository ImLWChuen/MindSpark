import { useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { profileService } from '@service/profile_service/index.js';

export interface BatchQrStudent {
  id: string;
  displayName: string;
  classroomGroup?: string | null;
  hasActiveQr?: boolean;
}

export interface BatchQrPrintButtonProps {
  students: BatchQrStudent[];
}

/**
 * Generates an A4 2-column printable sheet of student QR sign-in cards
 * with `break-inside: avoid` so teachers can print & cut cards in one click.
 */
export function BatchQrPrintButton({ students }: BatchQrPrintButtonProps) {
  const [generating, setGenerating] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  function openSelection() {
    setSelectedIds(students.filter((s) => !s.hasActiveQr).map((s) => s.id));
    setOpen(true);
  }

  async function handlePrintBatch() {
    const selectedStudents = students.filter((s) => selectedIds.includes(s.id));
    if (selectedStudents.length === 0 || generating) return;
    setGenerating(true);
    try {
      const cards: string[] = [];
      for (const student of selectedStudents) {
        try {
          const res = await profileService.configureQuickAccess(student.id, {
            issueQrToken: true,
          });
          if (!res.qrToken) continue;
          const url = `${window.location.origin}/#/learner-login?qr=${encodeURIComponent(res.qrToken)}`;
          const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
          const safeName = student.displayName.replace(/[<>&"]/g, (ch) =>
            ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : '&quot;',
          );
          const safeGroup = (student.classroomGroup ?? 'MindSpark PPDK').replace(/[<>&"]/g, (ch) =>
            ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : '&quot;',
          );
          cards.push(`<div class="card">
  <h2>${safeName}</h2>
  <p class="group">${safeGroup}</p>
  <img src="${dataUrl}" alt="QR for ${safeName}" />
  <p class="hint">Scan to open Student Practice</p>
</div>`);
        } catch {
          // Skip individual student if unauthorized or error
        }
      }

      const popup = window.open('', '_blank', 'width=820,height=980');
      if (!popup) return;
      popup.document.write(`<!doctype html>
<html>
  <head>
    <title>MindSpark A4 Batch QR Cards</title>
    <style>
      @page { size: A4; margin: 12mm; }
      body { font-family: system-ui, -apple-system, sans-serif; margin: 0; color: #0f172a; }
      .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12mm; }
      .card { border: 1.5px dashed #64748b; border-radius: 14px; padding: 14px; text-align: center; break-inside: avoid; page-break-inside: avoid; }
      h2 { margin: 0 0 4px; font-size: 1.1rem; }
      .group { margin: 0 0 10px; font-size: 0.8rem; color: #475569; }
      img { width: 140px; height: 140px; display: block; margin: 0 auto 8px; }
      .hint { margin: 0; font-size: 0.78rem; color: #64748b; }
      @media print { .no-print { display: none; } }
    </style>
  </head>
  <body>
    <div class="grid">${cards.join('')}</div>
    <script>window.onload = function() { window.print(); };</script>
  </body>
</html>`);
      popup.document.close();
    } finally {
      setGenerating(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="ms-ws-btn ms-ws-btn--subtle"
        disabled={generating || students.length === 0}
        onClick={openSelection}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        <Printer size={15} aria-hidden="true" />
        {generating ? 'Preparing A4…' : 'Print A4 QR Sheet'}
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select learners for QR printing"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: '#0f172a66',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <section
            style={{
              background: 'white',
              padding: 24,
              borderRadius: 16,
              width: 'min(520px,92vw)',
              maxHeight: '80vh',
              overflow: 'auto',
            }}
          >
            <h2>Select learners</h2>
            {students.some((s) => s.hasActiveQr && selectedIds.includes(s.id)) && (
              <p role="alert" style={{ background: '#fef3c7', padding: 12 }}>
                Re-issuing a QR code will deactivate the previously printed card for the selected
                student(s).
              </p>
            )}
            {students.map((s) => (
              <label key={s.id} style={{ display: 'flex', gap: 10, padding: 8 }}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(s.id)}
                  onChange={(e) =>
                    setSelectedIds((ids) =>
                      e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id),
                    )
                  }
                />
                {s.displayName}
                {s.hasActiveQr && <small> · QR active</small>}
              </label>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedIds.length || generating}
                onClick={() => {
                  setOpen(false);
                  void handlePrintBatch();
                }}
              >
                Confirm &amp; Print Selected
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
