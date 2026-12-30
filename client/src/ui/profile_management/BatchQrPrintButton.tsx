import { useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { profileService } from '@service/profile_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export interface BatchQrStudent {
  id: string;
  displayName: string;
  classroomGroup?: string | null;
  hasActiveQr?: boolean;
}

export interface BatchQrPrintButtonProps {
  students: BatchQrStudent[];
  onIssued?: () => void;
}

function escapeHtml(raw: string): string {
  return raw.replace(/[<>&"]/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : '&quot;',
  );
}

/**
 * Generates an A4 2-column printable sheet of student QR sign-in cards
 * with `break-inside: avoid` so teachers can print & cut cards in one click.
 */
export function BatchQrPrintButton({ students, onIssued }: BatchQrPrintButtonProps) {
  const [generating, setGenerating] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loadingConsent, setLoadingConsent] = useState(false);
  const [consentByStudentId, setConsentByStudentId] = useState<Record<string, boolean>>({});
  const [issuedCardsByStudentId, setIssuedCardsByStudentId] = useState<Record<string, string>>({});
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  async function openSelection() {
    setFeedbackError(null);
    setOpen(true);
    setLoadingConsent(true);
    const consentEntries = await Promise.all(
      students.map(async (student) => {
        try {
          const res = await apiFetch<{ consent: { consentHomePractice: boolean } }>(
            `/cbr/students/${encodeURIComponent(student.id)}/consent`,
          );
          return [student.id, Boolean(res.consent?.consentHomePractice)] as const;
        } catch {
          return [student.id, false] as const;
        }
      }),
    );
    const consentMap: Record<string, boolean> = Object.fromEntries(consentEntries);
    setConsentByStudentId(consentMap);
    setSelectedIds(
      students.filter((s) => consentMap[s.id] === true && !s.hasActiveQr).map((s) => s.id),
    );
    setLoadingConsent(false);
  }

  async function handlePrintBatch() {
    const selectedStudents = students.filter(
      (s) => selectedIds.includes(s.id) && consentByStudentId[s.id] === true,
    );
    if (selectedStudents.length === 0 || generating) return;
    setFeedbackError(null);

    // Open the print window synchronously during the click handler BEFORE issuing tokens
    // so pop-up blockers never invalidate freshly rotated QR tokens.
    const popup = window.open('', '_blank', 'width=820,height=980');
    if (!popup) {
      setFeedbackError('Pop-up blocked. Please allow pop-ups in your browser and try again.');
      return;
    }

    setGenerating(true);
    try {
      const cards: string[] = [];
      const failedNames: string[] = [];
      const nextIssuedCards: Record<string, string> = { ...issuedCardsByStudentId };
      let newlyIssuedCount = 0;

      for (const student of selectedStudents) {
        if (nextIssuedCards[student.id]) {
          cards.push(nextIssuedCards[student.id]);
          continue;
        }
        try {
          const res = await profileService.configureQuickAccess(student.id, {
            issueQrToken: true,
          });
          if (!res.qrToken) {
            failedNames.push(student.displayName);
            continue;
          }
          const url = `${window.location.origin}/#/learner-login?qr=${encodeURIComponent(res.qrToken)}`;
          const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
          const safeName = escapeHtml(student.displayName);
          const safeGroup = escapeHtml(student.classroomGroup ?? 'MindSpark PPDK');
          const cardHtml = `<div class="card">
  <h2>${safeName}</h2>
  <p class="group">${safeGroup}</p>
  <img src="${dataUrl}" alt="QR for ${safeName}" />
  <p class="hint">Scan to open Student Practice</p>
</div>`;
          nextIssuedCards[student.id] = cardHtml;
          cards.push(cardHtml);
          newlyIssuedCount += 1;
        } catch {
          failedNames.push(student.displayName);
        }
      }

      setIssuedCardsByStudentId(nextIssuedCards);
      if (newlyIssuedCount > 0) {
        onIssued?.();
      }

      if (cards.length === 0) {
        popup.close();
        setFeedbackError(
          failedNames.length > 0
            ? `Could not generate QR cards for: ${failedNames.join(', ')}.`
            : 'No QR cards could be generated for the selected learners.',
        );
        return;
      }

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

      if (failedNames.length > 0) {
        setFeedbackError(
          `Printed ${cards.length} card(s). Could not generate QR codes for: ${failedNames.join(', ')}. You can retry without rotating already printed cards.`,
        );
      } else {
        setOpen(false);
        setIssuedCardsByStudentId({});
      }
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
        onClick={() => void openSelection()}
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
            {loadingConsent && (
              <p role="status" style={{ fontSize: '0.88rem', color: '#475569' }}>
                Checking guardian home-practice consent...
              </p>
            )}
            {feedbackError && (
              <p
                role="alert"
                style={{
                  background: '#fef2f2',
                  color: '#b91c1c',
                  padding: 12,
                  borderRadius: 10,
                  fontSize: '0.88rem',
                }}
              >
                {feedbackError}
              </p>
            )}
            {students.some(
              (s) => s.hasActiveQr && selectedIds.includes(s.id) && !issuedCardsByStudentId[s.id],
            ) && (
              <p role="alert" style={{ background: '#fef3c7', padding: 12, borderRadius: 10 }}>
                Re-issuing a QR code will deactivate the previously printed card for the selected
                student(s).
              </p>
            )}
            {students.map((s) => {
              const hasConsent = consentByStudentId[s.id] === true;
              const disabled = loadingConsent || !hasConsent;
              return (
                <label
                  key={s.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 8,
                    opacity: disabled ? 0.6 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={selectedIds.includes(s.id)}
                    onChange={(e) =>
                      setSelectedIds((ids) =>
                        e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id),
                      )
                    }
                  />
                  <span>
                    {s.displayName}
                    {s.hasActiveQr && <small> · QR active</small>}
                    {!loadingConsent && !hasConsent && (
                      <small style={{ color: '#b91c1c' }}>
                        {' '}
                        · Guardian home-practice consent required
                      </small>
                    )}
                    {issuedCardsByStudentId[s.id] && (
                      <small style={{ color: '#15803d' }}> · Ready (already generated)</small>
                    )}
                  </span>
                </label>
              );
            })}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setIssuedCardsByStudentId({});
                  setFeedbackError(null);
                }}
              >
                Close
              </button>
              <button
                type="button"
                disabled={loadingConsent || !selectedIds.length || generating}
                onClick={() => void handlePrintBatch()}
              >
                {generating ? 'Preparing…' : 'Confirm & Print Selected'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
