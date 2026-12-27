import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import {
  ASSISTANCE_LEVELS,
  EDUCATOR_NOTE_MAX_LENGTH,
  OBSERVATION_CATEGORIES,
  type AssistanceLevel,
  type EducatorNote,
  type ObservationCategory,
  type SessionComparisonEntry,
} from '@shared/models/index.js';
import { progressService, type AddNoteResult } from '@service/progress_service/index.js';
import { InlineFieldError, MorphButton, useDenialShake } from '@ui/motion/index.js';
import {
  ASSISTANCE_INFO,
  CONTEXT_TAGS,
  DIFFICULTY_LABELS,
  formatDate,
  formatTime,
  scoreLabel,
} from './labels.js';

interface ObservationDialogProps {
  studentId: string;
  studentName: string;
  attempt: SessionComparisonEntry;
  editingNote?: EducatorNote | null;
  onClose: () => void;
  onSaved: (result: AddNoteResult) => void;
}

/** Composes the stored note text from the selected context tags and the free-text note. */
export function composeNoteText(tags: string[], note: string): string {
  const trimmed = note.trim();
  if (tags.length === 0) return trimmed;
  const context = `Context: ${tags.join(', ')}.`;
  return trimmed ? `${context} ${trimmed}` : context;
}

export function ObservationDialog({
  studentId,
  studentName,
  attempt,
  editingNote,
  onClose,
  onSaved,
}: ObservationDialogProps) {
  const [assistance, setAssistance] = useState<AssistanceLevel | null>(
    editingNote?.assistanceLevel ?? null,
  );
  const [category, setCategory] = useState<ObservationCategory>(
    editingNote?.category ?? 'Independent performance',
  );
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState(editingNote?.text ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [assistanceError, setAssistanceError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const { shakeClassName, triggerShake } = useDenialShake();

  const composed = composeNoteText(tags, note);
  const overLimit = composed.length > EDUCATOR_NOTE_MAX_LENGTH;

  useEffect(() => {
    firstFieldRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSaving, onClose]);

  function toggleTag(tag: string) {
    setTags((cur) => (cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag]));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    if (!assistance) {
      setAssistanceError('Choose how much help the learner needed.');
      triggerShake();
      return;
    }
    if (overLimit) {
      triggerShake();
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      if (editingNote) {
        const updated = await progressService.updateNote(editingNote.id, {
          assistanceLevel: assistance,
          category,
          text: composed,
        });
        onSaved({ status: 'synced', note: updated });
      } else {
        const result = await progressService.addNote({
          attemptId: attempt.attemptId,
          studentId,
          assistanceLevel: assistance,
          category,
          text: composed,
        });
        onSaved(result);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save this observation.');
      setIsSaving(false);
    }
  }

  return (
    <div
      className="ms-legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pr-observation-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="ms-legal-modal pr-dialog">
        <div className="pr-dialog-head">
          <div>
            <h2 id="pr-observation-title" className="pr-dialog-title">
              {editingNote ? 'Edit observation' : 'Add observation'}
            </h2>
            <p className="pr-meta">
              {studentName} · {attempt.activityTitle} · {DIFFICULTY_LABELS[attempt.difficulty]}
            </p>
            <p className="pr-meta">
              {formatDate(attempt.completedAt)}, {formatTime(attempt.completedAt)} ·{' '}
              {scoreLabel(attempt.correctCount, attempt.totalQuestions)}
            </p>
          </div>
          <button type="button" className="btn" onClick={onClose} disabled={isSaving}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className={`pr-form ${shakeClassName}`.trim()} noValidate>
          <label className="pr-field">
            <span className="pr-legend">Observation category</span>
            <select
              className="ms-input"
              value={category}
              onChange={(e) => setCategory(e.target.value as ObservationCategory)}
            >
              {OBSERVATION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <fieldset
            className="pr-fieldset"
            aria-describedby={assistanceError ? 'pr-assistance-error' : undefined}
          >
            <legend className="pr-legend">Assistance given</legend>
            <div className="pr-radio-grid">
              {ASSISTANCE_LEVELS.map((level, index) => {
                const info = ASSISTANCE_INFO[level];
                const checked = assistance === level;
                return (
                  <label
                    key={level}
                    className={`pr-radio-card ${checked ? 'pr-radio-card--selected' : ''}`}
                  >
                    <input
                      ref={index === 0 ? firstFieldRef : undefined}
                      type="radio"
                      name="assistance"
                      value={level}
                      checked={checked}
                      onChange={() => {
                        setAssistance(level);
                        setAssistanceError(null);
                      }}
                    />
                    <span className="pr-radio-text">
                      <span className="pr-radio-label ms-icon-inline">
                        {checked && (
                          <Check
                            size={14}
                            strokeWidth={2.5}
                            aria-hidden="true"
                            className="pr-check"
                          />
                        )}
                        <span>{info.label}</span>
                      </span>
                      <span className="pr-radio-desc">{info.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <InlineFieldError id="pr-assistance-error" message={assistanceError} />
          </fieldset>

          <fieldset className="pr-fieldset">
            <legend className="pr-legend">Context tags (optional)</legend>
            <div className="pr-tag-row">
              {CONTEXT_TAGS.map((tag) => {
                const pressed = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`pr-tag ms-icon-inline ${pressed ? 'pr-tag--on' : ''}`}
                    aria-pressed={pressed}
                    onClick={() => toggleTag(tag)}
                  >
                    {pressed && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="pr-field">
            <span className="pr-legend">Observation note</span>
            <textarea
              className="ms-input pr-textarea"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: Identified letters after one verbal prompt."
              aria-describedby="pr-note-count"
              aria-invalid={overLimit}
            />
            <span
              id="pr-note-count"
              className={overLimit ? 'pr-field-error' : 'pr-meta'}
              aria-live="polite"
            >
              {overLimit
                ? `Shorten the note by ${composed.length - EDUCATOR_NOTE_MAX_LENGTH} characters.`
                : `${composed.length} of ${EDUCATOR_NOTE_MAX_LENGTH} characters`}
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
              idleLabel={editingNote ? 'Update observation' : 'Save observation'}
              loadingLabel="Saving..."
              successLabel="Saved"
              className="btn btn-primary pr-save-btn"
              disabled={overLimit}
            />
          </div>
        </form>
      </div>
    </div>
  );
}
