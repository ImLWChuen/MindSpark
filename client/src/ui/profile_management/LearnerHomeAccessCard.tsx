import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, KeyRound, Printer, QrCode, RotateCcw } from 'lucide-react';
import type { DevelopmentalTier } from '@shared/models/index.js';
import { profileService } from '@service/profile_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export interface LearnerHomeAccessCardProps {
  studentId: string;
  studentName: string;
  developmentalTier?: DevelopmentalTier;
  consentVersion?: number;
  onQrIssued?: () => void;
  headerAction?: ReactNode;
}

type PinType = 'NUMERIC_PIN' | 'USERNAME_PIN' | 'EMOJI_PIN';

function defaultPinTypeForTier(tier?: DevelopmentalTier): PinType {
  if (tier === 'KINDERGARTEN') return 'EMOJI_PIN';
  if (tier === 'TEEN') return 'USERNAME_PIN';
  return 'NUMERIC_PIN';
}

export function LearnerHomeAccessCard({
  studentId,
  studentName,
  developmentalTier,
  consentVersion = 0,
  onQrIssued,
  headerAction,
}: LearnerHomeAccessCardProps) {
  const [learnerUsername, setLearnerUsername] = useState('');
  const [quickPinType, setQuickPinType] = useState<PinType>(() =>
    defaultPinTypeForTier(developmentalTier),
  );
  const [quickPin, setQuickPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [issuingQr, setIssuingQr] = useState(false);
  const [generatedQrToken, setGeneratedQrToken] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'link' | 'code' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [homeConsent, setHomeConsent] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void apiFetch<{ consent: { consentHomePractice: boolean } }>(
      `/cbr/students/${encodeURIComponent(studentId)}/consent`,
    )
      .then((r) => {
        if (live) setHomeConsent(r.consent.consentHomePractice);
      })
      .catch(() => {
        if (live) setHomeConsent(false);
      });
    return () => {
      live = false;
    };
  }, [studentId, consentVersion]);

  const loginUrl =
    generatedQrToken && typeof window !== 'undefined'
      ? `${window.location.origin}/#/learner-login?qr=${encodeURIComponent(generatedQrToken)}`
      : null;

  useEffect(() => {
    if (!loginUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(loginUrl, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loginUrl]);

  function handleDownloadQr() {
    if (!qrDataUrl) return;
    const slug =
      studentName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'student';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `mindspark-qr-${slug}.png`;
    link.click();
  }

  function handlePrintQr() {
    if (!qrDataUrl) return;
    const popup = window.open('', '_blank', 'width=480,height=620');
    if (!popup) {
      setErrorMessage('Pop-up blocked. Please allow pop-ups or use Download QR instead.');
      return;
    }
    const safeName = studentName.replace(/[<>&"]/g, (ch) => {
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '&') return '&amp;';
      return '&quot;';
    });
    popup.document.write(`<!doctype html>
<html>
  <head>
    <title>MindSpark Sign-In Card: ${safeName}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; text-align: center; padding: 36px 24px; color: #0f172a; }
      .card { max-width: 340px; margin: 0 auto; border: 2px solid #cbd5e1; border-radius: 20px; padding: 28px 24px; }
      h1 { font-size: 1.4rem; margin: 0 0 6px; }
      p { font-size: 0.95rem; color: #475569; margin: 0 0 18px; }
      img { width: 220px; height: 220px; display: block; margin: 0 auto 16px; }
      .note { font-size: 0.82rem; color: #64748b; margin-top: 12px; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${safeName}</h1>
      <p>Scan with your phone or tablet camera to start MindSpark practice at home.</p>
      <img src="${qrDataUrl}" alt="QR sign-in code for ${safeName}" />
      <p class="note">Keep this card private. Your teacher can reset it anytime.</p>
    </div>
    <script>window.onload = function() { window.print(); };</script>
  </body>
</html>`);
    popup.document.close();
  }

  async function handleSaveCredentials(e: FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    if (homeConsent !== true) {
      setErrorMessage('Home practice requires guardian consent.');
      return;
    }

    const payload: {
      learnerUsername?: string;
      quickPin?: string;
      quickPinType?: PinType;
    } = {};

    if (learnerUsername.trim()) {
      payload.learnerUsername = learnerUsername.trim().toLowerCase();
    }
    if (quickPin.trim()) {
      payload.quickPin = quickPin.trim();
      payload.quickPinType = quickPinType;
    }

    if (!payload.learnerUsername && !payload.quickPin) {
      setErrorMessage('Enter a username, a PIN, or both before saving.');
      return;
    }

    setSaving(true);
    try {
      const result = await profileService.configureQuickAccess(studentId, payload);
      setQuickPin('');
      if (result.learnerUsername) {
        setLearnerUsername(result.learnerUsername);
      }
      setStatusMessage(`Saved at-home sign-in credentials for ${studentName}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save sign-in credentials.');
    } finally {
      setSaving(false);
    }
  }

  async function handleIssueQrToken() {
    if (homeConsent !== true) {
      setErrorMessage('Home practice requires guardian consent.');
      return;
    }
    setStatusMessage(null);
    setErrorMessage(null);
    setIssuingQr(true);
    try {
      const result = await profileService.configureQuickAccess(studentId, {
        issueQrToken: true,
      });
      if (result.qrToken) {
        setGeneratedQrToken(result.qrToken);
        onQrIssued?.();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not generate QR sign-in code.');
    } finally {
      setIssuingQr(false);
    }
  }

  async function copyText(value: string, target: 'link' | 'code') {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      setErrorMessage('Copy failed. Please select and copy the text manually.');
    }
  }

  return (
    <div className="ms-ws-section">
      <div className="ms-ws-section-head">
        <h3 className="ms-ws-section-title">At-Home Student Sign-In</h3>
        {headerAction}
      </div>

      <div className="ms-ws-group-card">
        {homeConsent === false && (
          <div className="ms-ws-panel-row">
            <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--warn">
              <span>
                Home practice requires guardian consent. Enable At-Home Practice Access below to set
                a PIN or generate a QR card.
              </span>
            </div>
          </div>
        )}

        <form onSubmit={handleSaveCredentials} className="ms-ws-panel-row">
          <span className="ms-ws-setting-name">Username &amp; PIN</span>

          <div className="ms-ws-field-grid">
            <label className="ms-ws-field">
              <span className="ms-ws-field-label">Learner Username</span>
              <input
                type="text"
                className="ms-ws-input"
                placeholder="e.g. ahmad.r"
                value={learnerUsername}
                onChange={(e) => setLearnerUsername(e.target.value)}
                disabled={saving}
                autoComplete="off"
              />
            </label>

            <label className="ms-ws-field">
              <span className="ms-ws-field-label">PIN Format</span>
              <select
                className="ms-ws-input"
                value={quickPinType}
                onChange={(e) => setQuickPinType(e.target.value as PinType)}
                disabled={saving}
              >
                <option value="NUMERIC_PIN">4-Digit Numeric PIN</option>
                <option value="USERNAME_PIN">Text / Teen PIN</option>
                <option value="EMOJI_PIN">Kindergarten Picture PIN</option>
              </select>
            </label>

            <label className="ms-ws-field">
              <span className="ms-ws-field-label">New PIN</span>
              <input
                type="text"
                className="ms-ws-input"
                placeholder={
                  quickPinType === 'NUMERIC_PIN'
                    ? 'e.g. 1234'
                    : quickPinType === 'EMOJI_PIN'
                      ? 'e.g. SUN-STAR'
                      : '4 to 32 characters'
                }
                value={quickPin}
                onChange={(e) => setQuickPin(e.target.value)}
                disabled={saving}
                autoComplete="off"
              />
            </label>

            <button
              type="submit"
              className="ms-ws-btn ms-ws-btn--primary ms-ws-btn--compact"
              disabled={saving || homeConsent !== true}
            >
              <KeyRound size={15} aria-hidden="true" />
              <span>{saving ? 'Saving…' : 'Save Access'}</span>
            </button>
          </div>
        </form>

        <div className="ms-ws-panel-row">
          <div className="ms-ws-setting-row" style={{ padding: 0, minHeight: 'auto', border: 0 }}>
            <div className="ms-ws-setting-copy">
              <span className="ms-ws-setting-name">QR Sign-In Card</span>
              <span className="ms-ws-setting-desc">
                {generatedQrToken && loginUrl
                  ? 'Shown once. Share privately with family.'
                  : 'Create a scannable card for quick sign-in on a phone or tablet.'}
              </span>
            </div>

            {generatedQrToken ? (
              <button
                type="button"
                className="ms-ws-qr-ghost-btn"
                disabled={issuingQr || homeConsent !== true}
                onClick={() => void handleIssueQrToken()}
              >
                <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
                <span>{issuingQr ? 'Resetting…' : 'Reset'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                disabled={issuingQr || homeConsent !== true}
                onClick={() => void handleIssueQrToken()}
              >
                <QrCode size={15} aria-hidden="true" />
                <span>{issuingQr ? 'Generating…' : 'Generate QR Code'}</span>
              </button>
            )}
          </div>

          {generatedQrToken && loginUrl && (
            <div className="ms-ws-qr-card">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`Scannable QR sign-in code for ${studentName}`}
                  width={136}
                  height={136}
                  className="ms-ws-qr-img"
                />
              )}

              <div className="ms-ws-qr-meta">
                <div className="ms-ws-qr-meta-head">
                  <span className="ms-ws-qr-title">{studentName}&apos;s Sign-In Card</span>
                  <span role="status" className="ms-ws-qr-live-pill">
                    <span className="ms-ws-qr-live-dot" aria-hidden="true" />
                    <span>Active</span>
                  </span>
                </div>

                <p className="ms-ws-setting-desc" style={{ margin: 0 }}>
                  Scan with a camera or share the link below.
                </p>

                <div className="ms-ws-qr-link-row">
                  <span className="ms-ws-qr-link-text" title={loginUrl}>
                    {loginUrl}
                  </span>
                  <button
                    type="button"
                    className="ms-ws-qr-link-copy"
                    onClick={() => void copyText(loginUrl, 'link')}
                  >
                    {copiedTarget === 'link' ? (
                      <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                    ) : (
                      <Copy size={13} strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>{copiedTarget === 'link' ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>

                <div className="ms-ws-qr-actions">
                  <button
                    type="button"
                    className="ms-ws-btn ms-ws-btn--primary ms-ws-btn--compact"
                    onClick={handleDownloadQr}
                    disabled={!qrDataUrl}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>Save Image</span>
                  </button>
                  <button
                    type="button"
                    className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                    onClick={handlePrintQr}
                    disabled={!qrDataUrl}
                  >
                    <Printer size={14} aria-hidden="true" />
                    <span>Print Card</span>
                  </button>
                  <button
                    type="button"
                    className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                    onClick={() => void copyText(generatedQrToken, 'code')}
                  >
                    {copiedTarget === 'code' ? (
                      <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                    ) : (
                      <Copy size={14} strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>{copiedTarget === 'code' ? 'Code Copied' : 'Copy Code'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {(statusMessage || errorMessage) && (
          <div className="ms-ws-panel-row">
            {statusMessage && (
              <div role="status" className="ms-ws-inline-banner ms-ws-inline-banner--success">
                <span>{statusMessage}</span>
              </div>
            )}
            {errorMessage && (
              <div role="alert" className="ms-ws-inline-banner ms-ws-inline-banner--error">
                <span>{errorMessage}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
