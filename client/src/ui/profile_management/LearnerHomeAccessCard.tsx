import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Eye, KeyRound, Printer, QrCode, RotateCcw } from 'lucide-react';
import { TIER_EXPERIENCE_CONFIG, type DevelopmentalTier } from '@shared/models/index.js';
import { profileService } from '@service/profile_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import { isUploadedAvatarImage } from '@ui/educator_dashboard/LearnerAvatar.js';
import { QRIdentityCardModal, QRIdentityCardPrintPortal } from './QRIdentityCard.js';

export interface LearnerHomeAccessCardProps {
  studentId: string;
  studentName: string;
  developmentalTier?: DevelopmentalTier;
  ageGroup?: string;
  schoolLevel?: string;
  classroomGroup?: string;
  avatarColor?: string;
  avatarEmoji?: string;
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
  ageGroup,
  schoolLevel,
  classroomGroup,
  avatarColor,
  avatarEmoji,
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
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [instantPrintOpen, setInstantPrintOpen] = useState(false);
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
        setQrModalOpen(true);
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
                <span>{issuingQr ? 'Generating…' : 'Generate QR'}</span>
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
                    onClick={() => setQrModalOpen(true)}
                  >
                    <Eye size={14} aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    className="ms-ws-btn ms-ws-btn--subtle ms-ws-btn--compact"
                    onClick={() => setInstantPrintOpen(true)}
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

        {generatedQrToken && loginUrl && (
          <>
            <QRIdentityCardModal
              open={qrModalOpen}
              onClose={() => setQrModalOpen(false)}
              role="student"
              studentId={studentId}
              fullName={studentName}
              primarySubtitle={[
                developmentalTier ? TIER_EXPERIENCE_CONFIG[developmentalTier].label : 'Learner',
                schoolLevel,
              ]
                .filter(Boolean)
                .join(' · ')}
              avatarUrl={isUploadedAvatarImage(avatarEmoji) ? avatarEmoji : null}
              avatarPreset={!isUploadedAvatarImage(avatarEmoji) ? avatarEmoji : null}
              avatarColor={avatarColor || '#2563EB'}
              qrValue={loginUrl}
              qrDataUrl={qrDataUrl}
              qrCaption="Scan to sign in"
              metaLeft={[
                {
                  label: 'Stage',
                  value: developmentalTier
                    ? TIER_EXPERIENCE_CONFIG[developmentalTier].label
                    : 'Primary',
                },
                ...(ageGroup ? [{ label: 'Age', value: ageGroup }] : []),
              ]}
              metaRight={[
                { label: 'Classroom', value: classroomGroup || 'PPDK USM' },
                ...(schoolLevel ? [{ label: 'Level', value: schoolLevel }] : []),
              ]}
              footerLeft="PPDK Universiti Sains Malaysia"
              footerRight="MindSpark Learner"
            />
            <QRIdentityCardPrintPortal
              active={instantPrintOpen}
              onDone={() => setInstantPrintOpen(false)}
              role="student"
              studentId={studentId}
              fullName={studentName}
              primarySubtitle={[
                developmentalTier ? TIER_EXPERIENCE_CONFIG[developmentalTier].label : 'Learner',
                schoolLevel,
              ]
                .filter(Boolean)
                .join(' · ')}
              avatarUrl={isUploadedAvatarImage(avatarEmoji) ? avatarEmoji : null}
              avatarPreset={!isUploadedAvatarImage(avatarEmoji) ? avatarEmoji : null}
              avatarColor={avatarColor || '#2563EB'}
              qrValue={loginUrl}
              qrDataUrl={qrDataUrl}
              qrCaption="Scan to sign in"
              metaLeft={[
                {
                  label: 'Stage',
                  value: developmentalTier
                    ? TIER_EXPERIENCE_CONFIG[developmentalTier].label
                    : 'Primary',
                },
                ...(ageGroup ? [{ label: 'Age', value: ageGroup }] : []),
              ]}
              metaRight={[
                { label: 'Classroom', value: classroomGroup || 'PPDK USM' },
                ...(schoolLevel ? [{ label: 'Level', value: schoolLevel }] : []),
              ]}
              footerLeft="PPDK Universiti Sains Malaysia"
              footerRight="MindSpark Learner"
            />
          </>
        )}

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
