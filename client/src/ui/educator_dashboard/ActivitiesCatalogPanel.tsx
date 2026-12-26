import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import type {
  Activity,
  ActivityQuestion,
  ActivityType,
  Assignment,
  DifficultyLevel,
  Student,
} from '@shared/models/index.js';
import type { DashboardAssignmentItem } from '@shared/types/dashboard.types.js';
import { activityCatalogService } from '@service/activity_catalog/index.js';
import { assignmentService } from '@service/assignment_service/index.js';

interface ActivitiesCatalogPanelProps {
  activities: Activity[];
  students?: Student[];
  assignments?: DashboardAssignmentItem[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onRefresh?: () => Promise<void> | void;
  onAssignActivity: (activityId: string, studentId?: string) => void;
}

const ALL_DIFFICULTIES: DifficultyLevel[] = ['EASY', 'MEDIUM', 'HARD'];

function formatTypeLabel(type: ActivityType): string {
  return type.replace('_', ' ');
}

function queueSlotLabel(index: number, status: string): string {
  if (status === 'COMPLETED') return 'Done';
  if (index === 0) return 'Now';
  if (index === 1) return 'Next';
  return `Queue #${index + 1}`;
}

export function ActivitiesCatalogPanel({
  activities,
  students = [],
  assignments = [],
  isLoading,
  error,
  onRetry,
  onRefresh,
  onAssignActivity,
}: ActivitiesCatalogPanelProps) {
  // Catalog filters
  const [typeFilter, setTypeFilter] = useState<'ALL' | ActivityType>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<'ALL' | DifficultyLevel>('ALL');

  // Activity Preview modal state
  const [previewActivity, setPreviewActivity] = useState<Activity | null>(null);
  const [previewDifficulty, setPreviewDifficulty] = useState<DifficultyLevel>('EASY');

  // Add Question Set modal state
  const [addModalOpen, setAddModalOpen] = useState(false);

  useEffect(() => {
    if (!previewActivity && !addModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (previewActivity) setPreviewActivity(null);
        else if (addModalOpen) setAddModalOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewActivity, addModalOpen]);
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newType, setNewType] = useState<ActivityType>('NUMERACY');
  const [newDifficulty, setNewDifficulty] = useState<DifficultyLevel>('EASY');
  const [newMinutes, setNewMinutes] = useState(5);
  const [promptText, setPromptText] = useState('');
  const [promptVisual, setPromptVisual] = useState('');
  const [optionA, setOptionA] = useState('');
  const [optionB, setOptionB] = useState('');
  const [optionC, setOptionC] = useState('');
  const [correctOption, setCorrectOption] = useState<'A' | 'B' | 'C'>('A');
  const [hintText, setHintText] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Learner Queue Manager state
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id ?? '');
  const [studentQueue, setStudentQueue] = useState<Assignment[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);

  const effectiveStudentId = useMemo(() => {
    if (students.length === 0) return '';
    if (selectedStudentId && students.some((s) => s.id === selectedStudentId)) {
      return selectedStudentId;
    }
    return students[0].id;
  }, [students, selectedStudentId]);

