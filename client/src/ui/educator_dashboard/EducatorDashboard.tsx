import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BatteryLow,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  KeyRound,
  Monitor,
  Play,
  Plus,
  Smile,
  Star,
  StickyNote,
  Target,
  TrendingUp,
  User as UserIcon,
  Volume2,
  Wind,
} from 'lucide-react';
import type { User } from '@shared/models/user.model.js';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type {
  DashboardAssignmentItem,
  DashboardRecentActivityItem,
  DashboardSummaryResponse,
} from '@shared/types/dashboard.types.js';
import { feedbackService, type LearnerMood } from '@service/feedback_service/index.js';
import {
  DashboardSkeleton,
  PullToRefresh,
  SwipeableRow,
  useToast,
  viewTransitionStyle,
} from '@ui/motion/index.js';
import { QuickNoteModal } from './QuickNoteModal.js';
import { BoardViewOverlay } from './BoardViewOverlay.js';

interface EducatorDashboardProps {
  user: User;
  data: DashboardSummaryResponse | null;
  isLoading: boolean;
  error: string | null;
  classroomCalmMode?: boolean;
  onToggleCalmMode?: () => void;
  onOpenQuickEntry?: () => void;
  onRetry: () => void;
  onOpenAssignModal: (studentId?: string, activityId?: string) => void;
  onOpenLearner: (studentId: string) => void;
  onGoToLearners: () => void;
  onStartSession?: (assignment: DashboardAssignmentItem) => void;
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatShortDate(isoOrKey: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrKey) ? parseDateKey(isoOrKey) : new Date(isoOrKey);
  if (Number.isNaN(d.getTime())) return isoOrKey;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTimeGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function formatStatusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'INCOMPLETE') return 'Incomplete';
  if (status === 'IN_PROGRESS') return 'In progress';
  return 'Pending';
}

function statusBadgeClass(status: string): string {
  if (status === 'COMPLETED') return 'ms-status-badge ms-status-badge--completed';
  if (status === 'INCOMPLETE') return 'ms-status-badge ms-status-badge--incomplete';
  return 'ms-status-badge ms-status-badge--pending';
}

function deriveSupportBadge(accuracy: number): {
  label: string;
  className: string;
} {
  if (accuracy >= 85) {
    return { label: 'Independent', className: 'ms-support-pill ms-support-pill--independent' };
  }
  if (accuracy >= 60) {
    return { label: 'Prompted', className: 'ms-support-pill ms-support-pill--prompted' };
  }
  return { label: 'Needs Review', className: 'ms-support-pill ms-support-pill--review' };
}

interface GroupedRecentSession {
  key: string;
  studentId: string;
  studentName: string;
  studentAvatarColor: string;
  activityId: string;
  activityTitle: string;
  latestOccurredAt: string;
  latestAccuracy: number;
  latestCorrect: number;
  latestTotal: number;
  scoreTrail: number[];
  sessionCount: number;
}

function groupRecentSessions(items: DashboardRecentActivityItem[]): GroupedRecentSession[] {
  const map = new Map<string, GroupedRecentSession>();
  for (const item of items) {
    const key = `${item.studentId}::${item.activityId}`;
    const existing = map.get(key);
    const rounded = Math.round(item.accuracy);
    if (!existing) {
      map.set(key, {
        key,
        studentId: item.studentId,
        studentName: item.studentName,
        studentAvatarColor: item.studentAvatarColor,
        activityId: item.activityId,
        activityTitle: item.activityTitle,
        latestOccurredAt: item.occurredAt,
        latestAccuracy: rounded,
        latestCorrect: item.correctCount,
        latestTotal: item.totalQuestions,
        scoreTrail: [rounded],
        sessionCount: 1,
      });
    } else {
      existing.sessionCount += 1;
      existing.scoreTrail.unshift(rounded);
    }
  }
  return Array.from(map.values());
}

const MOOD_OPTIONS: Array<{
  mood: LearnerMood;
  label: string;
  shortLabel: string;
}> = [
  { mood: 'CALM', label: 'Calm', shortLabel: 'Calm' },
  { mood: 'HAPPY', label: 'Happy', shortLabel: 'Happy' },
  { mood: 'TIRED', label: 'Needs Break', shortLabel: 'Break' },
];

function MoodOptionIcon({ mood }: { mood: LearnerMood }) {
  if (mood === 'CALM') return <Wind size={16} strokeWidth={2} aria-hidden="true" />;
  if (mood === 'HAPPY') return <Smile size={16} strokeWidth={2} aria-hidden="true" />;
  return <BatteryLow size={16} strokeWidth={2} aria-hidden="true" />;
}

