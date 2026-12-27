import { useEffect, useRef, useState, type FormEvent } from 'react';
import { StickyNote, X } from 'lucide-react';
import type { AssistanceLevel, Student } from '@shared/models/index.js';
import type { DashboardRecentActivityItem } from '@shared/types/dashboard.types.js';
import { progressService } from '@service/progress_service/index.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { MorphButton, useToast, type MorphState } from '@ui/motion/index.js';

interface QuickNoteModalProps {
  educatorName: string;
  students: Student[];
  recentActivity: DashboardRecentActivityItem[];
  initialStudentId?: string;
  onClose: () => void;
}

const ASSISTANCE_OPTIONS: Array<{ value: AssistanceLevel; label: string }> = [
  { value: 'INDEPENDENT', label: 'Independent' },
  { value: 'VERBAL_PROMPT', label: 'Verbal prompt' },
  { value: 'PHYSICAL_GUIDANCE', label: 'Gesture / light guidance' },
  { value: 'FULL_ASSISTANCE', label: 'Hand-over-hand support' },
];

export function QuickNoteModal({
  educatorName,
  students,
  recentActivity,
  initialStudentId,
  onClose,
}: QuickNoteModalProps) {
  const [studentId, setStudentId] = useState<string>(initialStudentId || students[0]?.id || '');
  const [assistanceLevel, setAssistanceLevel] = useState<AssistanceLevel>('INDEPENDENT');
  const [noteText, setNoteText] = useState<string>('');
  const [saveState, setSaveState] = useState<MorphState>('idle');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const { pushToast } = useToast();

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    container?.querySelector<HTMLElement>('textarea, select, button')?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  const latestAttemptForStudent = recentActivity.find((item) => item.studentId === studentId);
  const selectedStudent = students.find((s) => s.id === studentId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = noteText.trim();
    if (!studentId) {
      setError('Select a learner before saving an observation note.');
      return;
    }
    if (trimmed.length < 3) {
      setError('Enter a brief observation (at least 3 characters).');
      return;
    }

    setSaveState('loading');
    try {
      if (latestAttemptForStudent) {
        const res = await progressService.addNote({
          attemptId: latestAttemptForStudent.id,
          studentId,
          assistanceLevel,
          text: trimmed,
        });
        feedbackService.saveEducatorPraise(studentId, trimmed, educatorName);
        pushToast({
          title:
            res.status === 'queued'
              ? `Observation queued offline for ${selectedStudent?.displayName ?? 'learner'}`
              : `Observation saved for ${selectedStudent?.displayName ?? 'learner'}`,
          tone: 'success',
        });
      } else {
        feedbackService.saveEducatorPraise(studentId, trimmed, educatorName);
        pushToast({
          title: `Quick note saved for ${selectedStudent?.displayName ?? 'learner'}`,
          tone: 'success',
        });
      }
      setSaveState('success');
      window.setTimeout(() => onClose(), 420);
    } catch (err) {
      setSaveState('error');
      setError(err instanceof Error ? err.message : 'Unable to save observation note.');
      window.setTimeout(() => setSaveState('idle'), 1400);
    }
  }

  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-note-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ms-modal-card ms-quick-note-modal" ref={dialogRef} tabIndex={-1}>
        <div className="ms-modal-header">
          <div className="ms-icon-inline">
            <StickyNote size={20} strokeWidth={2} aria-hidden="true" />
            <h2 id="quick-note-title" className="ms-card-title">
              Quick observation note
            </h2>
          </div>
          <button
            type="button"
            className="ms-icon-btn"
            aria-label="Close quick note dialog"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ms-quick-note-form">
          {error && (
            <div role="alert" className="ms-alert-error">
              {error}
            </div>
          )}

          <label className="ms-quick-note-field">
            <span>Learner</span>
            <select
              className="ms-input"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              disabled={students.length === 0}
            >
              {students.length === 0 ? (
                <option value="">No active learners</option>
              ) : (
                students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="ms-quick-note-field">
            <span>Support level observed</span>
            <select
              className="ms-input"
              value={assistanceLevel}
              onChange={(e) => setAssistanceLevel(e.target.value as AssistanceLevel)}
            >
              {ASSISTANCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="ms-quick-note-field">
            <span>Observation</span>
            <textarea
              className="ms-input"
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="e.g. Focused calmly with visual cues; ready for next numeracy card."
            />
          </label>

          {latestAttemptForStudent && (
            <p className="ms-quick-note-hint">
              Linked to latest session: <strong>{latestAttemptForStudent.activityTitle}</strong>
            </p>
          )}

          <div className="ms-quick-note-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <MorphButton
              type="submit"
              state={saveState}
              idleLabel="Save Note"
              loadingLabel="Saving…"
              successLabel="Saved"
              className="btn btn-primary"
              disabled={students.length === 0}
            />
          </div>
        </form>
      </div>
    </div>
  );
}
