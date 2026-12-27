import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  Clock,
  Eye,
  GraduationCap,
  Layers,
  Plus,
  Shapes,
  SlidersHorizontal,
  Tag,
  Trash2,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import {
  LEARNING_STAGES,
  LEARNING_STAGE_CONFIG,
  resolveActivityLearningStage,
  type Activity,
  type ActivityQuestion,
  type ActivityType,
  type Assignment,
  type DifficultyLevel,
  type LearningStage,
  type Student,
} from '@shared/models/index.js';
import type { DashboardAssignmentItem } from '@shared/types/dashboard.types.js';
import { activityCatalogService } from '@service/activity_catalog/index.js';
import { assignmentService } from '@service/assignment_service/index.js';
import { resolveActivityCover } from './activityCovers.js';
import './ActivitiesCatalogPanel.css';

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
const EMPTY_STUDENTS: Student[] = [];
const EMPTY_ASSIGNMENTS: DashboardAssignmentItem[] = [];

function formatTypeLabel(type: ActivityType): string {
  if (type === 'LITERACY') return 'Literacy';
  if (type === 'NUMERACY') return 'Numeracy';
  return 'Visual Matching';
}

function formatDifficultyLabel(level: DifficultyLevel): string {
  if (level === 'EASY') return 'Easy';
  if (level === 'MEDIUM') return 'Medium';
  return 'Hard';
}

function formatStatusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'IN_PROGRESS') return 'In Progress';
  if (status === 'INCOMPLETE') return 'Incomplete';
  return 'Pending';
}

function queueSlotLabel(index: number, status: string): string {
  if (status === 'COMPLETED') return 'Done';
  if (index === 0) return 'Now';
  if (index === 1) return 'Next';
  return `Queue ${index + 1}`;
}

function CategoryFallbackIcon({ type }: { type: ActivityType }) {
  if (type === 'LITERACY') return <BookOpen size={28} strokeWidth={1.8} aria-hidden="true" />;
  if (type === 'NUMERACY') return <Calculator size={28} strokeWidth={1.8} aria-hidden="true" />;
  return <Shapes size={28} strokeWidth={1.8} aria-hidden="true" />;
}

interface FilterOption<T extends string> {
  value: T;
  label: string;
}

