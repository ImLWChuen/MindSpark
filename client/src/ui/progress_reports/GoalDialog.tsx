import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import type { AssistanceLevel } from '@shared/models/index.js';
import { ASSISTANCE_LEVELS } from '@shared/models/index.js';
import type { LearningGoalProgressSummary, LearningGoalStatus } from '@shared/types/index.js';
import { classroomService } from '@service/classroom_service/index.js';
import { InlineFieldError, MorphButton } from '@ui/motion/index.js';
import { ASSISTANCE_INFO, GOAL_DOMAINS, GOAL_STATUS_INFO } from './labels.js';

interface GoalDialogProps {
  studentId: string;
  studentName: string;
  editingGoal?: LearningGoalProgressSummary | null;
  onClose: () => void;
  onSaved: () => void;
}

const GOAL_STATUSES: readonly LearningGoalStatus[] = [
  'NOT_STARTED',
  'INSUFFICIENT_DATA',
  'DEVELOPING',
  'MAKING_PROGRESS',
  'GOAL_ACHIEVED',
  'NEEDS_REVIEW',
] as const;

export function GoalDialog({
  studentId,
  studentName,
  editingGoal,
  onClose,
  onSaved,
}: GoalDialogProps) {
  const [title, setTitle] = useState(editingGoal?.title ?? '');
  const [domain, setDomain] = useState(editingGoal?.domain ?? GOAL_DOMAINS[0]);
  const [objective, setObjective] = useState(editingGoal?.learningObjective ?? '');
  const [baselineInput, setBaselineInput] = useState(
    editingGoal?.baselinePct !== null && editingGoal?.baselinePct !== undefined
      ? String(Math.round(editingGoal.baselinePct))
      : '',
  );
  const [targetMasteryPct, setTargetMasteryPct] = useState(editingGoal?.targetMasteryPct ?? 80);
  const [requiredIndependenceLevel, setRequiredIndependenceLevel] = useState<AssistanceLevel>(
    editingGoal?.requiredIndependenceLevel ?? 'INDEPENDENT',
  );
  const [requiredIndependencePct, setRequiredIndependencePct] = useState(
    editingGoal?.requiredIndependencePct ?? 80,
  );
  const [measurementMethod, setMeasurementMethod] = useState(
    editingGoal?.measurementMethod ?? 'Scored activity responses across comparable sessions',
  );
  const [observationFrequency, setObservationFrequency] = useState(
    editingGoal?.observationFrequency ?? 'Weekly review across 3+ sessions',
  );
  const [masteryCriterion, setMasteryCriterion] = useState(
    editingGoal?.masteryCriterion ?? 'Meets target accuracy and independence across 3 sessions',
  );
  const [minSessionsRequired, setMinSessionsRequired] = useState(
    editingGoal?.minSessionsRequired ?? 3,
  );
  const [minObservationsRequired, setMinObservationsRequired] = useState(
    editingGoal?.minObservationsRequired ?? 1,
  );
  const [targetDate, setTargetDate] = useState(
    editingGoal?.targetDate ? editingGoal.targetDate.slice(0, 10) : '',
  );
  const [manualStatus, setManualStatus] = useState<string>('');
  const [parentSharingApproved, setParentSharingApproved] = useState(
    editingGoal ? editingGoal.parentSharingApproved : true,
  );
  const [instructionalChangeNote, setInstructionalChangeNote] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSaving, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    if (!title.trim()) {
      setTitleError('Enter a concise learning goal title.');
      return;
    }
    setIsSaving(true);
    setFormError(null);

    const parsedBaseline =
      baselineInput.trim() === ''
        ? null
        : Math.max(0, Math.min(100, Math.round(Number(baselineInput))));
    const isoTargetDate = targetDate ? `${targetDate}T16:00:00.000Z` : undefined;

    try {
      if (editingGoal) {
        await classroomService.updateIepGoal(studentId, editingGoal.id, {
          title: title.trim(),
          description: objective.trim() || title.trim(),
          domain,
          baselinePct: parsedBaseline,
          targetMasteryPct,
          requiredIndependenceLevel,
          requiredIndependencePct,
          measurementMethod: measurementMethod.trim(),
          observationFrequency: observationFrequency.trim(),
          masteryCriterion: masteryCriterion.trim(),
          minSessionsRequired,
          minObservationsRequired,
          targetDate: isoTargetDate ?? null,
          manualStatus: manualStatus ? (manualStatus as LearningGoalStatus) : null,
          parentSharingApproved,
          instructionalChangeNote: instructionalChangeNote.trim() || undefined,
        });
      } else {
        await classroomService.createIepGoal(studentId, {
          title: title.trim(),
          description: objective.trim() || title.trim(),
          domain,
          baselinePct: parsedBaseline,
          targetMasteryPct,
          requiredIndependenceLevel,
          requiredIndependencePct,
          measurementMethod: measurementMethod.trim(),
          observationFrequency: observationFrequency.trim(),
          masteryCriterion: masteryCriterion.trim(),
          minSessionsRequired,
          minObservationsRequired,
          targetDate: isoTargetDate,
          parentSharingApproved,
          instructionalChangeNote: instructionalChangeNote.trim() || undefined,
        });
      }
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save learning goal.');
      setIsSaving(false);
    }
  }

  return (
    <div
      className="ms-legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pr-goal-dialog-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="ms-legal-modal pr-dialog pr-dialog--wide">
        <div className="pr-dialog-head">
          <div>
            <h2 id="pr-goal-dialog-title" className="pr-dialog-title">
              {editingGoal ? 'Edit learning goal' : 'Add individualised learning goal'}
            </h2>
            <p className="pr-meta">
              {studentName} · Replace fixed mastery cutoffs with individual goals and repeated
              session criteria
            </p>
          </div>
          <button type="button" className="btn" onClick={onClose} disabled={isSaving}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="pr-form" noValidate>
          <div className="pr-goal-form-grid">
            <label className="pr-field">
              <span className="pr-legend">Target skill goal</span>
              <input
                ref={firstRef}
                className="ms-input"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleError(null);
                }}
                placeholder="Example: Identify initial consonant letters across familiar objects"
                aria-invalid={Boolean(titleError)}
              />
              <InlineFieldError id="pr-goal-title-error" message={titleError} />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Skill domain</span>
              <select
                className="ms-input"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              >
                {GOAL_DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="pr-field">
            <span className="pr-legend">Learning objective</span>
            <textarea
              className="ms-input pr-textarea"
              rows={2}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Describe the observable skill and context for instruction."
            />
          </label>

          <div className="pr-goal-form-grid pr-goal-form-grid--3">
            <label className="pr-field">
              <span className="pr-legend">Baseline (%) optional</span>
              <input
                type="number"
                min={0}
                max={100}
                className="ms-input"
                value={baselineInput}
                onChange={(e) => setBaselineInput(e.target.value)}
                placeholder="Auto from initial sessions"
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Expected performance (%)</span>
              <input
                type="number"
                min={40}
                max={100}
                className="ms-input"
                value={targetMasteryPct}
                onChange={(e) => setTargetMasteryPct(Number(e.target.value) || 80)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Target date</span>
              <input
                type="date"
                className="ms-input"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </label>
          </div>

          <div className="pr-goal-form-grid pr-goal-form-grid--3">
            <label className="pr-field">
              <span className="pr-legend">Required independence</span>
              <select
                className="ms-input"
                value={requiredIndependenceLevel}
                onChange={(e) => setRequiredIndependenceLevel(e.target.value as AssistanceLevel)}
              >
                {ASSISTANCE_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {ASSISTANCE_INFO[lvl].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="pr-field">
              <span className="pr-legend">Min independence (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                className="ms-input"
                value={requiredIndependencePct}
                onChange={(e) => setRequiredIndependencePct(Number(e.target.value) || 0)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Min sessions to achieve</span>
              <input
                type="number"
                min={2}
                max={10}
                className="ms-input"
                value={minSessionsRequired}
                onChange={(e) =>
                  setMinSessionsRequired(Math.max(2, Math.min(10, Number(e.target.value) || 3)))
                }
              />
            </label>
          </div>

          <div className="pr-goal-form-grid">
            <label className="pr-field">
              <span className="pr-legend">Measurement method</span>
              <input
                className="ms-input"
                value={measurementMethod}
                onChange={(e) => setMeasurementMethod(e.target.value)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Observation frequency</span>
              <input
                className="ms-input"
                value={observationFrequency}
                onChange={(e) => setObservationFrequency(e.target.value)}
              />
            </label>
          </div>

          <div className="pr-goal-form-grid">
            <label className="pr-field">
              <span className="pr-legend">Mastery criterion</span>
              <input
                className="ms-input"
                value={masteryCriterion}
                onChange={(e) => setMasteryCriterion(e.target.value)}
              />
            </label>

            <label className="pr-field">
              <span className="pr-legend">Min observations</span>
              <input
                type="number"
                min={0}
                max={10}
                className="ms-input"
                value={minObservationsRequired}
                onChange={(e) =>
                  setMinObservationsRequired(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </label>
          </div>

          {editingGoal && (
            <div className="pr-goal-form-grid">
              <label className="pr-field">
                <span className="pr-legend">Status override (optional)</span>
                <select
                  className="ms-input"
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value)}
                >
                  <option value="">Automatic from session evidence</option>
                  {GOAL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {GOAL_STATUS_INFO[st].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pr-field">
                <span className="pr-legend">Log instructional change</span>
                <input
                  className="ms-input"
                  value={instructionalChangeNote}
                  onChange={(e) => setInstructionalChangeNote(e.target.value)}
                  placeholder="Example: Added picture prompt cue before card 3"
                />
              </label>
            </div>
          )}

          <label className="pr-checkbox-row">
            <input
              type="checkbox"
              checked={parentSharingApproved}
              onChange={(e) => setParentSharingApproved(e.target.checked)}
            />
            <span>
              <Check size={14} strokeWidth={2.3} aria-hidden="true" /> Include this learning goal in
              the Parent &amp; Guardian Summary
            </span>
          </label>

          {formError && (
            <div role="alert" className="ms-alert-error">
              {formError}
            </div>
          )}

          <div className="pr-dialog-actions">
            <button type="button" className="btn" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>
            <MorphButton
              type="submit"
              state={isSaving ? 'loading' : 'idle'}
              idleLabel={editingGoal ? 'Save goal changes' : 'Create learning goal'}
              loadingLabel="Saving…"
              successLabel="Saved"
              className="btn btn-primary pr-save-btn"
            />
          </div>
        </form>
      </div>
    </div>
  );
}
