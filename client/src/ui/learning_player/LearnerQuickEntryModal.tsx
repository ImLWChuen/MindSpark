import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import {
  deriveSuggestedTier,
  TIER_EXPERIENCE_CONFIG,
  type DevelopmentalTier,
  type Student,
} from '@shared/models/index.js';
import { profileService } from '@service/profile_service/index.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';

const KINDERGARTEN_EMOJIS = [
  { code: 'SUN', emoji: '☀️', label: 'Sun' },
  { code: 'STAR', emoji: '⭐', label: 'Star' },
  { code: 'APPLE', emoji: '🍎', label: 'Apple' },
  { code: 'CAT', emoji: '🐱', label: 'Cat' },
  { code: 'FLOWER', emoji: '🌸', label: 'Flower' },
  { code: 'CAR', emoji: '🚗', label: 'Car' },
];

export interface LearnerQuickEntryModalProps {
  tier: DevelopmentalTier;
  students: Student[];
  onVerified: (student: Student) => void;
  onClose: () => void;
}

export function LearnerQuickEntryModal({
  tier,
  students,
  onVerified,
  onClose,
}: LearnerQuickEntryModalProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id ?? '');
  const selectedStudent = students.find((s) => s.id === selectedStudentId) ?? null;
  // Derive tier dynamically from the currently selected learner so mixed-tier classes work accurately
  const activeTier: DevelopmentalTier = selectedStudent
    ? (selectedStudent.developmentalTier ?? deriveSuggestedTier(selectedStudent.ageGroup))
    : tier;
  const tierConfig = TIER_EXPERIENCE_CONFIG[activeTier];
  const [emojiSequence, setEmojiSequence] = useState<string[]>([]);
  const [numericPin, setNumericPin] = useState<string>('');
  const [teenUsername, setTeenUsername] = useState<string>('');
  const [qrToken, setQrToken] = useState<string>('');
  const [useQrMode, setUseQrMode] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const getFocusable = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    (getFocusable()[0] ?? container)?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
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
  }, [onClose]);

  function appendEmoji(code: string) {
    if (emojiSequence.length >= 3) return;
    setEmojiSequence((prev) => [...prev, code]);
    setError(null);
  }

  function appendDigit(digit: string) {
    if (numericPin.length >= 4) return;
    setNumericPin((prev) => `${prev}${digit}`);
    setError(null);
  }

  async function handleSubmit() {
    setError(null);
    setIsVerifying(true);
    try {
      if (useQrMode) {
        const stu = await profileService.verifyLearnerQuickEntry({ qrToken: qrToken.trim() });
        onVerified(stu);
        return;
      }
      if (activeTier === 'KINDERGARTEN') {
        if (emojiSequence.length < 2) {
          setError('Tap 2 or 3 picture cards to enter.');
          return;
        }
        const stu = await profileService.verifyLearnerQuickEntry({
          studentId: selectedStudentId,
          quickPin: emojiSequence.join('-'),
        });
        onVerified(stu);
        return;
      }
      if (activeTier === 'PRIMARY') {
        if (numericPin.length !== 4) {
          setError('Enter your 4-digit PIN.');
          return;
        }
        const stu = await profileService.verifyLearnerQuickEntry({
          studentId: selectedStudentId,
          quickPin: numericPin,
        });
        onVerified(stu);
        return;
      }
      const stu = await profileService.verifyLearnerQuickEntry({
        learnerUsername: teenUsername.trim(),
        quickPin: numericPin.trim(),
      });
      onVerified(stu);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in learner.');
    } finally {
      setIsVerifying(false);
    }
  }

  return (
    <div
      className="ms-calm-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="learner-quick-entry-title"
      data-dev-tier={activeTier}
    >
      <div className="ms-calm-dialog" ref={dialogRef} tabIndex={-1}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <div>
            <span className="lp-type-pill">{tierConfig.label}</span>
            <h2 id="learner-quick-entry-title" style={{ margin: '6px 0 4px' }}>
              Learner Quick Sign-In
            </h2>
          </div>
          <button
            type="button"
            className="btn"
            aria-pressed={useQrMode}
            onClick={() => {
              setUseQrMode((prev) => !prev);
              setError(null);
            }}
          >
            <QrCode size={16} aria-hidden="true" />
            <span>{useQrMode ? 'Use PIN' : 'Teacher QR'}</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error" style={{ marginTop: '10px' }}>
            {error}
          </div>
        )}

        {useQrMode ? (
          <div style={{ marginTop: '14px', display: 'grid', gap: '10px' }}>
            <label htmlFor="learner-qr-input" style={{ fontWeight: 600 }}>
              Scan or paste Teacher QR token
            </label>
            <input
              id="learner-qr-input"
              className="ms-input"
              value={qrToken}
              onChange={(e) => setQrToken(e.target.value)}
              placeholder="Paste QR token from educator card"
            />
          </div>
        ) : (
          <div style={{ marginTop: '14px', display: 'grid', gap: '12px' }}>
            {students.length > 0 && (
              <div
                style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
                role="group"
                aria-label="Choose learner"
              >
                {students.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn ${selectedStudentId === s.id ? 'btn-primary' : ''}`}
                    aria-pressed={selectedStudentId === s.id}
                    style={{
                      minHeight: activeTier === 'KINDERGARTEN' ? '64px' : '48px',
                      minWidth: activeTier === 'KINDERGARTEN' ? '64px' : undefined,
                    }}
                    onClick={() => {
                      setSelectedStudentId(s.id);
                      setEmojiSequence([]);
                      setNumericPin('');
                      setTeenUsername('');
                      setError(null);
                    }}
                  >
                    <LearnerAvatar
                      studentId={s.id}
                      displayName={s.displayName}
                      avatarColor={s.avatarColor}
                      avatarPreset={s.avatarEmoji}
                      size={44}
                      shape="circle"
                    />
                    <span>{s.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            {activeTier === 'KINDERGARTEN' ? (
              <>
                <p style={{ margin: 0, fontWeight: 600 }}>
                  Tap 2–3 pictures ({emojiSequence.length}/3):{' '}
                  {emojiSequence
                    .map((c) => KINDERGARTEN_EMOJIS.find((e) => e.code === c)?.emoji ?? c)
                    .join(' ')}
                </p>
                <div
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}
                >
                  {KINDERGARTEN_EMOJIS.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className="btn"
                      style={{ minHeight: '64px', fontSize: '1.5rem' }}
                      aria-label={item.label}
                      onClick={() => appendEmoji(item.code)}
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEmojiSequence([])}
                  style={{ justifySelf: 'start' }}
                >
                  Clear Pictures
                </button>
              </>
            ) : activeTier === 'PRIMARY' ? (
              <>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, letterSpacing: '0.35em' }}>
                  {'●'.repeat(numericPin.length).padEnd(4, '○')}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '8px',
                    maxWidth: '260px',
                  }}
                >
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="btn"
                      style={{ minHeight: '48px', fontSize: '1.1rem' }}
                      onClick={() => appendDigit(d)}
                    >
                      {d}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn"
                    style={{ minHeight: '48px' }}
                    onClick={() => setNumericPin('')}
                  >
                    Clear
                  </button>
                </div>
              </>
            ) : (
              <div style={{ display: 'grid', gap: '10px' }}>
                <label htmlFor="teen-username">Learner Username</label>
                <input
                  id="teen-username"
                  className="ms-input"
                  value={teenUsername}
                  onChange={(e) => setTeenUsername(e.target.value)}
                  placeholder="e.g. aiman.teen"
                />
                <label htmlFor="teen-pin">PIN</label>
                <input
                  id="teen-pin"
                  type="password"
                  inputMode="numeric"
                  className="ms-input"
                  value={numericPin}
                  onChange={(e) => setNumericPin(e.target.value)}
                  placeholder="Enter PIN"
                />
              </div>
            )}
          </div>
        )}

        <div
          style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}
        >
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isVerifying}
            onClick={() => void handleSubmit()}
          >
            {isVerifying ? 'Checking…' : 'Start Learning'}
          </button>
        </div>
      </div>
    </div>
  );
}