  useEffect(() => {
    if (!effectiveStudentId) {
      setStudentQueue([]);
      return;
    }
    let cancelled = false;
    setQueueLoading(true);
    setQueueError(null);
    assignmentService
      .listStudentQueue(effectiveStudentId)
      .then((items) => {
        if (!cancelled) {
          setStudentQueue(items);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQueueError(err instanceof Error ? err.message : 'Unable to load learner queue.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setQueueLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveStudentId, assignments]);

  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      if (typeFilter !== 'ALL' && act.type !== typeFilter) return false;
      if (difficultyFilter !== 'ALL' && !act.supportedDifficulties.includes(difficultyFilter)) {
        return false;
      }
      return true;
    });
  }, [activities, typeFilter, difficultyFilter]);

  const activityById = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const act of activities) {
      map.set(act.id, act);
    }
    return map;
  }, [activities]);

  function openPreview(activity: Activity) {
    const initialDiff =
      difficultyFilter !== 'ALL' && activity.supportedDifficulties.includes(difficultyFilter)
        ? difficultyFilter
        : (activity.supportedDifficulties[0] ?? 'EASY');
    setPreviewDifficulty(initialDiff);
    setPreviewActivity(activity);
  }

  function openAddModal() {
    const nextNumber = String(activities.length + 1).padStart(2, '0');
    setNewCode(`ACT-${nextNumber}`);
    setNewTitle('');
    setNewDescription('');
    setNewType('NUMERACY');
    setNewDifficulty('EASY');
    setNewMinutes(5);
    setPromptText('');
    setPromptVisual('');
    setOptionA('');
    setOptionB('');
    setOptionC('');
    setCorrectOption('A');
    setHintText('');
    setCreateError(null);
    setAddModalOpen(true);
  }

  async function handleCreateQuestionSet(e: FormEvent) {
    e.preventDefault();
    if (isCreating) return;
    setCreateError(null);

    if (!newCode.trim() || !newTitle.trim() || !newDescription.trim()) {
      setCreateError('Code, title, and description are required.');
      return;
    }
    if (!promptText.trim() || !optionA.trim() || !optionB.trim()) {
      setCreateError('Enter a question prompt and at least two answer options.');
      return;
    }

    const options = [
      { id: 'opt-a', label: optionA.trim(), audioText: optionA.trim() },
      { id: 'opt-b', label: optionB.trim(), audioText: optionB.trim() },
      ...(optionC.trim()
        ? [{ id: 'opt-c', label: optionC.trim(), audioText: optionC.trim() }]
        : []),
    ];

    const chosenCorrectId =
      correctOption === 'C' && optionC.trim() ? 'opt-c' : correctOption === 'B' ? 'opt-b' : 'opt-a';

    const question: ActivityQuestion = {
      id: `${newCode.trim().toLowerCase()}-q1`,
      promptText: promptText.trim(),
      promptAudioText: promptText.trim(),
      ...(promptVisual.trim() ? { promptVisual: promptVisual.trim() } : {}),
      options,
      correctOptionId: chosenCorrectId,
      ...(hintText.trim() ? { hintText: hintText.trim() } : {}),
      maxRetries: 2,
    };

    const questionsByDifficulty: Record<DifficultyLevel, ActivityQuestion[]> = {
      EASY: [],
      MEDIUM: [],
      HARD: [],
    };
    questionsByDifficulty[newDifficulty] = [question];

    setIsCreating(true);
    try {
      await activityCatalogService.createActivity({
        code: newCode.trim().toUpperCase(),
        title: newTitle.trim(),
        description: newDescription.trim(),
        type: newType,
        supportedDifficulties: [newDifficulty],
        estimatedMinutes: newMinutes,
        questionsByDifficulty,
      });
      await onRefresh?.();
      setAddModalOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to add question set.');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleMoveQueueItem(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (!effectiveStudentId || targetIndex < 0 || targetIndex >= studentQueue.length) return;

    const reordered = [...studentQueue];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setStudentQueue(reordered);
    setQueueBusyId(moved.id);
    setQueueError(null);
    try {
      const updated = await assignmentService.reorderStudentQueue(
        effectiveStudentId,
        reordered.map((item) => item.id),
      );
      setStudentQueue(updated);
      await onRefresh?.();
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Unable to reorder queue.');
    } finally {
      setQueueBusyId(null);
    }
  }

  async function handleRemoveQueueItem(assignmentId: string) {
    if (!effectiveStudentId) return;
    setQueueBusyId(assignmentId);
    setQueueError(null);
    try {
      await assignmentService.removeAssignment(assignmentId);
      setStudentQueue((prev) => prev.filter((item) => item.id !== assignmentId));
      await onRefresh?.();
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Unable to remove assignment.');
    } finally {
      setQueueBusyId(null);
    }
  }

  if (isLoading && activities.length === 0) {
    return (
      <section className="ms-card" aria-busy="true">
        <p style={{ margin: 0, fontWeight: 600 }}>Loading activity catalog...</p>
      </section>
    );
  }

  if (error && activities.length === 0) {
    return (
      <section className="ms-card" role="alert">
        <p style={{ margin: '0 0 12px', color: 'var(--error-ink)' }}>{error}</p>
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          Retry
        </button>
      </section>
    );
  }

  const previewQuestions = previewActivity
    ? (previewActivity.questionsByDifficulty[previewDifficulty] ?? [])
    : [];

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Activity Catalog Card */}
      <section className="ms-card" aria-label="Activity Catalog">
        <div className="ms-card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 className="ms-card-title">Learning Activity Catalog</h2>
            <span className="ms-card-meta">
              {filteredActivities.length} of {activities.length}{' '}
              {activities.length === 1 ? 'activity' : 'activities'} shown
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <select
              aria-label="Filter by category"
              className="ms-input"
              style={{ minHeight: '38px', width: 'auto', padding: '6px 10px' }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ActivityType)}
            >
              <option value="ALL">All categories</option>
              <option value="LITERACY">Literacy</option>
              <option value="NUMERACY">Numeracy</option>
              <option value="VISUAL_MATCHING">Visual Matching</option>
            </select>

            <select
              aria-label="Filter by difficulty"
              className="ms-input"
              style={{ minHeight: '38px', width: 'auto', padding: '6px 10px' }}
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as 'ALL' | DifficultyLevel)}
            >
              <option value="ALL">All difficulties</option>
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>

            <button type="button" className="btn btn-primary" onClick={openAddModal}>
              + Add question set
            </button>
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            No activities match the selected filter.
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredActivities.map((activity) => (
              <article
                key={activity.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 'var(--radius-control)',
                  padding: '16px',
                  background: 'var(--canvas)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      marginBottom: '6px',
                    }}
                  >
                    <span className="ms-status-badge ms-status-badge--pending">
                      {activity.code}
                    </span>
                    <span style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                      {activity.estimatedMinutes} min · {formatTypeLabel(activity.type)}
                    </span>
                  </div>
                  <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>{activity.title}</h3>
                  <p
                    style={{ margin: '0 0 10px', fontSize: '0.875rem', color: 'var(--ink-muted)' }}
                  >
                    {activity.description}
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {activity.supportedDifficulties.map((level) => (
                      <span
                        key={level}
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: '#e2e8f0',
                          color: '#1e293b',
                        }}
                      >
                        {level} ({activity.questionsByDifficulty[level]?.length ?? 0} Q)
                      </span>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1 }}
                    onClick={() => openPreview(activity)}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => onAssignActivity(activity.id, effectiveStudentId || undefined)}
                  >
                    Assign
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Learner Assignment Queue Manager */}
      <section className="ms-card" aria-label="Learner assignment queue">
        <div className="ms-card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 className="ms-card-title">Learner Assignment Queue</h2>
            <span className="ms-card-meta">
              Inspect, reorder, or remove assigned activities per learner
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <select
              aria-label="Select learner queue"
              className="ms-input"
              style={{ minHeight: '38px', width: 'auto', padding: '6px 12px' }}
              value={effectiveStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              disabled={students.length === 0}
            >
              {students.length === 0 ? (
                <option value="">No learners assigned</option>
              ) : (
                students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.displayName} (Default: {student.preferences.difficulty})
                  </option>
                ))
              )}
            </select>

            {effectiveStudentId && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAssignActivity(activities[0]?.id ?? '', effectiveStudentId)}
                disabled={activities.length === 0}
              >
                + Assign to learner
              </button>
            )}
          </div>
        </div>

        {queueError && (
          <div role="alert" className="ms-alert-error" style={{ marginBottom: '12px' }}>
            {queueError}
          </div>
        )}

        {students.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            No learners are assigned to your account yet.
          </p>
        ) : queueLoading && studentQueue.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Loading learner queue...</p>
        ) : studentQueue.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            This learner has no activities in their queue yet. Click &ldquo;Assign&rdquo; on any
            activity above to add one.
          </p>
        ) : (
          <ul className="ms-next-list">
            {studentQueue.map((item, idx) => {
              const act = activityById.get(item.activityId);
              const isCompleted = item.status === 'COMPLETED';
              const isBusy = queueBusyId === item.id;
              return (
                <li
                  key={item.id}
                  className="ms-next-row"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <span
                      className={`ms-status-badge ${
                        isCompleted ? 'ms-status-badge--completed' : 'ms-status-badge--pending'
                      }`}
                    >
                      {queueSlotLabel(idx, item.status)}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {act ? `${act.code} — ${act.title}` : item.activityId}
                      </div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                        Difficulty: <strong>{item.difficulty}</strong> · Status: {item.status}
                        {act
                          ? ` · ${act.questionsByDifficulty[item.difficulty]?.length ?? 0} questions`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn"
                      aria-label="Move up"
                      disabled={idx === 0 || isBusy}
                      onClick={() => void handleMoveQueueItem(idx, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn"
                      aria-label="Move down"
                      disabled={idx === studentQueue.length - 1 || isBusy}
                      onClick={() => void handleMoveQueueItem(idx, 1)}
                    >
                      ↓
                    </button>
                    {!isCompleted && (
                      <button
                        type="button"
                        className="btn"
                        disabled={isBusy}
                        onClick={() => void handleRemoveQueueItem(item.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Activity Preview Modal */}
      {previewActivity && (
        <div
          className="ms-legal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-activity-title"
        >
          <div className="ms-legal-modal" style={{ maxWidth: '580px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <span className="ms-status-badge ms-status-badge--pending">
                  {previewActivity.code} · {formatTypeLabel(previewActivity.type)}
                </span>
                <h2
                  id="preview-activity-title"
                  style={{ margin: '6px 0 4px', fontSize: '1.25rem' }}
                >
                  {previewActivity.title}
                </h2>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  {previewActivity.description}
                </p>
              </div>
              <button type="button" className="btn" onClick={() => setPreviewActivity(null)}>
                Close
              </button>
            </div>

            {/* Difficulty selector tabs */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
              {ALL_DIFFICULTIES.map((level) => {
                const supported = previewActivity.supportedDifficulties.includes(level);
                const active = previewDifficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    className={active ? 'btn btn-primary' : 'btn'}
                    disabled={!supported}
                    onClick={() => setPreviewDifficulty(level)}
                  >
                    {level} ({previewActivity.questionsByDifficulty[level]?.length ?? 0})
                  </button>
                );
              })}
            </div>

            {/* Questions List */}
            <div
              style={{
                display: 'grid',
                gap: '12px',
                maxHeight: '360px',
                overflowY: 'auto',
                paddingRight: '4px',
              }}
            >
              {previewQuestions.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
                  No questions defined for {previewDifficulty}.
                </p>
              ) : (
                previewQuestions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: 'var(--radius-control)',
                      padding: '12px',
                      background: 'var(--canvas)',
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: '6px' }}>
                      Q{qIdx + 1}. {q.promptText}
                    </div>
                    {q.promptVisual && (
                      <div
                        style={{
                          fontSize: '1.5rem',
                          padding: '8px 12px',
                          background: '#ffffff',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          marginBottom: '8px',
                          textAlign: 'center',
                        }}
                      >
                        {q.promptVisual}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {q.options.map((opt) => {
                        const isCorrect = opt.id === q.correctOptionId;
                        return (
                          <span
                            key={opt.id}
                            className="ms-icon-inline"
                            style={{
                              padding: '4px 10px',
                              borderRadius: '8px',
                              fontSize: '0.875rem',
                              fontWeight: isCorrect ? 700 : 500,
                              border: isCorrect ? '2px solid #16a34a' : '1px solid #cbd5e1',
                              background: isCorrect ? '#dcfce7' : '#ffffff',
                              color: isCorrect ? '#166534' : 'inherit',
                            }}
                          >
                            <span>
                              {opt.visualSymbol ? `${opt.visualSymbol} ` : ''}
                              {opt.label}
                            </span>
                            {isCorrect && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
                          </span>
                        );
                      })}
                    </div>
                    {q.hintText && (
                      <div
                        style={{
                          marginTop: '6px',
                          fontSize: '0.8125rem',
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Hint: {q.hintText} (Max retries: {q.maxRetries})
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                marginTop: '16px',
              }}
            >
              <button type="button" className="btn" onClick={() => setPreviewActivity(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = previewActivity.id;
                  setPreviewActivity(null);
                  onAssignActivity(id, effectiveStudentId || undefined);
                }}
              >
                Assign activity
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Question Set Modal */}
      {addModalOpen && (
        <div
          className="ms-legal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-question-set-title"
        >
          <div className="ms-legal-modal" style={{ maxWidth: '540px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <h2 id="add-question-set-title" style={{ margin: 0, fontSize: '1.25rem' }}>
                Add new question set
              </h2>
              <button type="button" className="btn" onClick={() => setAddModalOpen(false)}>
                Close
              </button>
            </div>

            {createError && (
              <div role="alert" className="ms-alert-error" style={{ marginBottom: '12px' }}>
                {createError}
              </div>
            )}

            <form
              onSubmit={handleCreateQuestionSet}
              style={{ display: 'grid', gap: '12px', maxHeight: '72vh', overflowY: 'auto' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '10px' }}>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Code</span>
                  <input
                    className="ms-input"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="NUM-03"
                    required
                  />
                </label>

                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Title</span>
                  <input
                    className="ms-input"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Counting Fruit Basket"
                    required
                  />
                </label>
              </div>

              <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                <span>Description</span>
                <input
                  className="ms-input"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Count the fruit items and choose the matching number."
                  required
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Category</span>
                  <select
                    className="ms-input"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ActivityType)}
                  >
                    <option value="NUMERACY">Numeracy</option>
                    <option value="LITERACY">Literacy</option>
                    <option value="VISUAL_MATCHING">Visual Matching</option>
                  </select>
                </label>

                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Difficulty</span>
                  <select
                    className="ms-input"
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as DifficultyLevel)}
                  >
                    <option value="EASY">EASY</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                  </select>
                </label>

                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Minutes</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="ms-input"
                    value={newMinutes}
                    onChange={(e) => setNewMinutes(Number(e.target.value) || 5)}
                  />
                </label>
              </div>

              <hr style={{ border: 0, borderTop: '1px solid #e2e8f0', margin: '4px 0' }} />

              <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                <span>Question Prompt</span>
                <input
                  className="ms-input"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="How many bananas do you see?"
                  required
                />
              </label>

              <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                <span>Visual Cue / Emojis (optional)</span>
                <input
                  className="ms-input"
                  value={promptVisual}
                  onChange={(e) => setPromptVisual(e.target.value)}
                  placeholder="🍌 🍌 🍌 🍌"
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Option A</span>
                  <input
                    className="ms-input"
                    value={optionA}
                    onChange={(e) => setOptionA(e.target.value)}
                    placeholder="3"
                    required
                  />
                </label>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Option B</span>
                  <input
                    className="ms-input"
                    value={optionB}
                    onChange={(e) => setOptionB(e.target.value)}
                    placeholder="4"
                    required
                  />
                </label>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Option C (opt.)</span>
                  <input
                    className="ms-input"
                    value={optionC}
                    onChange={(e) => setOptionC(e.target.value)}
                    placeholder="5"
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '10px' }}>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Correct Option</span>
                  <select
                    className="ms-input"
                    value={correctOption}
                    onChange={(e) => setCorrectOption(e.target.value as 'A' | 'B' | 'C')}
                  >
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    {optionC.trim() && <option value="C">Option C</option>}
                  </select>
                </label>

                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Hint Text (optional)</span>
                  <input
                    className="ms-input"
                    value={hintText}
                    onChange={(e) => setHintText(e.target.value)}
                    placeholder="Count each banana carefully."
                  />
                </label>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  marginTop: '6px',
                }}
              >
                <button type="button" className="btn" onClick={() => setAddModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isCreating}>
                  {isCreating ? 'Saving...' : 'Save question set'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
