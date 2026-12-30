import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, KeyRound, Printer, QrCode } from 'lucide-react';
import type { DevelopmentalTier } from '@shared/models/index.js';
import { profileService } from '@service/profile_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export interface LearnerHomeAccessCardProps {
  studentId: string;
  studentName: string;
  developmentalTier?: DevelopmentalTier;
  consentVersion?: number;
  onQrIssued?: () => void;
}

type PinType = 'NUMERIC_PIN' | 'USERNAME_PIN' | 'EMOJI_PIN';

function defaultPinTypeForTier(tier?: DevelopmentalTier): PinType {
  if (tier === 'KINDERGARTEN') return 'EMOJI_PIN';
  if (tier === 'TEEN') return 'USERNAME_PIN';
  return 'NUMERIC_PIN';
}

const PIN_HELP: Record<PinType, string> = {
  NUMERIC_PIN: 'Exactly 4 digits (e.g. 1234).',
  USERNAME_PIN: '4 to 32 characters.',
  EMOJI_PIN: '2 or 3 picture codes joined with "-" (SUN, STAR, APPLE, CAT, FLOWER, CAR).',
};

export function LearnerHomeAccessCard({
  studentId,
  studentName,
  developmentalTier,
  consentVersion = 0,
  onQrIssued,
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
    <title>MindSpark Sign-In Card — ${safeName}</title>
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
        setStatusMessage(
          'New QR sign-in code generated. Any previous QR link for this learner is now revoked.',
        );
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
      <div className="ms-ws-head-copy" style={{ marginBottom: 14 }}>
        {homeConsent === false && (
          <p role="alert">
            Home practice requires guardian consent. PIN and QR generation are disabled.
          </p>
        )}
        <div className="ms-ws-title-row">
          <h3 className="ms-ws-section-title" style={{ margin: 0 }}>
            At-Home Student Sign-In
          </h3>
          <span className="ms-ws-meta-tag">Learner Portal · #/learner-login</span>
        </div>
        <p className="ms-ws-desc" style={{ margin: '4px 0 0' }}>
          Assign a username and PIN, or generate a revocable QR sign-in link so {studentName} can
          practise at home without accessing educator views.
        </p>
      </div>

      <form
        onSubmit={handleSaveCredentials}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          alignItems: 'end',
          marginBottom: 16,
        }}
      >
        <label className="ms-mgmt-field" style={{ margin: 0 }}>
          <span className="ms-mgmt-label">Learner Username</span>
          <input
            type="text"
            className="ms-mgmt-input"
            placeholder="e.g. ahmad.r"
            value={learnerUsername}
            onChange={(e) => setLearnerUsername(e.target.value)}
            disabled={saving}
            autoComplete="off"
          />
        </label>

        <label className="ms-mgmt-field" style={{ margin: 0 }}>
          <span className="ms-mgmt-label">PIN Format</span>
          <select
            className="ms-mgmt-input"
            value={quickPinType}
            onChange={(e) => setQuickPinType(e.target.value as PinType)}
            disabled={saving}
          >
            <option value="NUMERIC_PIN">4-Digit Numeric PIN</option>
            <option value="USERNAME_PIN">Text / Teen PIN</option>
            <option value="EMOJI_PIN">Kindergarten Picture PIN</option>
          </select>
        </label>

        <label className="ms-mgmt-field" style={{ margin: 0 }}>
          <span className="ms-mgmt-label">New PIN</span>
          <input
            type="text"
            className="ms-mgmt-input"
            placeholder={
              quickPinType === 'NUMERIC_PIN'
                ? 'e.g. 1234'
                : quickPinType === 'EMOJI_PIN'
                  ? 'e.g. SUN-STAR'
                  : '4–32 chars'
            }
            value={quickPin}
            onChange={(e) => setQuickPin(e.target.value)}
            disabled={saving}
            autoComplete="off"
          />
        </label>

        <button
          type="submit"
          className="ms-ws-btn ms-ws-btn--primary"
          disabled={saving}
          style={{ minHeight: 40, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <KeyRound size={15} aria-hidden="true" />
          {saving ? 'Saving…' : 'Save Access'}
        </button>
      </form>

      <p className="ms-ws-desc" style={{ margin: '0 0 14px', fontSize: '0.82rem' }}>
        {PIN_HELP[quickPinType]}
      </p>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
          paddingTop: 12,
          borderTop: '1px solid var(--ms-border, #e2e8f0)',
        }}
      >
        <button
          type="button"
          className="ms-ws-btn ms-ws-btn--subtle"
          disabled={issuingQr || homeConsent !== true}
          onClick={() => void handleIssueQrToken()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <QrCode size={15} aria-hidden="true" />
          {issuingQr
            ? 'Generating…'
            : generatedQrToken
              ? 'Reset QR Code'
              : 'Generate QR Sign-In Code'}
        </button>

        {generatedQrToken && loginUrl && (
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted, #475569)' }}>
            Shown once — copy and share securely with family.
          </span>
        )}
      </div>

      {generatedQrToken && loginUrl && (
        <div
          style={{
            marginTop: 12,
            padding: 16,
            borderRadius: 14,
            border: '1px solid var(--ms-border, #cbd5e1)',
            background: 'var(--ms-surface-muted, #f8fafc)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 18,
          }}
        >
          {qrDataUrl && (
            <div
              style={{
                background: '#ffffff',
                padding: 10,
                borderRadius: 14,
                border: '1px solid #e2e8f0',
                flexShrink: 0,
              }}
            >
              <img
                src={qrDataUrl}
                alt={`Scannable QR sign-in code for ${studentName}`}
                width={156}
                height={156}
                style={{ display: 'block', width: 156, height: 156 }}
              />
            </div>
          )}

          <div
            style={{
              flex: '1 1 240px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minWidth: 0,
            }}
          >
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted, #334155)' }}>
              Parents can scan this QR code directly with their phone or tablet camera, or open the
              link below to sign straight in.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="ms-ws-btn ms-ws-btn--primary"
                onClick={handleDownloadQr}
                disabled={!qrDataUrl}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Download size={14} aria-hidden="true" />
                Save QR Image
              </button>
              <button
                type="button"
                className="ms-ws-btn ms-ws-btn--subtle"
                onClick={handlePrintQr}
                disabled={!qrDataUrl}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Printer size={14} aria-hidden="true" />
                Print Card
              </button>
              <button
                type="button"
                className="ms-ws-btn ms-ws-btn--subtle"
                onClick={() => void copyText(loginUrl, 'link')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                {copiedTarget === 'link' ? <Check size={14} /> : <Copy size={14} />}
                {copiedTarget === 'link' ? 'Copied Link' : 'Copy Link'}
              </button>
              <button
                type="button"
                className="ms-ws-btn ms-ws-btn--subtle"
                onClick={() => void copyText(generatedQrToken, 'code')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                {copiedTarget === 'code' ? <Check size={14} /> : <Copy size={14} />}
                {copiedTarget === 'code' ? 'Copied Code' : 'Copy Code'}
              </button>
            </div>
            <code
              style={{
                fontSize: '0.74rem',
                wordBreak: 'break-all',
                background: '#ffffff',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                color: '#475569',
              }}
            >
              {loginUrl}
            </code>
          </div>
        </div>
      )}

      {statusMessage && (
        <p
          role="status"
          style={{ margin: '10px 0 0', fontSize: '0.86rem', color: '#15803d', fontWeight: 600 }}
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          style={{ margin: '10px 0 0', fontSize: '0.86rem', color: '#b91c1c', fontWeight: 600 }}
        >
          {errorMessage}
        </p>
      )}
    </div>
  );
}
