import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  LEARNING_STAGE_CONFIG,
  mapDifficultyToProgression,
  mapProgressionToDifficulty,
  PROGRESSION_LEVELS,
  PROGRESSION_LEVEL_LABELS,
  resolveActivityLearningStage,
  type Activity,
  type DifficultyLevel,
  type ProgressionLevel,
  type Student,
} from '@shared/models/index.js';
import { assignmentService } from '@service/assignment_service/index.js';
import { useDialogFocus } from '@ui/motion/index.js';

interface AssignActivityModalProps {
  students: Student[];
  activities: Activity[];
  initialStudentId?: string;
  initialActivityId?: string;
  onClose: () => void;
  onAssigned: () => Promise<void> | void;
  onGoToLearners: () => void;
}

export function AssignActivityModal({
  students,
  activities,
  initialStudentId,
  initialActivityId,
  onClose,
  onAssigned,
  onGoToLearners,
}: AssignActivityModalProps) {
  const [studentId, setStudentId] = useState<string>(
    initialStudentId && students.some((s) => s.id === initialStudentId)
      ? initialStudentId
      : (students[0]?.id ?? ''),
  );
  const [activityId, setActivityId] = useState<string>(
    initialActivityId && activities.some((a) => a.id === initialActivityId)
      ? initialActivityId
      : (activities[0]?.id ?? ''),
  );

  const selectedStudent = students.find((s) => s.id === studentId);
  const selectedActivity = activities.find((a) => a.id === activityId);
  const supportedDifficulties = selectedActivity?.supportedDifficulties ?? [
    'EASY',
    'MEDIUM',
    'HARD',
  ];

  const [difficulty, setDifficulty] = useState<DifficultyLevel>(() => {
    const preferred = selectedStudent?.preferences?.difficulty;
    if (preferred && supportedDifficulties.includes(preferred)) {
      return preferred;
    }
    return supportedDifficulties[0] ?? 'EASY';
  });
  const [progressionLevel, setProgressionLevel] = useState<ProgressionLevel>(() =>
    mapDifficultyToProgression(
      selectedStudent?.preferences?.difficulty ?? supportedDifficulties[0] ?? 'EASY',
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocus({
    containerRef: dialogRef,
    onClose,
    closeDisabled: isSubmitting,
    initialFocusSelector: 'select, button',
  });

  useEffect(() => {
    const studentPref = students.find((s) => s.id === studentId)?.preferences?.difficulty;
    const act = activities.find((a) => a.id === activityId);
    const supported = act?.supportedDifficulties ?? ['EASY', 'MEDIUM', 'HARD'];
    if (studentPref && supported.includes(studentPref)) {
      setDifficulty(studentPref);
      setProgressionLevel(mapDifficultyToProgression(studentPref));
    } else if (!supported.includes(difficulty)) {
      const nextDiff = supported[0] ?? 'EASY';
      setDifficulty(nextDiff);
      setProgressionLevel(mapDifficultyToProgression(nextDiff));
    }
  }, [studentId, activityId, students, activities]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    if (!studentId) {
      setError('Select a learner to assign this activity.');
      return;
    }
    if (!activityId) {
      setError('Select an activity from the catalog.');
      return;
    }

    setIsSubmitting(true);
    try {
      await assignmentService.assignActivity({
        studentId,
        activityId,
        difficulty,
        progressionLevel,
      });
      await onAssigned();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign activity.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="ms-legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-activity-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="ms-legal-modal" ref={dialogRef} tabIndex={-1} style={{ maxWidth: '480px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <h2 id="assign-activity-title" style={{ margin: 0, fontSize: '1.25rem' }}>
            Assign activity
          </h2>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            aria-label="Close assign activity dialog"
          >
            Close
          </button>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error" style={{ marginBottom: '14px' }}>
            {error}
          </div>
        )}

        {students.length === 0 ? (
          <div style={{ display: 'grid', gap: '12px' }}>
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
              No learners are assigned to your account yet. Add or open a learner profile first
              before assigning an activity.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onGoToLearners();
              }}
            >
              Go to Learners
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
            <label style={{ display: 'grid', gap: '6px', fontWeight: 600 }}>
              <span>Learner</span>
              <select
                className="ms-input"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.displayName}
                    {student.ageGroup ? ` (${student.ageGroup})` : ''}
                    {student.audioCuesRequired ? ' [Audio Required]' : ''}
                  </option>
                ))}
              </select>
            </label>

            {selectedStudent?.audioCuesRequired && (
              <div
                role="note"
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  color: '#1D4ED8',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                Audio Required: Spoken instructions will be checked before starting this
                learner&apos;s session.
              </div>
            )}

            <label style={{ display: 'grid', gap: '6px', fontWeight: 600 }}>
              <span>Activity (all stages available regardless of age)</span>
              <select
                className="ms-input"
                value={activityId}
                onChange={(e) => setActivityId(e.target.value)}
              >
                {activities.map((activity) => {
                  const stageLabel =
                    LEARNING_STAGE_CONFIG[resolveActivityLearningStage(activity)].label;
                  return (
                    <option key={activity.id} value={activity.id}>
                      {activity.code} · {activity.title} ({stageLabel}, {activity.estimatedMinutes}{' '}
                      min)
                    </option>
                  );
                })}
              </select>
            </label>

            <label style={{ display: 'grid', gap: '6px', fontWeight: 600 }}>
              <span>Progression Level</span>
              <select
                className="ms-input"
                value={progressionLevel}
                onChange={(e) => {
                  const nextProg = e.target.value as ProgressionLevel;
                  setProgressionLevel(nextProg);
                  const mappedDiff = mapProgressionToDifficulty(nextProg);
                  if (supportedDifficulties.includes(mappedDiff)) {
                    setDifficulty(mappedDiff);
                  }
                }}
              >
                {PROGRESSION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {PROGRESSION_LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'grid', gap: '6px', fontWeight: 600 }}>
              <span>Difficulty Compatibility Level</span>
              <select
                className="ms-input"
                value={difficulty}
                onChange={(e) => {
                  const nextDiff = e.target.value as DifficultyLevel;
                  setDifficulty(nextDiff);
                  setProgressionLevel(mapDifficultyToProgression(nextDiff));
                }}
              >
                {supportedDifficulties.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <div
              style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}
            >
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                {isSubmitting ? 'Assigning…' : 'Assign activity'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
