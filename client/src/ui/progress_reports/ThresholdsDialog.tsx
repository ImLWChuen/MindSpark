import { useEffect, useState, type FormEvent } from 'react';
import type { ProgressClassificationThresholds } from '@shared/types/index.js';
import { DEFAULT_CLASSIFICATION_THRESHOLDS } from '@shared/utils/reportingMetrics.js';
import { progressService } from '@service/progress_service/index.js';

interface ThresholdsDialogProps {
  studentId: string;
  studentName: string;
  initialThresholds: ProgressClassificationThresholds;
  onClose: () => void;
  onSaved: (thresholds: ProgressClassificationThresholds) => void;
}

export function ThresholdsDialog({
  studentId,
  studentName,
  initialThresholds,
  onClose,
  onSaved,
}: ThresholdsDialogProps) {
  const [consistentMinPct, setConsistentMinPct] = useState(
    String(initialThresholds.consistentMinPct),
  );
  const [developingMinPct, setDevelopingMinPct] = useState(
    String(initialThresholds.developingMinPct),
  );
  const [minValidResponses, setMinValidResponses] = useState(
    String(initialThresholds.minValidResponses),
  );
  const [minDistinctSessions, setMinDistinctSessions] = useState(
    String(initialThresholds.minDistinctSessions),
  );
  const [applyToAll, setApplyToAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  function handleResetDefaults() {
    setConsistentMinPct(String(DEFAULT_CLASSIFICATION_THRESHOLDS.consistentMinPct));
    setDevelopingMinPct(String(DEFAULT_CLASSIFICATION_THRESHOLDS.developingMinPct));
    setMinValidResponses(String(DEFAULT_CLASSIFICATION_THRESHOLDS.minValidResponses));
    setMinDistinctSessions(String(DEFAULT_CLASSIFICATION_THRESHOLDS.minDistinctSessions));
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const consistent = Number(consistentMinPct);
    const developing = Number(developingMinPct);
    const responses = Number(minValidResponses);
    const sessions = Number(minDistinctSessions);

    if (
      !Number.isFinite(consistent) ||
      consistent < 1 ||
      consistent > 100 ||
      !Number.isFinite(developing) ||
      developing < 0 ||
      developing > 99
    ) {
      setError('Enter valid percentages between 0 and 100.');
      return;
    }
    if (developing > consistent) {
      setError('Developing threshold cannot be higher than Consistent threshold.');
      return;
    }
    if (!Number.isFinite(responses) || responses < 1 || responses > 50) {
      setError('Minimum valid responses must be between 1 and 50.');
      return;
    }
    if (!Number.isFinite(sessions) || sessions < 1 || sessions > 20) {
      setError('Minimum distinct sessions must be between 1 and 20.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await progressService.updateThresholds(studentId, {
        consistentMinPct: Math.round(consistent),
        developingMinPct: Math.round(developing),
        minValidResponses: Math.round(responses),
        minDistinctSessions: Math.round(sessions),
        applyToAll,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save threshold settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="ms-legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pr-thresholds-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="ms-legal-modal pr-dialog">
        <div className="pr-dialog-head">
          <div>
            <h2 id="pr-thresholds-title" className="pr-dialog-title">
              Progress classification rules
            </h2>
            <p className="pr-meta">
              Configure evidence minimums and accuracy rules for {studentName}.
            </p>
          </div>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="pr-form" noValidate>
          <div className="pr-threshold-grid">
            <label className="pr-field">
              <span className="pr-legend">Consistent minimum (%)</span>
              <input
                type="number"
                className="ms-input"
                min={1}
                max={100}
                value={consistentMinPct}
                onChange={(e) => setConsistentMinPct(e.target.value)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Developing minimum (%)</span>
              <input
                type="number"
                className="ms-input"
                min={0}
                max={99}
                value={developingMinPct}
                onChange={(e) => setDevelopingMinPct(e.target.value)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Minimum scored responses</span>
              <input
                type="number"
                className="ms-input"
                min={1}
                max={50}
                value={minValidResponses}
                onChange={(e) => setMinValidResponses(e.target.value)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Minimum distinct sessions</span>
              <input
                type="number"
                className="ms-input"
                min={1}
                max={20}
                value={minDistinctSessions}
                onChange={(e) => setMinDistinctSessions(e.target.value)}
              />
            </label>
          </div>

          <p className="pr-meta">
            Skills below the minimum scored responses or sessions are shown as Insufficient
            observations instead of Consistent or Developing.
          </p>

          <label className="pr-checkbox-row">
            <input
              type="checkbox"
              checked={applyToAll}
              onChange={(e) => setApplyToAll(e.target.checked)}
            />
            <span>Apply these classification rules to all learners I manage</span>
          </label>

          {error && (
            <div role="alert" className="ms-alert-error">
              {error}
            </div>
          )}

          <div className="pr-dialog-actions">
            <button type="button" className="btn" onClick={handleResetDefaults} disabled={saving}>
              Reset defaults
            </button>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save rules'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