function FilterDropdown<T extends string>({
  ariaLabel,
  icon,
  value,
  options,
  disabled = false,
  onChange,
}: {
  ariaLabel: string;
  icon: ReactNode;
  value: T;
  options: FilterOption<T>[];
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const currentLabel = options.find((opt) => opt.value === value)?.label ?? options[0]?.label ?? '';

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      if (!open) {
        e.preventDefault();
        setOpen(true);
      }
    }
  }

  return (
    <div className="ms-cat-dropdown" ref={rootRef}>
      <button
        type="button"
        className="ms-cat-dropdown-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="ms-cat-dropdown-left">
          <span className="ms-cat-dropdown-icon" aria-hidden="true">
            {icon}
          </span>
          <span className="ms-cat-dropdown-label">{currentLabel}</span>
        </span>
        <ChevronDown
          size={16}
          strokeWidth={2}
          aria-hidden="true"
          className={`ms-cat-dropdown-chevron ${open ? 'ms-cat-dropdown-chevron--open' : ''}`}
        />
      </button>

      {open && (
        <div className="ms-cat-dropdown-menu" role="listbox" aria-label={ariaLabel}>
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`ms-cat-dropdown-option ${
                  selected ? 'ms-cat-dropdown-option--selected' : ''
                }`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {selected && <Check size={15} strokeWidth={2.4} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const STAGE_OPTIONS: FilterOption<'ALL' | LearningStage>[] = [
  { value: 'ALL', label: 'All Stages' },
  ...LEARNING_STAGES.map((stage) => ({
    value: stage,
    label: `${LEARNING_STAGE_CONFIG[stage].label} (${LEARNING_STAGE_CONFIG[stage].defaultAgeRange})`,
  })),
];

const CATEGORY_OPTIONS: FilterOption<'ALL' | ActivityType>[] = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'LITERACY', label: 'Literacy' },
  { value: 'NUMERACY', label: 'Numeracy' },
  { value: 'VISUAL_MATCHING', label: 'Visual Matching' },
];

const DIFFICULTY_OPTIONS: FilterOption<'ALL' | DifficultyLevel>[] = [
  { value: 'ALL', label: 'All Difficulties' },
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

export function ActivitiesCatalogPanel({
  activities,
  students = EMPTY_STUDENTS,
  assignments = EMPTY_ASSIGNMENTS,
  isLoading,
  error,
  onRetry,
  onRefresh,
  onAssignActivity,
}: ActivitiesCatalogPanelProps) {
  // Catalogue filters (unified into 1 filter menu)
  const [stageFilter, setStageFilter] = useState<'ALL' | LearningStage>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ActivityType>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [skillFilter, setSkillFilter] = useState<string>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<'ALL' | DifficultyLevel>('ALL');
  const [filterMenuOpen, setFilterMenuOpen] = useState<boolean>(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const [failedCoverIds, setFailedCoverIds] = useState<Set<string>>(() => new Set());

  // Activity Preview modal state
  const [previewActivity, setPreviewActivity] = useState<Activity | null>(null);
  const [previewDifficulty, setPreviewDifficulty] = useState<DifficultyLevel>('EASY');

  // Add Question Set modal state
  const [addModalOpen, setAddModalOpen] = useState(false);

  useEffect(() => {
    if (!filterMenuOpen) return;
    function onOutside(e: MouseEvent) {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setFilterMenuOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [filterMenuOpen]);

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
  const [newStage, setNewStage] = useState<LearningStage>('PRIMARY');
  const [newSubject, setNewSubject] = useState('Numeracy');
  const [newSkillCategory, setNewSkillCategory] = useState('');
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

  const assignmentsKey = useMemo(
    () => assignments.map((a) => `${a.id}:${a.queueOrder}:${a.status}`).join('|'),
    [assignments],
  );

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
          setStudentQueue(Array.isArray(items) ? items : []);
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
  }, [effectiveStudentId, assignmentsKey]);

  const subjectOptions = useMemo<FilterOption<string>[]>(() => {
    const unique = Array.from(
      new Set(activities.map((a) => a.subject).filter((x): x is string => Boolean(x))),
    ).sort();
    return [
      { value: 'ALL', label: 'All Subjects' },
      ...unique.map((s) => ({ value: s, label: s })),
    ];
  }, [activities]);

  const skillOptions = useMemo<FilterOption<string>[]>(() => {
    const unique = Array.from(
      new Set(activities.map((a) => a.skillCategory).filter((x): x is string => Boolean(x))),
    ).sort();
    return [{ value: 'ALL', label: 'All Skills' }, ...unique.map((s) => ({ value: s, label: s }))];
  }, [activities]);

  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      if (typeFilter !== 'ALL' && act.type !== typeFilter) return false;
      if (stageFilter !== 'ALL' && resolveActivityLearningStage(act) !== stageFilter) {
        return false;
      }
      if (
        subjectFilter !== 'ALL' &&
        act.subject?.trim().toLowerCase() !== subjectFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        skillFilter !== 'ALL' &&
        act.skillCategory?.trim().toLowerCase() !== skillFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (difficultyFilter !== 'ALL' && !act.supportedDifficulties.includes(difficultyFilter)) {
        return false;
      }
      return true;
    });
  }, [activities, typeFilter, stageFilter, subjectFilter, skillFilter, difficultyFilter]);

  const activeFilterCount =
    (stageFilter !== 'ALL' ? 1 : 0) +
    (typeFilter !== 'ALL' ? 1 : 0) +
    (subjectFilter !== 'ALL' ? 1 : 0) +
    (skillFilter !== 'ALL' ? 1 : 0) +
    (difficultyFilter !== 'ALL' ? 1 : 0);

  const activityById = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const act of activities) {
      map.set(act.id, act);
    }
    return map;
  }, [activities]);

  const learnerOptions = useMemo<FilterOption<string>[]>(() => {
    if (students.length === 0) {
      return [{ value: '', label: 'No learners assigned' }];
    }
    return students.map((student) => ({
      value: student.id,
      label: `${student.displayName} (${formatDifficultyLabel(student.preferences.difficulty)})${student.audioCuesRequired ? ' · Audio Required' : ''}`,
    }));
  }, [students]);

  const selectedQueueStudent = useMemo(
    () => students.find((s) => s.id === effectiveStudentId) ?? null,
    [students, effectiveStudentId],
  );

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
    setNewStage('PRIMARY');
    setNewSubject('Numeracy');
    setNewSkillCategory('');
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
        learningStage: newStage,
        ageRange: LEARNING_STAGE_CONFIG[newStage].defaultAgeRange,
        subject: newSubject.trim() || formatTypeLabel(newType),
        ...(newSkillCategory.trim() ? { skillCategory: newSkillCategory.trim() } : {}),
        progressionLevels: ['STARTING'],
        questionsByProgression: { STARTING: [question] },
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
      if (Array.isArray(updated)) {
        setStudentQueue(updated);
      }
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
      <section className="ms-cat-panel" aria-busy="true">
        <p style={{ margin: 0, fontWeight: 600 }}>Loading activity catalogue...</p>
      </section>
    );
  }

  if (error && activities.length === 0) {
    return (
      <section className="ms-cat-panel" role="alert">
        <p style={{ margin: '0 0 12px', color: 'var(--error-ink)' }}>{error}</p>
        <button type="button" className="ms-cat-btn ms-cat-btn--primary" onClick={onRetry}>
          Retry
        </button>
      </section>
    );
  }

  const previewQuestions = previewActivity
    ? (previewActivity.questionsByDifficulty[previewDifficulty] ?? [])
    : [];

  return (
    <div className="ms-cat-root">
      {/* Learning Activity Catalogue */}
      <section className="ms-cat-panel" aria-label="Learning Activity Catalogue">
        <div className="ms-cat-header">
          <div className="ms-cat-head-copy">
            <h2 className="ms-cat-title">Learning Activity Catalogue</h2>
            <span className="ms-cat-meta ms-tabular">
              {filteredActivities.length} of {activities.length}{' '}
              {activities.length === 1 ? 'activity' : 'activities'} shown
            </span>
          </div>

          <div className="ms-cat-controls">
            <div className="ms-cat-filter-anchor" ref={filterMenuRef}>
              <button
                type="button"
                className={`ms-cat-btn ms-cat-btn--secondary ${
                  activeFilterCount > 0 ? 'ms-cat-filter-trigger--active' : ''
                }`}
                aria-label="Filter activities"
                aria-expanded={filterMenuOpen}
                onClick={() => setFilterMenuOpen((prev) => !prev)}
              >
                <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ms-cat-filter-badge ms-tabular">{activeFilterCount}</span>
                )}
                <ChevronDown
                  size={15}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={`ms-cat-dropdown-chevron ${
                    filterMenuOpen ? 'ms-cat-dropdown-chevron--open' : ''
                  }`}
                />
              </button>

              {filterMenuOpen && (
                <div className="ms-cat-filter-popover" role="region" aria-label="Catalogue filters">
                  <div className="ms-cat-filter-popover-head">
                    <span className="ms-cat-filter-popover-title">Filter Activities</span>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        className="ms-cat-filter-reset"
                        onClick={() => {
                          setStageFilter('ALL');
                          setTypeFilter('ALL');
                          setSubjectFilter('ALL');
                          setSkillFilter('ALL');
                          setDifficultyFilter('ALL');
                        }}
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="ms-cat-filter-popover-fields">
                    <label className="ms-cat-filter-field">
                      <span className="ms-cat-filter-field-label ms-icon-inline">
                        <GraduationCap size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Stage</span>
                      </span>
                      <FilterDropdown
                        ariaLabel="Filter by learning stage"
                        icon={<GraduationCap size={15} strokeWidth={2} />}
                        value={stageFilter}
                        options={STAGE_OPTIONS}
                        onChange={setStageFilter}
                      />
                    </label>

                    <label className="ms-cat-filter-field">
                      <span className="ms-cat-filter-field-label ms-icon-inline">
                        <Layers size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Category</span>
                      </span>
                      <FilterDropdown
                        ariaLabel="Filter by category"
                        icon={<Layers size={15} strokeWidth={2} />}
                        value={typeFilter}
                        options={CATEGORY_OPTIONS}
                        onChange={setTypeFilter}
                      />
                    </label>

                    <label className="ms-cat-filter-field">
                      <span className="ms-cat-filter-field-label ms-icon-inline">
                        <BookOpen size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Subject</span>
                      </span>
                      <FilterDropdown
                        ariaLabel="Filter by subject"
                        icon={<BookOpen size={15} strokeWidth={2} />}
                        value={subjectFilter}
                        options={subjectOptions}
                        onChange={setSubjectFilter}
                      />
                    </label>

                    <label className="ms-cat-filter-field">
                      <span className="ms-cat-filter-field-label ms-icon-inline">
                        <Tag size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Skill</span>
                      </span>
                      <FilterDropdown
                        ariaLabel="Filter by skill category"
                        icon={<Tag size={15} strokeWidth={2} />}
                        value={skillFilter}
                        options={skillOptions}
                        onChange={setSkillFilter}
                      />
                    </label>

                    <label className="ms-cat-filter-field">
                      <span className="ms-cat-filter-field-label ms-icon-inline">
                        <SlidersHorizontal size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Difficulty</span>
                      </span>
                      <FilterDropdown
                        ariaLabel="Filter by difficulty"
                        icon={<SlidersHorizontal size={15} strokeWidth={2} />}
                        value={difficultyFilter}
                        options={DIFFICULTY_OPTIONS}
                        onChange={setDifficultyFilter}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <button type="button" className="ms-cat-btn ms-cat-btn--primary" onClick={openAddModal}>
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>Add Question Set</span>
            </button>
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <p style={{ margin: 0, color: '#687180' }}>No activities match the selected filters.</p>
        ) : (
          <div className="ms-cat-grid">
            {filteredActivities.map((activity) => {
              const cover = resolveActivityCover(activity);
              const imageFailed = failedCoverIds.has(activity.id);
              const stage = resolveActivityLearningStage(activity);
              const stageDef = LEARNING_STAGE_CONFIG[stage];
              const ageLabel = activity.ageRange ?? stageDef.defaultAgeRange;

              return (
                <article key={activity.id} className="ms-cat-card">
                  <div className="ms-cat-cover-wrap">
                    {imageFailed ? (
                      <div
                        className="ms-cat-cover-fallback"
                        style={{
                          backgroundColor: cover.accentBg,
                          color: cover.accentColor,
                        }}
                      >
                        <CategoryFallbackIcon type={activity.type} />
                        <span>{activity.code}</span>
                      </div>
                    ) : (
                      <img
                        src={cover.src}
                        alt={cover.alt}
                        className="ms-cat-cover-img"
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setFailedCoverIds((prev) => {
                            const next = new Set(prev);
                            next.add(activity.id);
                            return next;
                          })
                        }
                      />
                    )}
                  </div>

                  <div className="ms-cat-card-body">
                    <div className="ms-cat-card-meta-row">
                      <span className="ms-cat-code-tag">{activity.code}</span>
                      <span className="ms-cat-stage-pill ms-icon-inline">
                        <GraduationCap size={12} strokeWidth={2.1} aria-hidden="true" />
                        <span>
                          {stageDef.label} · {ageLabel}
                        </span>
                      </span>
                      <span className="ms-cat-duration-pill ms-icon-inline ms-tabular">
                        <Clock size={12} strokeWidth={2.1} aria-hidden="true" />
                        <span>{activity.estimatedMinutes}m</span>
                      </span>
                    </div>

                    <h3 className="ms-cat-card-title">{activity.title}</h3>
                    <p className="ms-cat-card-desc">{activity.description}</p>

                    <div className="ms-cat-subject-line">
                      <span className="ms-cat-skill-chip ms-icon-inline">
                        <Tag size={12} strokeWidth={2.1} aria-hidden="true" />
                        <span>
                          {activity.skillCategory ??
                            activity.subject ??
                            formatTypeLabel(activity.type)}
                        </span>
                      </span>
                    </div>

                    <div className="ms-cat-diff-list">
                      {activity.supportedDifficulties.map((level) => (
                        <span key={level} className="ms-cat-diff-chip ms-tabular">
                          {formatDifficultyLabel(level)} (
                          {activity.questionsByDifficulty[level]?.length ?? 0} Q)
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="ms-cat-card-actions">
                    <button
                      type="button"
                      className="ms-cat-btn ms-cat-btn--secondary"
                      onClick={() => openPreview(activity)}
                    >
                      <Eye size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      className="ms-cat-btn ms-cat-btn--primary"
                      onClick={() => onAssignActivity(activity.id, effectiveStudentId || undefined)}
                    >
                      <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>Assign</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Learner Assignment Queue */}
      <section className="ms-cat-panel" aria-label="Learner Assignment Queue">
        <div className="ms-cat-header">
          <div className="ms-cat-head-copy">
            <h2
              className="ms-cat-title"
              style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
            >
              <span>Learner Assignment Queue</span>
              {selectedQueueStudent?.audioCuesRequired && (
                <span className="ms-cat-audio-pill ms-icon-inline">
                  <Volume2 size={12} strokeWidth={2.2} aria-hidden="true" />
                  <span>Audio Required</span>
                </span>
              )}
            </h2>
            <span className="ms-cat-meta">
              Inspect, reorder, or remove assigned activities for each learner.
            </span>
          </div>

          <div className="ms-cat-controls">
            <FilterDropdown
              ariaLabel="Select learner queue"
              icon={<UserIcon size={16} strokeWidth={2} />}
              value={effectiveStudentId}
              options={learnerOptions}
              disabled={students.length === 0}
              onChange={setSelectedStudentId}
            />

            {effectiveStudentId && (
              <button
                type="button"
                className="ms-cat-btn ms-cat-btn--primary"
                onClick={() => onAssignActivity(activities[0]?.id ?? '', effectiveStudentId)}
                disabled={activities.length === 0}
              >
                <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Assign to Learner</span>
              </button>
            )}
          </div>
        </div>

        {queueError && (
          <div role="alert" className="ms-alert-error">
            {queueError}
          </div>
        )}

        {students.length === 0 ? (
          <p style={{ margin: 0, color: '#687180' }}>
            No learners are assigned to your account yet.
          </p>
        ) : queueLoading && studentQueue.length === 0 ? (
          <p style={{ margin: 0, color: '#687180' }}>Loading learner queue...</p>
        ) : studentQueue.length === 0 ? (
          <p style={{ margin: 0, color: '#687180' }}>
            No activities in this queue yet. Select Assign on any activity above to add one.
          </p>
        ) : (
          <ul className="ms-cat-queue-list">
            {studentQueue.map((item, idx) => {
              const act = activityById.get(item.activityId);
              const isCompleted = item.status === 'COMPLETED';
              const isBusy = queueBusyId === item.id;
              const questionCount = act
                ? (act.questionsByDifficulty[item.difficulty]?.length ?? 0)
                : 0;
              const slotText = queueSlotLabel(idx, item.status);
              const slotClass = isCompleted
                ? 'ms-cat-slot-pill--done'
                : idx === 0
                  ? 'ms-cat-slot-pill--now'
                  : 'ms-cat-slot-pill--next';

              return (
                <li key={item.id} className="ms-cat-queue-row">
                  <div className="ms-cat-queue-info">
                    <span className={`ms-cat-slot-pill ${slotClass}`}>{slotText}</span>
                    <div className="ms-cat-queue-copy">
                      <div className="ms-cat-queue-title-row">
                        {act && <span className="ms-cat-code-tag">{act.code}</span>}
                        <span className="ms-cat-queue-title">
                          {act ? act.title : item.activityId}
                        </span>
                      </div>
                      <div className="ms-cat-queue-meta ms-tabular">
                        <span>{formatDifficultyLabel(item.difficulty)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStatusLabel(item.status)}</span>
                        {act && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {questionCount} {questionCount === 1 ? 'question' : 'questions'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="ms-cat-queue-actions">
                    <button
                      type="button"
                      className="ms-cat-icon-btn"
                      aria-label={`Move ${act?.title ?? 'activity'} up`}
                      disabled={idx === 0 || isBusy}
                      onClick={() => void handleMoveQueueItem(idx, -1)}
                    >
                      <ArrowUp size={17} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ms-cat-icon-btn"
                      aria-label={`Move ${act?.title ?? 'activity'} down`}
                      disabled={idx === studentQueue.length - 1 || isBusy}
                      onClick={() => void handleMoveQueueItem(idx, 1)}
                    >
                      <ArrowDown size={17} strokeWidth={2} aria-hidden="true" />
                    </button>
                    {!isCompleted && (
                      <button
                        type="button"
                        className="ms-cat-remove-btn"
                        disabled={isBusy}
                        onClick={() => void handleRemoveQueueItem(item.id)}
                      >
                        <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                        <span>Remove</span>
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
                <span className="ms-cat-code-tag">
                  {previewActivity.code} ·{' '}
                  {LEARNING_STAGE_CONFIG[resolveActivityLearningStage(previewActivity)].label} (Ages{' '}
                  {previewActivity.ageRange ??
                    LEARNING_STAGE_CONFIG[resolveActivityLearningStage(previewActivity)]
                      .defaultAgeRange}
                  )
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
                {previewActivity.learningObjectives &&
                  previewActivity.learningObjectives.length > 0 && (
                    <ul
                      style={{
                        margin: '8px 0 0',
                        paddingLeft: '18px',
                        fontSize: '0.82rem',
                        color: '#334155',
                      }}
                    >
                      {previewActivity.learningObjectives.map((obj) => (
                        <li key={obj}>{obj}</li>
                      ))}
                    </ul>
                  )}
              </div>
              <button
                type="button"
                className="ms-cat-btn ms-cat-btn--secondary"
                onClick={() => setPreviewActivity(null)}
              >
                Close
              </button>
            </div>

            {/* Difficulty selector tabs */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
              {ALL_DIFFICULTIES.map((level) => {
                const supported = previewActivity.supportedDifficulties.includes(level);
                const active = previewDifficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    className={`ms-cat-btn ${
                      active ? 'ms-cat-btn--primary' : 'ms-cat-btn--secondary'
                    }`}
                    disabled={!supported}
                    onClick={() => setPreviewDifficulty(level)}
                  >
                    {formatDifficultyLabel(level)} (
                    {previewActivity.questionsByDifficulty[level]?.length ?? 0})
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
                  No questions defined for {formatDifficultyLabel(previewDifficulty)}.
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
              <button
                type="button"
                className="ms-cat-btn ms-cat-btn--secondary"
                onClick={() => setPreviewActivity(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="ms-cat-btn ms-cat-btn--primary"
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
                Add Question Set
              </h2>
              <button
                type="button"
                className="ms-cat-btn ms-cat-btn--secondary"
                onClick={() => setAddModalOpen(false)}
              >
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

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Learning Stage</span>
                  <select
                    className="ms-input"
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value as LearningStage)}
                  >
                    {LEARNING_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {LEARNING_STAGE_CONFIG[stage].label} (
                        {LEARNING_STAGE_CONFIG[stage].defaultAgeRange})
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                  <span>Subject</span>
                  <input
                    className="ms-input"
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="Numeracy"
                  />
                </label>
              </div>

              <label style={{ display: 'grid', gap: '4px', fontWeight: 600 }}>
                <span>Skill Category (optional)</span>
                <input
                  className="ms-input"
                  value={newSkillCategory}
                  onChange={(e) => setNewSkillCategory(e.target.value)}
                  placeholder="Counting, Phonics, Budgeting..."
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
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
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
                <span>Visual Cue (optional)</span>
                <input
                  className="ms-input"
                  value={promptVisual}
                  onChange={(e) => setPromptVisual(e.target.value)}
                  placeholder="4 bananas"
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
                  <span>Option C (optional)</span>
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
                <button
                  type="button"
                  className="ms-cat-btn ms-cat-btn--secondary"
                  onClick={() => setAddModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ms-cat-btn ms-cat-btn--primary"
                  disabled={isCreating}
                >
                  {isCreating ? 'Saving...' : 'Save Question Set'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