export function EducatorDashboard({
  user,
  data,
  isLoading,
  error,
  classroomCalmMode = false,
  onToggleCalmMode,
  onOpenQuickEntry,
  onRetry,
  onOpenAssignModal,
  onOpenLearner,
  onGoToLearners,
  onStartSession,
}: EducatorDashboardProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = toLocalDateKey(today);

  const [calendarMonth, setCalendarMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [monthPopoverOpen, setMonthPopoverOpen] = useState<boolean>(false);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);
  const [learnerFilterId, setLearnerFilterId] = useState<string>('ALL');
  const [recentFilterId, setRecentFilterId] = useState<string>('ALL');
  const [chartWindow, setChartWindow] = useState<'7D' | '30D'>('7D');
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('');
  const [summariesByStudentId, setSummariesByStudentId] = useState<Record<string, RewardSummary>>(
    {},
  );
  const [moodVersion, setMoodVersion] = useState<number>(0);
  const [moodOverridesByStudentId, setMoodOverridesByStudentId] = useState<
    Record<string, LearnerMood>
  >({});
  const [markedDoneIds, setMarkedDoneIds] = useState<Set<string>>(() => new Set());
  const [quickNoteModal, setQuickNoteModal] = useState<{ open: boolean; studentId?: string }>({
    open: false,
  });
  const [boardViewOpen, setBoardViewOpen] = useState<boolean>(false);

  const monthPopoverRef = useRef<HTMLDivElement | null>(null);
  const pulseSectionRef = useRef<HTMLElement | null>(null);
  const { pushToast, pushUndoToast } = useToast();

  const studentIdsKey = useMemo(
    () => (data?.students ?? []).map((s) => s.id).join(','),
    [data?.students],
  );

  useEffect(() => {
    if (!data || data.students.length === 0) return;
    let active = true;
    const targetStudents = data.students;

    void Promise.all(
      targetStudents.map(async (s) => {
        const fetched = await feedbackService.fetchStudentSummary(s.id);
        return [s.id, fetched] as const;
      }),
    ).then((entries) => {
      if (!active) return;
      setSummariesByStudentId((prev) => {
        const next = { ...prev };
        for (const [id, summary] of entries) {
          next[id] = summary;
        }
        return next;
      });
    });

    const unsubscribe = feedbackService.subscribeSummaryChanges((updated) => {
      if (!active) return;
      setSummariesByStudentId((prev) => ({
        ...prev,
        [updated.studentId]: updated,
      }));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [studentIdsKey, data]);

  useEffect(() => {
    if (!monthPopoverOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (monthPopoverRef.current && !monthPopoverRef.current.contains(e.target as Node)) {
        setMonthPopoverOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setMonthPopoverOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [monthPopoverOpen]);

  const effectiveSelectedLearnerId = useMemo(() => {
    if (!data || data.students.length === 0) return '';
    if (learnerFilterId !== 'ALL' && data.students.some((s) => s.id === learnerFilterId)) {
      return learnerFilterId;
    }
    if (selectedLearnerId && data.students.some((s) => s.id === selectedLearnerId)) {
      return selectedLearnerId;
    }
    return data.students[0].id;
  }, [data, learnerFilterId, selectedLearnerId]);

  const studentsById = useMemo(
    () => new Map((data?.students ?? []).map((s) => [s.id, s])),
    [data?.students],
  );

  const assignmentDateMap = useMemo(() => {
    const map = new Map<string, DashboardAssignmentItem[]>();
    if (!data) return map;
    for (const item of data.assignments) {
      const key = toLocalDateKey(new Date(item.assignedAt));
      const existing = map.get(key) ?? [];
      existing.push(item);
      map.set(key, existing);
    }
    return map;
  }, [data]);

  // Compact 7-day tappable strip (Mon–Sun containing selectedDayKey)
  const weekDays = useMemo(() => {
    const anchor = parseDateKey(selectedDayKey);
    const weekday = anchor.getDay(); // 0=Sun..6=Sat
    const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
    const monday = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() + mondayOffset,
    );
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      return {
        key: toLocalDateKey(d),
        dayNum: d.getDate(),
        weekdayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
      };
    });
  }, [selectedDayKey]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(year, month, day);
      cells.push({ key: toLocalDateKey(d), day });
    }
    return cells;
  }, [calendarMonth]);

  // Derive mood & support-watch snapshot reactively whenever moodVersion or optimistic overrides change
  const learnerPulseSnapshots = useMemo(() => {
    void moodVersion;
    return (data?.students ?? []).map((student) => {
      const storedMood = feedbackService.getLatestMood(student.id);
      const optimisticMood = moodOverridesByStudentId[student.id];
      const latestMood = optimisticMood
        ? { studentId: student.id, mood: optimisticMood, recordedAt: new Date().toISOString() }
        : storedMood;
      const moodInsights = feedbackService.getMoodInsights(student.id);
      const tokenBoard = feedbackService.getTokenBoard(student.id);
      const needsCheckIn =
        moodInsights.recentFatigueAlert || latestMood?.mood === 'TIRED' || !latestMood;
      return {
        student,
        latestMood,
        moodInsights,
        tokenBoard,
        needsCheckIn,
      };
    });
  }, [data?.students, moodVersion, moodOverridesByStudentId]);

  if (isLoading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <section className="ms-card" role="alert">
        <h2 className="ms-card-title" style={{ marginBottom: '8px' }}>
          Unable to load dashboard
        </h2>
        <p style={{ margin: '0 0 14px', color: 'var(--error-ink)' }}>{error}</p>
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          Retry
        </button>
      </section>
    );
  }

  if (!data) return null;

  const { weeklySummary, dailySessions, recentActivity, assignments, students } = data;

  // Apply optimistic educator Done toggles cleanly
  const resolvedAssignments = assignments.map((item) =>
    markedDoneIds.has(item.id) ? { ...item, status: 'COMPLETED' as const } : item,
  );

  const visibleStudents =
    learnerFilterId === 'ALL' ? students : students.filter((s) => s.id === learnerFilterId);
  const visibleAssignments =
    learnerFilterId === 'ALL'
      ? resolvedAssignments
      : resolvedAssignments.filter((a) => a.studentId === learnerFilterId);
  const visiblePulseSnapshots =
    learnerFilterId === 'ALL'
      ? learnerPulseSnapshots
      : learnerPulseSnapshots.filter((p) => p.student.id === learnerFilterId);

  // Pending / active queue first, completed items below
  const sortedQueue = [...visibleAssignments].sort((a, b) => {
    const aDone = a.status === 'COMPLETED' ? 1 : 0;
    const bDone = b.status === 'COMPLETED' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return a.queueOrder - b.queueOrder;
  });

  const pendingAssignments = resolvedAssignments.filter((item) => item.status !== 'COMPLETED');
  const visiblePendingAssignments = visibleAssignments.filter(
    (item) => item.status !== 'COMPLETED',
  );
  const visibleCompletedCount = visibleAssignments.filter(
    (item) => item.status === 'COMPLETED',
  ).length;

  const activityWord = weeklySummary.completedActivitiesCount === 1 ? 'activity' : 'activities';
  const activeLearnerLabel = students.length === 1 ? 'active learner' : 'active learners';
  const pendingLabel =
    pendingAssignments.length === 1 ? 'pending assignment' : 'pending assignments';

  const weeklyHeadline =
    weeklySummary.completedActivitiesCount > 0
      ? `${weeklySummary.completedActivitiesCount} ${activityWord} completed this week`
      : 'No activities completed this week';

  const weeklySubline =
    students.length === 0
      ? 'Assign a learner to begin tracking sessions.'
      : `${students.length} ${activeLearnerLabel} · ${pendingAssignments.length} ${pendingLabel}`;

  const rawDayAssignments = assignmentDateMap.get(selectedDayKey) ?? [];
  const filteredDayAssignments =
    learnerFilterId === 'ALL'
      ? rawDayAssignments
      : rawDayAssignments.filter((item) => item.studentId === learnerFilterId);

  const audioReadyCount = visibleStudents.filter((s) => s.preferences.audioEnabled).length;
  const visualOnlyCount = visibleStudents.length - audioReadyCount;
  const supportWatchCount = visiblePulseSnapshots.filter((p) => p.needsCheckIn).length;
  const educatorFirstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;

  // Chart data (7D from dailySessions, 30D grouped into 4 weekly buckets from daily + recent activity)
  const chartBars =
    chartWindow === '7D'
      ? dailySessions.days.map((d) => ({
          key: d.date,
          label: d.dayLabel,
          tooltip: `${d.fullDateLabel}: ${d.completedCount} completed`,
          count: d.completedCount,
        }))
      : (() => {
          const buckets = [
            { key: 'w1', label: 'Wk 1', count: 0 },
            { key: 'w2', label: 'Wk 2', count: 0 },
            { key: 'w3', label: 'Wk 3', count: 0 },
            { key: 'w4', label: 'This Wk', count: dailySessions.totalCompleted },
          ];
          const nowMs = today.getTime();
          for (const item of recentActivity) {
            if (item.status !== 'COMPLETED') continue;
            const daysAgo = Math.floor((nowMs - Date.parse(item.occurredAt)) / 86_400_000);
            if (daysAgo >= 7 && daysAgo < 14) buckets[2].count += 1;
            else if (daysAgo >= 14 && daysAgo < 21) buckets[1].count += 1;
            else if (daysAgo >= 21 && daysAgo < 30) buckets[0].count += 1;
          }
          return buckets.map((b) => ({
            ...b,
            tooltip: `${b.label}: ${b.count} completed`,
          }));
        })();

  const chartTotal = chartBars.reduce((sum, b) => sum + b.count, 0);
  const maxBarCount = Math.max(1, ...chartBars.map((b) => b.count));
  const rangeStartLabel = dailySessions.days[0]?.fullDateLabel ?? dailySessions.startDate;
  const rangeEndLabel =
    dailySessions.days[dailySessions.days.length - 1]?.fullDateLabel ?? dailySessions.endDate;

  const effectiveRecentFilter = learnerFilterId !== 'ALL' ? learnerFilterId : recentFilterId;
  const filteredRecent =
    effectiveRecentFilter === 'ALL'
      ? recentActivity
      : recentActivity.filter((r) => r.studentId === effectiveRecentFilter);
  const groupedRecent = groupRecentSessions(filteredRecent);

  function handleSelectLearnerChip(nextId: string) {
    setLearnerFilterId(nextId);
    setRecentFilterId(nextId);
  }

  function handleRecordMood(studentId: string, studentName: string, mood: LearnerMood) {
    setMoodOverridesByStudentId((prev) => ({ ...prev, [studentId]: mood }));
    feedbackService.recordLearnerMood(studentId, mood);
    setMoodVersion((v) => v + 1);
    const label = mood === 'CALM' ? 'Calm' : mood === 'HAPPY' ? 'Happy' : 'Needs Break';
    pushToast({
      title: `${studentName} check-in: ${label}`,
      tone: mood === 'TIRED' ? 'info' : 'success',
    });
  }

  function handleToggleMarkDone(item: DashboardAssignmentItem) {
    const isCurrentlyDone = markedDoneIds.has(item.id) || item.status === 'COMPLETED';
    if (isCurrentlyDone && !markedDoneIds.has(item.id)) {
      return;
    }
    const nextDone = !markedDoneIds.has(item.id);
    setMarkedDoneIds((prev) => {
      const next = new Set(prev);
      if (nextDone) next.add(item.id);
      else next.delete(item.id);
      return next;
    });

    if (nextDone) {
      pushUndoToast({
        title: `Marked "${item.activityTitle}" done for ${item.studentName}`,
        tone: 'success',
        onCommit: () => {},
        onUndo: () => {
          setMarkedDoneIds((prev) => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
        },
      });
    }
  }

  function handleScrollToPulse() {
    pulseSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }

  return (
    <PullToRefresh onRefresh={onRetry}>
      <div className="ms-bento-grid ms-handoff-reveal">
        {error && (
          <div
            role="alert"
            className="ms-alert-error ms-bento-col-12"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <span>{error}</span>
            <button type="button" className="btn" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}

        {/* ROW 1: Hero Snapshot & Learner Filter (8 cols) + Unified Deep Navy Schedule Anchor (4 cols) */}
        <section className="ms-hero-banner ms-bento-col-8" aria-label="Weekly activity summary">
          <div className="ms-hero-banner-copy">
            <div className="ms-hero-top-meta">
              <span className="ms-hero-eyebrow">
                {getTimeGreeting(today)}, {educatorFirstName} · Today&apos;s Focus
              </span>
              {classroomCalmMode && (
                <span className="ms-hero-calm-tag">
                  <Wind size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>Calm Mode</span>
                </span>
              )}
            </div>

            <h2 className="ms-hero-title">{weeklyHeadline}</h2>
            <p className="ms-hero-sub">{weeklySubline}</p>

            {/* Touch-friendly horizontal learner filter chip strip */}
            {students.length > 0 && (
              <div
                className="ms-learner-chip-strip"
                role="group"
                aria-label="Filter dashboard by learner"
              >
                <button
                  type="button"
                  className={`ms-learner-chip ${learnerFilterId === 'ALL' ? 'ms-learner-chip--active' : ''}`}
                  aria-pressed={learnerFilterId === 'ALL'}
                  onClick={() => handleSelectLearnerChip('ALL')}
                >
                  <span>All Learners</span>
                  <span className="ms-learner-chip-count ms-tabular">{students.length}</span>
                </button>
                {students.map((stu) => {
                  const active = learnerFilterId === stu.id;
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      className={`ms-learner-chip ${active ? 'ms-learner-chip--active' : ''}`}
                      aria-pressed={active}
                      onClick={() => handleSelectLearnerChip(stu.id)}
                    >
                      <span
                        className="ms-learner-chip-dot"
                        style={{ backgroundColor: stu.avatarColor || '#2563EB' }}
                        aria-hidden="true"
                      />
                      <span>{stu.displayName}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="ms-hero-actions">
              <button
                type="button"
                className="btn btn-primary ms-hero-cta-primary"
                onClick={() =>
                  onOpenAssignModal(
                    learnerFilterId !== 'ALL'
                      ? learnerFilterId
                      : effectiveSelectedLearnerId || undefined,
                  )
                }
              >
                <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
                <span>Assign activity</span>
              </button>
              <button
                type="button"
                className="btn ms-hero-cta-secondary"
                onClick={() =>
                  setQuickNoteModal({
                    open: true,
                    studentId:
                      learnerFilterId !== 'ALL'
                        ? learnerFilterId
                        : effectiveSelectedLearnerId || undefined,
                  })
                }
              >
                <StickyNote size={17} strokeWidth={2} aria-hidden="true" />
                <span>Quick Note</span>
              </button>
              <button
                type="button"
                className="btn ms-hero-cta-ghost"
                onClick={() => setBoardViewOpen(true)}
              >
                <Monitor size={17} strokeWidth={2} aria-hidden="true" />
                <span>Board View</span>
              </button>
            </div>
          </div>
        </section>

        <section
          className="ms-hero-dark-card ms-bento-col-4"
          aria-label="Upcoming schedule"
          ref={monthPopoverRef}
        >
          <div className="ms-hero-dark-head">
            <span className="ms-hero-dark-eyebrow ms-icon-inline">
              <CalendarIcon size={14} strokeWidth={2} aria-hidden="true" />
              <span>Upcoming Schedule</span>
            </span>

            <div className="ms-hero-dark-controls">
              {assignments.length > 0 ? (
                students.length > 0 && (
                  <select
                    aria-label="Filter agenda by learner"
                    className="ms-hero-dark-select"
                    value={learnerFilterId}
                    onChange={(e) => handleSelectLearnerChip(e.target.value)}
                  >
                    <option value="ALL">All learners</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName}
                      </option>
                    ))}
                  </select>
                )
              ) : (
                <select
                  aria-label="Select learner"
                  className="ms-hero-dark-select"
                  value={effectiveSelectedLearnerId}
                  onChange={(e) => setSelectedLearnerId(e.target.value)}
                  disabled={students.length === 0}
                >
                  {students.length === 0 ? (
                    <option value="">No learners yet</option>
                  ) : (
                    students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName}
                      </option>
                    ))
                  )}
                </select>
              )}

              <button
                type="button"
                className="ms-month-popover-trigger"
                aria-expanded={monthPopoverOpen}
                onClick={() => setMonthPopoverOpen((prev) => !prev)}
              >
                <span>Full Month</span>
                <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Embedded 7-day tappable week strip */}
          <div className="ms-week-strip" role="group" aria-label="Week schedule days">
            {weekDays.map((wd) => {
              const isSelected = wd.key === selectedDayKey;
              const hasItems = assignmentDateMap.has(wd.key);
              return (
                <button
                  key={wd.key}
                  type="button"
                  className={`ms-week-day-pill ${isSelected ? 'ms-week-day-pill--selected' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${wd.weekdayShort} ${wd.dayNum} (${hasItems ? 'has assignments' : 'no assignments'})`}
                  onClick={() => setSelectedDayKey(wd.key)}
                >
                  <span className="ms-week-day-name">{wd.weekdayShort}</span>
                  <span className="ms-week-day-num ms-tabular">{wd.dayNum}</span>
                  <span
                    className={`ms-week-day-dot ${hasItems ? 'ms-week-day-dot--active' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          {/* Compact Full Month Popover inside Schedule Card */}
          {monthPopoverOpen && (
            <div className="ms-month-popover" role="region" aria-label="Full month calendar">
              <div className="ms-month-popover-head">
                <button
                  type="button"
                  className="ms-cal-chevron"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                  }
                >
                  <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
                </button>
                <strong>
                  {calendarMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
                </strong>
                <button
                  type="button"
                  className="ms-cal-chevron"
                  aria-label="Next month"
                  onClick={() =>
                    setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                  }
                >
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <div className="ms-cal-grid" role="grid" aria-label="Assignment calendar">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((wd) => (
                  <div key={wd} className="ms-cal-weekday">
                    {wd}
                  </div>
                ))}
                {calendarCells.map((cell, index) => {
                  if (!cell) return <div key={`empty-${index}`} />;
                  const hasAssignments = assignmentDateMap.has(cell.key);
                  const isSelected = cell.key === selectedDayKey;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      className={`ms-cal-day ${isSelected ? 'ms-cal-day--selected' : ''}`}
                      aria-pressed={isSelected}
                      aria-label={`${cell.day} (${hasAssignments ? 'has assignments' : 'no assignments'})`}
                      onClick={() => {
                        setSelectedDayKey(cell.key);
                        setMonthPopoverOpen(false);
                      }}
                    >
                      <span className="ms-cal-num">{cell.day}</span>
                      {hasAssignments && <span className="ms-cal-dot" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="ms-schedule-day-body">
            <div className="ms-schedule-day-head">
              <h2 className="ms-hero-dark-title">Agenda · {formatShortDate(selectedDayKey)}</h2>
              <span className="ms-schedule-day-count ms-tabular">
                {filteredDayAssignments.length}{' '}
                {filteredDayAssignments.length === 1 ? 'session' : 'sessions'} scheduled
              </span>
            </div>

            {filteredDayAssignments.length === 0 ? (
              <p className="ms-hero-dark-sub">
                No sessions scheduled for {formatShortDate(selectedDayKey)}.
              </p>
            ) : (
              <ul className="ms-hero-agenda-list">
                {filteredDayAssignments.slice(0, 2).map((item) => (
                  <li key={item.id} className="ms-hero-agenda-item">
                    <div style={{ minWidth: 0 }}>
                      <div className="ms-hero-agenda-title">{item.activityTitle}</div>
                      <div className="ms-hero-agenda-meta">
                        {item.studentName} · {item.difficulty} · {formatStatusLabel(item.status)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ms-hero-agenda-open"
                      onClick={() => onOpenLearner(item.studentId)}
                    >
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="ms-schedule-day-actions">
              <button
                type="button"
                className="btn ms-hero-dark-cta"
                onClick={() =>
                  onOpenAssignModal(
                    learnerFilterId !== 'ALL'
                      ? learnerFilterId
                      : effectiveSelectedLearnerId || undefined,
                  )
                }
              >
                <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Schedule Activity</span>
              </button>
            </div>
          </div>
        </section>

        {/* ROW 2: 3 Compact Actionable KPI Bento Tiles (4 cols each) */}
        <article className="ms-card ms-kpi-tile ms-bento-col-4" aria-label="Sessions completed">
          <div className="ms-kpi-top">
            <span className="ms-kpi-label">Sessions Completed</span>
            <span className="ms-kpi-pill ms-kpi-pill--emerald">
              <TrendingUp size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>{dailySessions.totalCompleted > 0 ? 'On pace' : 'Ready'}</span>
            </span>
          </div>
          <div className="ms-kpi-value ms-tabular">{dailySessions.totalCompleted}</div>
          <div className="ms-kpi-foot">
            {rangeStartLabel} – {rangeEndLabel}
          </div>
        </article>

        <article className="ms-card ms-kpi-tile ms-bento-col-4" aria-label="Sensory setup">
          <div className="ms-kpi-top">
            <span className="ms-kpi-label">Sensory Setup</span>
            <span className="ms-kpi-icon ms-kpi-icon--blue" aria-hidden="true">
              <Volume2 size={17} strokeWidth={2} />
            </span>
          </div>
          <div className="ms-kpi-value ms-tabular">{visibleStudents.length}</div>
          <div className="ms-kpi-foot ms-kpi-sensory-row">
            <span className="ms-icon-inline">
              <Volume2 size={14} strokeWidth={2} aria-hidden="true" />
              <span>{audioReadyCount} Audio prompts</span>
            </span>
            <span aria-hidden="true">•</span>
            <span className="ms-icon-inline">
              <Eye size={14} strokeWidth={2} aria-hidden="true" />
              <span>{visualOnlyCount} Visual only</span>
            </span>
          </div>
        </article>

        <article
          className="ms-card ms-kpi-tile ms-bento-col-4"
          aria-label="Support watch and queue"
        >
          <div className="ms-kpi-top">
            <span className="ms-kpi-label">Support Watch &amp; Queue</span>
            {supportWatchCount > 0 ? (
              <button
                type="button"
                className="ms-kpi-pill ms-kpi-pill--amber ms-kpi-pill-btn"
                onClick={handleScrollToPulse}
              >
                <AlertCircle size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>{supportWatchCount} Needs check-in</span>
              </button>
            ) : (
              <span className="ms-kpi-pill ms-kpi-pill--emerald">
                <CheckCircle2 size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>All checked in</span>
              </span>
            )}
          </div>
          <div className="ms-kpi-value ms-tabular">{visiblePendingAssignments.length}</div>
          <div className="ms-kpi-foot ms-tabular">
            {visibleCompletedCount} done • {visiblePendingAssignments.length} pending
          </div>
        </article>

        {/* ROW 3: Actionable Now -> Next Queue (7 cols) + Interactive Learner Pulse (5 cols) */}
        <section className="ms-card ms-bento-col-7" aria-label="Assigned activities">
          <div className="ms-card-header">
            <div>
              <h2 className="ms-card-title">Assigned activities</h2>
              <p className="ms-card-sub">Now → Next classroom launch queue</p>
            </div>
            <span className="ms-card-meta ms-tabular">
              {visibleAssignments.length}{' '}
              {visibleAssignments.length === 1 ? 'assignment' : 'assignments'}
            </span>
          </div>

          {sortedQueue.length === 0 ? (
            <div className="ms-empty-box">
              <div>
                <p style={{ margin: 0, fontWeight: 700 }}>No activities assigned yet</p>
                <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.875rem' }}>
                  Assign an activity to a learner to prepare their Now → Next queue.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  onOpenAssignModal(
                    learnerFilterId !== 'ALL'
                      ? learnerFilterId
                      : effectiveSelectedLearnerId || undefined,
                  )
                }
              >
                Assign activity
              </button>
            </div>
          ) : (
            <div className="ms-queue-list">
              {sortedQueue.map((row, idx) => {
                const isDone = row.status === 'COMPLETED';
                const pendingIndex = sortedQueue
                  .slice(0, idx)
                  .filter((x) => x.status !== 'COMPLETED').length;
                const sequenceLabel = isDone ? null : pendingIndex === 0 ? 'Now' : 'Next';

                return (
                  <SwipeableRow
                    key={row.id}
                    actions={[
                      ...(onStartSession && !isDone
                        ? [
                            {
                              id: 'start',
                              label: 'Start',
                              tone: 'primary' as const,
                              icon: <Play size={14} strokeWidth={2.2} aria-hidden="true" />,
                              onTrigger: () => onStartSession(row),
                            },
                          ]
                        : []),
                      {
                        id: 'done',
                        label: isDone ? 'Undo' : 'Done',
                        tone: 'primary' as const,
                        icon: <Check size={14} strokeWidth={2.4} aria-hidden="true" />,
                        onTrigger: () => handleToggleMarkDone(row),
                      },
                    ]}
                  >
                    <article className={`ms-queue-card ${isDone ? 'ms-queue-card--done' : ''}`}>
                      <div className="ms-queue-card-main">
                        <div className="ms-queue-badges">
                          {sequenceLabel && (
                            <span
                              className={`ms-seq-badge ${
                                sequenceLabel === 'Now' ? 'ms-seq-badge--now' : 'ms-seq-badge--next'
                              }`}
                            >
                              {sequenceLabel}
                            </span>
                          )}
                          <span className="ms-code-badge">{row.activityCode}</span>
                          <span className={statusBadgeClass(row.status)}>
                            {formatStatusLabel(row.status)}
                          </span>
                        </div>

                        <h3 className="ms-queue-title">{row.activityTitle}</h3>

                        <div className="ms-queue-meta">
                          <span className="ms-queue-learner-chip">
                            <span
                              className="ms-learner-chip-dot"
                              style={{ backgroundColor: row.studentAvatarColor || '#2563EB' }}
                              aria-hidden="true"
                            />
                            <span>{row.studentName}</span>
                          </span>
                          <span className="ms-icon-inline">
                            <Clock size={13} strokeWidth={2} aria-hidden="true" />
                            <span>{row.estimatedMinutes} min</span>
                          </span>
                          <span>{row.difficulty}</span>
                        </div>
                      </div>

                      <div className="ms-queue-actions">
                        {onStartSession && (
                          <button
                            type="button"
                            className="btn btn-primary ms-queue-start-btn"
                            onClick={() => onStartSession(row)}
                          >
                            <Play size={16} strokeWidth={2.2} aria-hidden="true" />
                            <span>Start</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className={`btn ms-queue-done-btn ${isDone ? 'ms-queue-done-btn--active' : ''}`}
                          aria-pressed={isDone}
                          onClick={() => handleToggleMarkDone(row)}
                        >
                          <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                          <span>{isDone ? 'Done' : 'Mark Done'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn ms-queue-learner-btn"
                          onClick={() => onOpenLearner(row.studentId)}
                        >
                          <UserIcon size={15} strokeWidth={2} aria-hidden="true" />
                          <span>Learner</span>
                        </button>
                      </div>
                    </article>
                  </SwipeableRow>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="ms-card ms-bento-col-5"
          aria-label="Learner Pulse"
          ref={pulseSectionRef}
        >
          <div className="ms-card-header">
            <div>
              <h2 className="ms-card-title">Learner Pulse</h2>
              <p className="ms-card-sub">1-tap mood check-ins, sensory setup &amp; stars</p>
            </div>
            <span className="ms-card-meta ms-tabular">
              {visibleStudents.length} {visibleStudents.length === 1 ? 'learner' : 'learners'}
            </span>
          </div>

          {visiblePulseSnapshots.length === 0 ? (
            <div className="ms-empty-box">
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.875rem' }}>
                No active learners assigned yet.
              </p>
              <button type="button" className="btn" onClick={onGoToLearners}>
                Manage learners
              </button>
            </div>
          ) : (
            <div className="ms-pulse-stack">
              {visiblePulseSnapshots.map(({ student, latestMood, moodInsights, tokenBoard }) => {
                const summary = summariesByStudentId[student.id];
                const audioOn = student.preferences.audioEnabled;
                return (
                  <article
                    key={student.id}
                    className={`ms-pulse-card ${moodInsights.recentFatigueAlert ? 'ms-pulse-card--watch' : ''}`}
                  >
                    <div className="ms-pulse-card-top">
                      <div className="ms-pulse-row-left">
                        <span
                          aria-hidden="true"
                          className="ms-pulse-avatar"
                          style={{
                            backgroundColor: student.avatarColor || 'var(--action)',
                            ...viewTransitionStyle(`learner-avatar-${student.id}`),
                          }}
                        >
                          {getInitials(student.displayName)}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="ms-pulse-name">{student.displayName}</div>
                          <div className="ms-pulse-stats ms-tabular">
                            <span
                              className={`ms-sensory-pill ${
                                audioOn ? 'ms-sensory-pill--audio' : 'ms-sensory-pill--visual'
                              }`}
                            >
                              {audioOn ? (
                                <Volume2 size={13} strokeWidth={2.2} aria-hidden="true" />
                              ) : (
                                <Eye size={13} strokeWidth={2.2} aria-hidden="true" />
                              )}
                              <span>{audioOn ? 'Audio' : 'Visual'}</span>
                            </span>
                            <span className="ms-pulse-metric">
                              <Star
                                size={14}
                                strokeWidth={2}
                                fill="currentColor"
                                style={{ color: '#D97706' }}
                                aria-hidden="true"
                              />
                              <span>{summary ? summary.totalStars : 0}</span>
                            </span>
                            <span className="ms-pulse-metric">
                              <Target size={14} strokeWidth={2} aria-hidden="true" />
                              <span>
                                {tokenBoard.tokensEarned}/{tokenBoard.targetTokens}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="ms-pulse-card-actions">
                        <button
                          type="button"
                          className="ms-pulse-note-btn"
                          aria-label={`Add note for ${student.displayName}`}
                          onClick={() => setQuickNoteModal({ open: true, studentId: student.id })}
                        >
                          <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
                          <span>Note</span>
                        </button>
                        <button
                          type="button"
                          className="ms-pulse-open-btn"
                          aria-label={`Open ${student.displayName} profile`}
                          onClick={() => onOpenLearner(student.id)}
                        >
                          <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Inline 1-tap Mood Check-in Selector */}
                    <div
                      className="ms-mood-strip"
                      role="group"
                      aria-label={`Mood check-in for ${student.displayName}`}
                    >
                      {MOOD_OPTIONS.map((opt) => {
                        const selected = latestMood?.mood === opt.mood;
                        return (
                          <button
                            key={opt.mood}
                            type="button"
                            className={`ms-mood-btn ms-mood-btn--${opt.mood.toLowerCase()} ${
                              selected ? 'ms-mood-btn--selected' : ''
                            }`}
                            aria-pressed={selected}
                            onClick={() =>
                              handleRecordMood(student.id, student.displayName, opt.mood)
                            }
                          >
                            <MoodOptionIcon mood={opt.mood} />
                            <span>{opt.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ROW 4: Combined Goal Momentum & Recent Sessions (12 cols, internal 5/7 split) */}
        <section
          className="ms-card ms-bento-col-12 ms-momentum-panel"
          aria-label="Goal momentum and recent sessions"
        >
          <div className="ms-momentum-left">
            <div className="ms-card-header">
              <div>
                <h2 className="ms-card-title">Learning sessions</h2>
                <p className="ms-card-sub">
                  {chartWindow === '7D' ? `${rangeStartLabel} – ${rangeEndLabel}` : 'Past 30 days'}
                </p>
              </div>
              <div className="ms-range-toggle" role="group" aria-label="Chart range">
                {(['7D', '30D'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`ms-range-btn ${chartWindow === w ? 'ms-range-btn--active' : ''}`}
                    aria-pressed={chartWindow === w}
                    onClick={() => setChartWindow(w)}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="ms-capsule-chart"
              style={{ gridTemplateColumns: `repeat(${chartBars.length}, minmax(0, 1fr))` }}
              role="img"
              aria-label={`Completed learning sessions: ${chartTotal} total`}
            >
              {chartBars.map((bar) => {
                const heightPct =
                  bar.count === 0 ? 0 : Math.max(16, Math.round((bar.count / maxBarCount) * 100));
                return (
                  <div key={bar.key} className="ms-capsule-col">
                    <span className="ms-capsule-val ms-tabular">
                      {bar.count > 0 ? bar.count : ''}
                    </span>
                    <div className="ms-capsule-track">
                      <div
                        className="ms-capsule-bar"
                        style={{ height: `${heightPct}%` }}
                        title={bar.tooltip}
                      />
                    </div>
                    <span className="ms-capsule-day">{bar.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="ms-chart-footer">
              <span>{chartWindow === '7D' ? 'Past 7 days' : 'Rolling 4-week view'}</span>
              <span className="ms-chart-total ms-tabular">
                {chartTotal} {chartTotal === 1 ? 'session' : 'sessions'}
              </span>
            </div>
          </div>

          <div className="ms-momentum-divider" aria-hidden="true" />

          <div className="ms-momentum-right">
            <div className="ms-card-header">
              <div>
                <h2 className="ms-card-title">Recent learner activity</h2>
                <p className="ms-card-sub">Grouped sessions &amp; support independence</p>
              </div>

              {students.length > 1 && learnerFilterId === 'ALL' && (
                <div className="ms-recent-tabs" role="group" aria-label="Filter recent activity">
                  <button
                    type="button"
                    className={`ms-recent-tab ${recentFilterId === 'ALL' ? 'ms-recent-tab--active' : ''}`}
                    aria-pressed={recentFilterId === 'ALL'}
                    onClick={() => setRecentFilterId('ALL')}
                  >
                    All
                  </button>
                  {students.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`ms-recent-tab ${recentFilterId === s.id ? 'ms-recent-tab--active' : ''}`}
                      aria-pressed={recentFilterId === s.id}
                      onClick={() => setRecentFilterId(s.id)}
                    >
                      {s.displayName.split(/\s+/)[0]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {groupedRecent.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
                No recent learner activity yet.
              </p>
            ) : (
              <ul className="ms-recent-grouped-list">
                {groupedRecent.map((grp) => {
                  const support = deriveSupportBadge(grp.latestAccuracy);
                  return (
                    <li key={grp.key}>
                      <button
                        type="button"
                        className="ms-recent-grouped-item"
                        onClick={() => onOpenLearner(grp.studentId)}
                      >
                        <div className="ms-recent-grouped-left">
                          <span
                            className="ms-recent-learner-badge"
                            style={{ backgroundColor: grp.studentAvatarColor || '#2563EB' }}
                            aria-hidden="true"
                          >
                            {getInitials(grp.studentName)}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="ms-recent-title-row">
                              <span className="ms-recent-activity-title">{grp.activityTitle}</span>
                              <span className={support.className}>{support.label}</span>
                            </div>
                            <div className="ms-recent-sub-row">
                              <span>{grp.studentName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatShortDateTime(grp.latestOccurredAt)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="ms-recent-grouped-right ms-tabular">
                          <div className="ms-recent-score">
                            {grp.scoreTrail.length > 1
                              ? grp.scoreTrail
                                  .slice(-3)
                                  .map((s) => `${s}%`)
                                  .join(' → ')
                              : `${grp.latestAccuracy}%`}
                          </div>
                          <div className="ms-recent-sub-score">
                            {grp.sessionCount > 1
                              ? `${grp.sessionCount} sessions`
                              : `${grp.latestCorrect}/${grp.latestTotal} correct`}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Tablet & Smartboard Floating Reachability Dock */}
        <nav className="ms-smartboard-dock pr-no-print" aria-label="Classroom quick actions">
          <button
            type="button"
            className="ms-dock-btn ms-dock-btn--primary"
            onClick={() =>
              onOpenAssignModal(
                learnerFilterId !== 'ALL'
                  ? learnerFilterId
                  : effectiveSelectedLearnerId || undefined,
              )
            }
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            <span>Assign</span>
          </button>
          <button
            type="button"
            className="ms-dock-btn"
            onClick={() =>
              setQuickNoteModal({
                open: true,
                studentId:
                  learnerFilterId !== 'ALL'
                    ? learnerFilterId
                    : effectiveSelectedLearnerId || undefined,
              })
            }
          >
            <StickyNote size={18} strokeWidth={2} aria-hidden="true" />
            <span>Quick Note</span>
          </button>
          {onOpenQuickEntry && (
            <button type="button" className="ms-dock-btn" onClick={onOpenQuickEntry}>
              <KeyRound size={18} strokeWidth={2} aria-hidden="true" />
              <span>Sign-In</span>
            </button>
          )}
          {onToggleCalmMode && (
            <button
              type="button"
              className={`ms-dock-btn ${classroomCalmMode ? 'ms-dock-btn--active' : ''}`}
              aria-label="Toggle Classroom Calm mode"
              aria-pressed={classroomCalmMode}
              onClick={onToggleCalmMode}
            >
              <Wind size={18} strokeWidth={2} aria-hidden="true" />
              <span>Calm</span>
            </button>
          )}
          <button type="button" className="ms-dock-btn" onClick={() => setBoardViewOpen(true)}>
            <Monitor size={18} strokeWidth={2} aria-hidden="true" />
            <span>Board View</span>
          </button>
        </nav>
      </div>

      {quickNoteModal.open && (
        <QuickNoteModal
          educatorName={user.fullName}
          students={students}
          recentActivity={recentActivity}
          initialStudentId={quickNoteModal.studentId}
          onClose={() => setQuickNoteModal({ open: false })}
        />
      )}

      {boardViewOpen && (
        <BoardViewOverlay
          selectedLearner={
            learnerFilterId !== 'ALL' ? (studentsById.get(learnerFilterId) ?? null) : null
          }
          queue={visiblePendingAssignments}
          studentsById={studentsById}
          classroomCalmMode={classroomCalmMode}
          onStartSession={onStartSession}
          onClose={() => setBoardViewOpen(false)}
        />
      )}
    </PullToRefresh>
  );
}
