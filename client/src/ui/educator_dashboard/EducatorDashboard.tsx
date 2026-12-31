import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  BatteryLow,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  MoreVertical,
  Pin,
  Play,
  Plus,
  Smile,
  Star,
  Trash2,
  User as UserIcon,
  Volume2,
  Wind,
} from 'lucide-react';
import type { User } from '@shared/models/user.model.js';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type {
  DashboardAssignmentItem,
  DashboardSummaryResponse,
} from '@shared/types/dashboard.types.js';
import { feedbackService, type LearnerMood } from '@service/feedback_service/index.js';
import { DashboardSkeleton, PullToRefresh, useToast } from '@ui/motion/index.js';
import { BoardViewOverlay } from './BoardViewOverlay.js';
import { LearnerAvatar } from './LearnerAvatar.js';
import {
  createCalendarReminder,
  loadCalendarReminders,
  REMINDER_IMPORTANCE_META,
  saveCalendarReminders,
  type CalendarReminder,
  type ReminderImportance,
} from './calendarReminders.js';

interface EducatorDashboardProps {
  user: User;
  data: DashboardSummaryResponse | null;
  isLoading: boolean;
  error: string | null;
  classroomCalmMode?: boolean;
  markedDoneIds?: Set<string>;
  onToggleMarkDone?: (item: DashboardAssignmentItem) => void;
  onToggleCalmMode?: () => void;
  onOpenWhiteboard?: () => void;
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

function formatTableDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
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
  if (mood === 'CALM') return <Wind size={13} strokeWidth={2.1} aria-hidden="true" />;
  if (mood === 'HAPPY') return <Smile size={13} strokeWidth={2.1} aria-hidden="true" />;
  return <BatteryLow size={13} strokeWidth={2.1} aria-hidden="true" />;
}

export function EducatorDashboard({
  user,
  data,
  isLoading,
  error,
  classroomCalmMode = false,
  markedDoneIds: controlledMarkedDoneIds,
  onToggleMarkDone: onControlledToggleMarkDone,
  onOpenWhiteboard,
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
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);
  const [learnerFilterId, setLearnerFilterId] = useState<string>('ALL');
  const [chartWindow, setChartWindow] = useState<'7D' | '30D'>('7D');
  const [tableSortBy, setTableSortBy] = useState<'assignedAt' | 'title'>('assignedAt');
  const [tableSortAsc, setTableSortAsc] = useState<boolean>(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [openRowMenuUp, setOpenRowMenuUp] = useState<boolean>(false);
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('');
  const [summariesByStudentId, setSummariesByStudentId] = useState<Record<string, RewardSummary>>(
    {},
  );
  const [moodVersion, setMoodVersion] = useState<number>(0);
  const [moodOverridesByStudentId, setMoodOverridesByStudentId] = useState<
    Record<string, LearnerMood>
  >({});
  const [localMarkedDoneIds, setLocalMarkedDoneIds] = useState<Set<string>>(() => new Set());
  const markedDoneIds = controlledMarkedDoneIds ?? localMarkedDoneIds;
  const [boardViewOpen, setBoardViewOpen] = useState<boolean>(false);
  const [reminders, setReminders] = useState<CalendarReminder[]>(() =>
    loadCalendarReminders(user.id),
  );
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);
  const [reminderFormOpen, setReminderFormOpen] = useState<boolean>(false);
  const [reminderTitle, setReminderTitle] = useState<string>('');
  const [reminderTime, setReminderTime] = useState<string>('');
  const [reminderImportance, setReminderImportance] = useState<ReminderImportance>('medium');

  const rowMenuRef = useRef<HTMLDivElement | null>(null);
  const { pushToast, pushUndoToast } = useToast();

  useEffect(() => {
    setReminders(loadCalendarReminders(user.id));
  }, [user.id]);

  const remindersByDateMap = useMemo(() => {
    const map = new Map<string, CalendarReminder[]>();
    for (const rem of reminders) {
      const existing = map.get(rem.dateKey) ?? [];
      existing.push(rem);
      map.set(rem.dateKey, existing);
    }
    return map;
  }, [reminders]);

  function handleAddReminder(e: FormEvent) {
    e.preventDefault();
    const trimmed = reminderTitle.trim();
    if (!trimmed) return;
    const nextReminder = createCalendarReminder({
      dateKey: selectedDayKey,
      title: trimmed,
      time: reminderTime,
      importance: reminderImportance,
    });
    const nextList = [...reminders, nextReminder];
    setReminders(nextList);
    saveCalendarReminders(user.id, nextList);
    setReminderTitle('');
    setReminderTime('');
    setReminderImportance('medium');
    setReminderFormOpen(false);
    pushToast({
      title: `Pinned reminder on ${formatShortDate(selectedDayKey)}`,
      tone: 'success',
    });
  }

  function handleDeleteReminder(id: string) {
    const nextList = reminders.filter((r) => r.id !== id);
    setReminders(nextList);
    saveCalendarReminders(user.id, nextList);
  }

  const studentIdsKey = useMemo(
    () => (data?.students ?? []).map((s) => s.id).join(','),
    [data?.students],
  );

  useEffect(() => {
    if (!data || data.students.length === 0) return;
    let active = true;
    const targetStudents = data.students;

    void feedbackService
      .fetchStudentSummaries(targetStudents.map((student) => student.id))
      .then((summaries) => {
        if (!active) return;
        setSummariesByStudentId((prev) => ({ ...prev, ...summaries }));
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
    if (!openRowMenuId) return;
    function handleOutsideClick(e: MouseEvent) {
      if (rowMenuRef.current && !rowMenuRef.current.contains(e.target as Node)) {
        setOpenRowMenuId(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenRowMenuId(null);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openRowMenuId]);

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

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells: Array<{ key: string; day: number; inMonth: boolean }> = [];
    for (let i = firstWeekday - 1; i >= 0; i -= 1) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ key: toLocalDateKey(d), day: d.getDate(), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(year, month, day);
      cells.push({ key: toLocalDateKey(d), day, inMonth: true });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const trailing = 7 - remainder;
      for (let day = 1; day <= trailing; day += 1) {
        const d = new Date(year, month + 1, day);
        cells.push({ key: toLocalDateKey(d), day, inMonth: false });
      }
    }
    return cells;
  }, [calendarMonth]);

  const learnerPulseSnapshots = useMemo(() => {
    void moodVersion;
    return (data?.students ?? []).map((student) => {
      const storedMood = feedbackService.getLatestMood(student.id);
      const optimisticMood = moodOverridesByStudentId[student.id];
      const latestMood = optimisticMood
        ? { studentId: student.id, mood: optimisticMood, recordedAt: new Date().toISOString() }
        : storedMood;
      const tokenBoard = feedbackService.getTokenBoard(student.id);
      return {
        student,
        latestMood,
        tokenBoard,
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

  const resolvedAssignments = assignments.map((item) =>
    markedDoneIds.has(item.id) ? { ...item, status: 'COMPLETED' as const } : item,
  );

  const visibleAssignments =
    learnerFilterId === 'ALL'
      ? resolvedAssignments
      : resolvedAssignments.filter((a) => a.studentId === learnerFilterId);

  const visiblePulseSnapshots =
    learnerFilterId === 'ALL'
      ? learnerPulseSnapshots
      : learnerPulseSnapshots.filter((p) => p.student.id === learnerFilterId);

  const sortedAssignments = [...visibleAssignments].sort((a, b) => {
    if (tableSortBy === 'assignedAt') {
      const aTime = Date.parse(a.assignedAt) || 0;
      const bTime = Date.parse(b.assignedAt) || 0;
      if (aTime !== bTime) {
        return tableSortAsc ? aTime - bTime : bTime - aTime;
      }
      return a.activityTitle.localeCompare(b.activityTitle);
    }
    const cmp = a.activityTitle.localeCompare(b.activityTitle);
    return tableSortAsc ? cmp : -cmp;
  });

  const pendingAssignments = resolvedAssignments.filter((item) => item.status !== 'COMPLETED');
  const completedAssignmentsCount = resolvedAssignments.filter(
    (item) => item.status === 'COMPLETED',
  ).length;

  const avgProgressPct =
    recentActivity.length > 0
      ? Math.round(
          recentActivity.reduce((sum, item) => sum + item.accuracy, 0) / recentActivity.length,
        )
      : resolvedAssignments.length > 0
        ? Math.round((completedAssignmentsCount / resolvedAssignments.length) * 100)
        : 0;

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

  const upcomingList =
    filteredDayAssignments.length > 0
      ? filteredDayAssignments
      : selectedDayKey === todayKey
        ? (learnerFilterId === 'ALL'
            ? pendingAssignments
            : pendingAssignments.filter((a) => a.studentId === learnerFilterId)
          ).slice(0, 3)
        : [];

  const audioReadyCount = students.filter((s) => s.preferences.audioEnabled).length;
  const visualOnlyCount = students.length - audioReadyCount;

  // Chart data (7D paired completed + assigned bars, 30D weekly buckets)
  const chartBars =
    chartWindow === '7D'
      ? dailySessions.days.map((d) => {
          const assignedOnDay = (assignmentDateMap.get(d.date) ?? []).length;
          return {
            key: d.date,
            label: d.dayLabel.slice(0, 1),
            fullLabel: d.dayLabel,
            completed: d.completedCount,
            assigned: assignedOnDay,
            tooltip: `${d.fullDateLabel}: ${d.completedCount} completed, ${assignedOnDay} assigned`,
          };
        })
      : (() => {
          const buckets = [
            { key: 'w1', label: 'W1', fullLabel: 'Week 1', completed: 0, assigned: 0 },
            { key: 'w2', label: 'W2', fullLabel: 'Week 2', completed: 0, assigned: 0 },
            { key: 'w3', label: 'W3', fullLabel: 'Week 3', completed: 0, assigned: 0 },
            {
              key: 'w4',
              label: 'W4',
              fullLabel: 'This Week',
              completed: dailySessions.totalCompleted,
              assigned: resolvedAssignments.length,
            },
          ];
          const nowMs = today.getTime();
          for (const item of recentActivity) {
            if (item.status !== 'COMPLETED') continue;
            const daysAgo = Math.floor((nowMs - Date.parse(item.occurredAt)) / 86_400_000);
            if (daysAgo >= 7 && daysAgo < 14) buckets[2].completed += 1;
            else if (daysAgo >= 14 && daysAgo < 21) buckets[1].completed += 1;
            else if (daysAgo >= 21 && daysAgo < 30) buckets[0].completed += 1;
          }
          return buckets.map((b) => ({
            ...b,
            tooltip: `${b.fullLabel}: ${b.completed} completed`,
          }));
        })();

  const maxBarValue = Math.max(4, ...chartBars.map((b) => Math.max(b.completed, b.assigned)));
  const yTicks = [maxBarValue, Math.round(maxBarValue * 0.66), Math.round(maxBarValue * 0.33)];
  const rangeStartLabel = dailySessions.days[0]?.fullDateLabel ?? dailySessions.startDate;
  const rangeEndLabel =
    dailySessions.days[dailySessions.days.length - 1]?.fullDateLabel ?? dailySessions.endDate;

  const pendingByStudent = new Map<string, number>();
  for (const asg of pendingAssignments) {
    pendingByStudent.set(asg.studentId, (pendingByStudent.get(asg.studentId) ?? 0) + 1);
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
    if (onControlledToggleMarkDone) {
      onControlledToggleMarkDone(item);
      return;
    }
    const isCurrentlyDone = markedDoneIds.has(item.id) || item.status === 'COMPLETED';
    if (isCurrentlyDone && !markedDoneIds.has(item.id)) return;

    const nextDone = !markedDoneIds.has(item.id);
    setLocalMarkedDoneIds((prev) => {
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
          setLocalMarkedDoneIds((prev) => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
        },
      });
    }
  }

  return (
    <PullToRefresh onRefresh={onRetry}>
      <div className="ms-ref-dashboard ms-handoff-reveal">
        {error && (
          <div
            role="alert"
            className="ms-alert-error ms-ref-col-12"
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

        {/* ROW 1: Progress Gradient Banner + Educator Profile Summary */}
        <section className="ms-ref-banner ms-ref-col-8" aria-label="Weekly activity summary">
          <div className="ms-ref-banner-badge" aria-hidden="true">
            <img src="/assets/mindspark-logo-icon.svg" alt="" className="ms-ref-banner-logo" />
          </div>
          <div className="ms-ref-banner-copy">
            <h2 className="ms-ref-banner-title">
              Your learners&apos; average progress is{' '}
              <span className="ms-ref-banner-highlight ms-tabular">{avgProgressPct}%</span>.
            </h2>
            <p className="ms-ref-banner-sub">
              <span>{weeklyHeadline}</span>
              <span className="ms-ref-dot" aria-hidden="true">
                ·
              </span>
              <span>{weeklySubline}</span>
            </p>
          </div>
          <div className="ms-ref-banner-actions">
            <button
              type="button"
              className="ms-ref-banner-btn"
              onClick={() =>
                onOpenAssignModal(
                  learnerFilterId !== 'ALL'
                    ? learnerFilterId
                    : effectiveSelectedLearnerId || undefined,
                )
              }
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              <span>Assign activity</span>
            </button>
          </div>
        </section>

        <section className="ms-ref-profile-card ms-ref-col-4" aria-label="Educator overview">
          <div className="ms-ref-profile-avatar-ring" aria-hidden="true">
            <div className="ms-ref-profile-avatar">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" className="ms-ref-profile-img" />
              ) : (
                <span>{getInitials(user.fullName)}</span>
              )}
            </div>
          </div>
          <div className="ms-ref-profile-body">
            <div className="ms-ref-profile-name">{user.fullName}</div>
            <div className="ms-ref-profile-email">{user.email}</div>
            <div className="ms-ref-profile-stats ms-tabular">
              <span>
                Learners: <strong>{students.length}</strong>
              </span>
              {user.role === 'ADMIN' && (
                <span>
                  Educators: <strong>{data?.educatorsCount ?? 0}</strong>
                </span>
              )}
              <span>
                Pending: <strong>{pendingAssignments.length}</strong>
              </span>
            </div>
          </div>
        </section>

        {/* ROW 2: Learning Sessions Chart + Learner Pulse + Month Calendar */}
        <section
          className="ms-ref-card ms-ref-sessions-card ms-ref-col-4"
          aria-label="Learning sessions"
        >
          <div className="ms-ref-card-head">
            <h2 className="ms-ref-card-title">Learning sessions</h2>
          </div>

          <div className="ms-ref-range-nav">
            <button
              type="button"
              className="ms-ref-icon-chevron"
              aria-label="Previous range"
              onClick={() => setChartWindow((w) => (w === '7D' ? '30D' : '7D'))}
            >
              <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
            </button>
            <span className="ms-ref-range-label ms-tabular">
              {chartWindow === '7D' ? `${rangeStartLabel} – ${rangeEndLabel}` : 'Past 30 days'}
            </span>
            <button
              type="button"
              className="ms-ref-icon-chevron"
              aria-label="Next range"
              onClick={() => setChartWindow((w) => (w === '7D' ? '30D' : '7D'))}
            >
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div
            className="ms-ref-chart-wrap"
            role="img"
            aria-label={`Completed learning sessions: ${dailySessions.totalCompleted} total`}
          >
            <div className="ms-ref-chart-yaxis ms-tabular" aria-hidden="true">
              {yTicks.map((t, i) => (
                <span key={`${t}-${i}`}>{t}</span>
              ))}
            </div>
            <div
              className="ms-ref-chart-bars"
              style={{ gridTemplateColumns: `repeat(${chartBars.length}, minmax(0, 1fr))` }}
            >
              {chartBars.map((bar) => {
                const completedPct =
                  bar.completed === 0
                    ? 0
                    : Math.max(14, Math.round((bar.completed / maxBarValue) * 100));
                const assignedPct =
                  bar.assigned === 0
                    ? 0
                    : Math.max(14, Math.round((bar.assigned / maxBarValue) * 100));
                return (
                  <div key={bar.key} className="ms-ref-bar-col" title={bar.tooltip}>
                    <div className="ms-ref-bar-pair">
                      <div
                        className="ms-ref-bar ms-ref-bar--emerald"
                        style={{ height: `${completedPct}%` }}
                      />
                      <div
                        className="ms-ref-bar ms-ref-bar--blue"
                        style={{ height: `${assignedPct}%` }}
                      />
                    </div>
                    <span className="ms-ref-bar-day">{bar.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ms-ref-chart-summary ms-tabular">
            <div>
              <span className="ms-ref-stat-label">Total</span>
              <strong className="ms-ref-stat-val">
                {dailySessions.totalCompleted}{' '}
                {dailySessions.totalCompleted === 1 ? 'sess' : 'sess'}
              </strong>
            </div>
            <div>
              <span className="ms-ref-stat-label ms-ref-stat-label--emerald">Audio</span>
              <strong className="ms-ref-stat-val">{audioReadyCount}</strong>
            </div>
            <div>
              <span className="ms-ref-stat-label ms-ref-stat-label--blue">Visual</span>
              <strong className="ms-ref-stat-val">{visualOnlyCount}</strong>
            </div>
          </div>
        </section>

        <section className="ms-ref-card ms-ref-pulse-card ms-ref-col-4" aria-label="Learner Pulse">
          <div className="ms-ref-card-head">
            <h2 className="ms-ref-card-title">Learner Pulse</h2>
            <button type="button" className="ms-ref-pill-link" onClick={onGoToLearners}>
              View all
            </button>
          </div>

          {visiblePulseSnapshots.length === 0 ? (
            <div className="ms-ref-empty-inline">
              <p>No active learners assigned yet.</p>
              <button type="button" className="btn" onClick={onGoToLearners}>
                Manage learners
              </button>
            </div>
          ) : (
            <div className="ms-ref-group-list">
              {visiblePulseSnapshots.map(({ student, latestMood }) => {
                const summary = summariesByStudentId[student.id];
                const audioOn = student.preferences.audioEnabled;
                const pendingCount = pendingByStudent.get(student.id) ?? 0;
                const badgeCount = pendingCount > 0 ? pendingCount : (summary?.totalStars ?? 0);

                return (
                  <article key={student.id} className="ms-ref-group-item">
                    <button
                      type="button"
                      className="ms-ref-group-avatar"
                      aria-label={`Open ${student.displayName} profile`}
                      onClick={() => onOpenLearner(student.id)}
                    >
                      <LearnerAvatar
                        studentId={student.id}
                        displayName={student.displayName}
                        avatarColor={student.avatarColor}
                        avatarPreset={student.avatarEmoji}
                        size={44}
                        shape="rounded"
                      />
                    </button>

                    <div className="ms-ref-group-mid">
                      <div className="ms-ref-group-top-row">
                        <button
                          type="button"
                          className="ms-ref-group-name"
                          onClick={() => onOpenLearner(student.id)}
                        >
                          {student.displayName}
                        </button>
                        <span className="ms-ref-group-sensory">
                          {audioOn ? (
                            <Volume2 size={12} strokeWidth={2.2} aria-hidden="true" />
                          ) : (
                            <Eye size={12} strokeWidth={2.2} aria-hidden="true" />
                          )}
                          <span>{audioOn ? 'Audio' : 'Visual'}</span>
                        </span>
                      </div>

                      <div
                        className="ms-ref-mood-inline"
                        role="group"
                        aria-label={`Mood check-in for ${student.displayName}`}
                      >
                        {MOOD_OPTIONS.map((opt) => {
                          const selected = latestMood?.mood === opt.mood;
                          return (
                            <button
                              key={opt.mood}
                              type="button"
                              className={`ms-ref-mood-chip ${selected ? 'ms-ref-mood-chip--selected' : ''}`}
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
                    </div>

                    <div className="ms-ref-group-right">
                      {badgeCount > 0 ? (
                        <span
                          className="ms-ref-count-badge ms-tabular"
                          title={
                            pendingCount > 0
                              ? `${pendingCount} pending`
                              : `${summary?.totalStars ?? 0} stars`
                          }
                        >
                          {badgeCount}
                        </span>
                      ) : (
                        <span className="ms-ref-star-muted ms-tabular" aria-label="0 stars">
                          <Star size={13} strokeWidth={2} aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="ms-ref-card ms-ref-cal-card ms-ref-col-4"
          aria-label="Assignment calendar"
        >
          <div className="ms-ref-cal-head">
            <button
              type="button"
              className="ms-ref-icon-chevron"
              aria-label="Previous month"
              onClick={() =>
                setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
              }
            >
              <ChevronLeft size={17} strokeWidth={2} aria-hidden="true" />
            </button>
            <h2 className="ms-ref-cal-month">
              {calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h2>
            <button
              type="button"
              className="ms-ref-icon-chevron"
              aria-label="Next month"
              onClick={() =>
                setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
              }
            >
              <ChevronRight size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className="ms-ref-cal-grid" role="grid" aria-label="Assignment calendar">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
              <div key={`${wd}-${idx}`} className="ms-ref-cal-weekday">
                {wd}
              </div>
            ))}
            {calendarCells.map((cell) => {
              const dayAssignments = assignmentDateMap.get(cell.key) ?? [];
              const dayReminders = remindersByDateMap.get(cell.key) ?? [];
              const hasAssignments = dayAssignments.length > 0;
              const hasReminders = dayReminders.length > 0;
              const isSelected = cell.key === selectedDayKey;
              const isHovered = hoveredDayKey === cell.key && (hasAssignments || hasReminders);
              const reminderColors = Array.from(new Set(dayReminders.map((r) => r.importance)));
              const tooltipParts: string[] = [];
              if (hasReminders) {
                tooltipParts.push(
                  `${dayReminders.length} ${dayReminders.length === 1 ? 'reminder' : 'reminders'}`,
                );
              }
              if (hasAssignments) {
                tooltipParts.push(
                  `${dayAssignments.length} ${dayAssignments.length === 1 ? 'assignment' : 'assignments'}`,
                );
              }
              const ariaSummary =
                tooltipParts.length > 0 ? tooltipParts.join(', ') : 'no assignments';

              return (
                <div
                  key={cell.key}
                  className="ms-ref-cal-cell"
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') {
                      setHoveredDayKey(cell.key);
                    }
                  }}
                  onPointerLeave={() => {
                    setHoveredDayKey((prev) => (prev === cell.key ? null : prev));
                  }}
                >
                  <button
                    type="button"
                    className={`ms-ref-cal-day ${!cell.inMonth ? 'ms-ref-cal-day--muted' : ''} ${
                      isSelected ? 'ms-ref-cal-day--selected' : ''
                    }`}
                    aria-pressed={isSelected}
                    aria-label={`${cell.day} (${ariaSummary})`}
                    onFocus={() => setHoveredDayKey(cell.key)}
                    onBlur={() => setHoveredDayKey((prev) => (prev === cell.key ? null : prev))}
                    onClick={() => {
                      setSelectedDayKey(cell.key);
                      if (!cell.inMonth) {
                        const d = parseDateKey(cell.key);
                        setCalendarMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                      }
                    }}
                  >
                    <span className="ms-tabular">{cell.day}</span>
                    {(hasReminders || (hasAssignments && !isSelected)) && (
                      <span className="ms-ref-cal-dots" aria-hidden="true">
                        {reminderColors.map((imp) => (
                          <span
                            key={imp}
                            className="ms-ref-cal-dot"
                            style={{
                              backgroundColor: isSelected
                                ? '#FFFFFF'
                                : REMINDER_IMPORTANCE_META[imp].color,
                            }}
                          />
                        ))}
                        {hasAssignments && !isSelected && (
                          <span className="ms-ref-cal-dot ms-ref-cal-dot--assignment" />
                        )}
                      </span>
                    )}
                  </button>

                  {isHovered && (
                    <div className="ms-ref-cal-tooltip" role="tooltip">
                      <div className="ms-ref-cal-tooltip-date">{formatShortDate(cell.key)}</div>
                      {dayReminders.map((rem) => (
                        <div key={rem.id} className="ms-ref-cal-tooltip-item">
                          <span
                            className="ms-ref-cal-tooltip-dot"
                            style={{
                              backgroundColor: REMINDER_IMPORTANCE_META[rem.importance].color,
                            }}
                            aria-hidden="true"
                          />
                          <span className="ms-ref-cal-tooltip-text">
                            {rem.time ? `${rem.time} ` : ''}
                            {rem.title}
                          </span>
                        </div>
                      ))}
                      {dayAssignments.slice(0, 3).map((asg) => (
                        <div key={asg.id} className="ms-ref-cal-tooltip-item">
                          <span
                            className="ms-ref-cal-tooltip-dot"
                            style={{ backgroundColor: 'var(--action)' }}
                            aria-hidden="true"
                          />
                          <span className="ms-ref-cal-tooltip-text">
                            {asg.activityTitle} ({asg.studentName})
                          </span>
                        </div>
                      ))}
                      {dayAssignments.length > 3 && (
                        <div className="ms-ref-cal-tooltip-more">
                          +{dayAssignments.length - 3} more
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="ms-ref-cal-legend" aria-label="Calendar pin legend">
            {(['low', 'medium', 'high'] as const).map((imp) => (
              <span key={imp} className="ms-ref-cal-legend-item">
                <span
                  className="ms-ref-cal-legend-dot"
                  style={{ backgroundColor: REMINDER_IMPORTANCE_META[imp].color }}
                  aria-hidden="true"
                />
                <span>{REMINDER_IMPORTANCE_META[imp].label}</span>
              </span>
            ))}
          </div>
        </section>

        {/* ROW 3: Assigned Activities Table + Upcoming Sessions */}
        <section
          className="ms-ref-card ms-ref-table-card ms-ref-col-8"
          aria-label="Assigned activities"
        >
          <div className="ms-ref-card-head">
            <h2 className="ms-ref-card-title">Assigned activities</h2>
            <div className="ms-ref-table-head-actions">
              {assignments.length > 0 && students.length > 0 ? (
                <select
                  aria-label="Filter agenda by learner"
                  className="ms-ref-learner-select"
                  value={learnerFilterId}
                  onChange={(e) => setLearnerFilterId(e.target.value)}
                >
                  <option value="ALL">All learners</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Select learner"
                  className="ms-ref-learner-select"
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
                className="ms-ref-pill-link"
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
          </div>

          {sortedAssignments.length === 0 ? (
            <div className="ms-ref-empty-inline">
              <p style={{ margin: 0, fontWeight: 700, color: 'var(--ink)' }}>
                No activities assigned yet
              </p>
              <p style={{ margin: '4px 0 12px', color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
                Assign an activity to a learner to populate their classroom queue.
              </p>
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
            <>
              <div
                className="ms-ref-mobile-sort"
                role="group"
                aria-label="Sort assigned activities"
              >
                <button
                  type="button"
                  className={`ms-ref-mobile-sort-btn ${tableSortBy === 'title' ? 'ms-ref-mobile-sort-btn--active' : ''}`}
                  aria-pressed={tableSortBy === 'title'}
                  onClick={() => {
                    if (tableSortBy === 'title') {
                      setTableSortAsc((prev) => !prev);
                    } else {
                      setTableSortBy('title');
                      setTableSortAsc(true);
                    }
                  }}
                >
                  <ArrowUpDown size={13} strokeWidth={2} aria-hidden="true" />
                  <span>Sort: Activity name</span>
                </button>
                <button
                  type="button"
                  className={`ms-ref-mobile-sort-btn ${tableSortBy === 'assignedAt' ? 'ms-ref-mobile-sort-btn--active' : ''}`}
                  aria-pressed={tableSortBy === 'assignedAt'}
                  onClick={() => {
                    if (tableSortBy === 'assignedAt') {
                      setTableSortAsc((prev) => !prev);
                    } else {
                      setTableSortBy('assignedAt');
                      setTableSortAsc(false);
                    }
                  }}
                >
                  <ArrowUpDown size={13} strokeWidth={2} aria-hidden="true" />
                  <span>Sort: Assigned</span>
                </button>
              </div>
              <div className="ms-ref-table-scroll">
                <table className="ms-ref-table">
                  <thead>
                    <tr>
                      <th>
                        <button
                          type="button"
                          className="ms-ref-sort-btn"
                          onClick={() => {
                            if (tableSortBy === 'title') {
                              setTableSortAsc((prev) => !prev);
                            } else {
                              setTableSortBy('title');
                              setTableSortAsc(true);
                            }
                          }}
                        >
                          <ArrowUpDown size={13} strokeWidth={2} aria-hidden="true" />
                          <span>Activity name</span>
                        </button>
                      </th>
                      <th>
                        <button
                          type="button"
                          className="ms-ref-sort-btn"
                          onClick={() => {
                            if (tableSortBy === 'assignedAt') {
                              setTableSortAsc((prev) => !prev);
                            } else {
                              setTableSortBy('assignedAt');
                              setTableSortAsc(false);
                            }
                          }}
                        >
                          <ArrowUpDown size={13} strokeWidth={2} aria-hidden="true" />
                          <span>Assigned</span>
                        </button>
                      </th>
                      <th>Learner</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedAssignments.map((row) => {
                      const isDone = row.status === 'COMPLETED';
                      const isMenuOpen = openRowMenuId === row.id;
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="ms-ref-table-activity">
                              <span className="ms-ref-table-link-icon" aria-hidden="true">
                                <BookOpen size={15} strokeWidth={2} />
                              </span>
                              <div className="ms-ref-table-title-wrap">
                                <span className="ms-ref-table-title">{row.activityTitle}</span>
                                <span className="ms-ref-table-meta ms-tabular">
                                  {row.activityCode} · {row.estimatedMinutes} min · {row.difficulty}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="ms-ref-table-date ms-tabular">
                            {formatTableDate(row.assignedAt)}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="ms-ref-table-learner"
                              onClick={() => onOpenLearner(row.studentId)}
                            >
                              <LearnerAvatar
                                studentId={row.studentId}
                                displayName={row.studentName}
                                avatarColor={row.studentAvatarColor}
                                avatarPreset={row.studentAvatarEmoji}
                                size={30}
                                shape="circle"
                              />
                              <span>{row.studentName}</span>
                            </button>
                          </td>
                          <td>
                            <span
                              className={`ms-ref-status-pill ${
                                isDone
                                  ? 'ms-ref-status-pill--completed'
                                  : row.status === 'INCOMPLETE'
                                    ? 'ms-ref-status-pill--warning'
                                    : 'ms-ref-status-pill--active'
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 size={14} strokeWidth={2.2} aria-hidden="true" />
                              ) : row.status === 'INCOMPLETE' ? (
                                <AlertCircle size={14} strokeWidth={2.2} aria-hidden="true" />
                              ) : (
                                <Play size={13} strokeWidth={2.2} aria-hidden="true" />
                              )}
                              <span>{formatStatusLabel(row.status)}</span>
                            </span>
                          </td>
                          <td className="ms-ref-table-action-cell">
                            <div
                              className="ms-ref-row-menu-wrap"
                              ref={isMenuOpen ? rowMenuRef : undefined}
                            >
                              <button
                                type="button"
                                className="ms-ref-kebab-btn"
                                aria-label={`Actions for ${row.activityTitle}`}
                                aria-expanded={isMenuOpen}
                                aria-haspopup="menu"
                                onClick={(e) => {
                                  const btn = e.currentTarget;
                                  const container = btn.closest('.ms-ref-table-scroll');
                                  if (container) {
                                    const btnRect = btn.getBoundingClientRect();
                                    const boxRect = container.getBoundingClientRect();
                                    setOpenRowMenuUp(boxRect.bottom - btnRect.bottom < 140);
                                  } else {
                                    setOpenRowMenuUp(false);
                                  }
                                  setOpenRowMenuId((prev) => (prev === row.id ? null : row.id));
                                }}
                              >
                                <MoreVertical size={17} strokeWidth={2} aria-hidden="true" />
                              </button>
                              {isMenuOpen && (
                                <div
                                  className={`ms-ref-row-popover ${openRowMenuUp ? 'ms-ref-row-popover--up' : ''}`.trim()}
                                  role="menu"
                                >
                                  {onStartSession && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="ms-ref-row-popover-item"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        onStartSession(row);
                                      }}
                                    >
                                      <Play size={14} strokeWidth={2.2} aria-hidden="true" />
                                      <span>Start session</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ms-ref-row-popover-item"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      handleToggleMarkDone(row);
                                    }}
                                  >
                                    <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                                    <span>{isDone ? 'Completed' : 'Mark Done'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="ms-ref-row-popover-item"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      onOpenLearner(row.studentId);
                                    }}
                                  >
                                    <UserIcon size={14} strokeWidth={2} aria-hidden="true" />
                                    <span>Open learner</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <section
          className="ms-ref-card ms-ref-upcoming-card ms-ref-col-4"
          aria-label="Upcoming sessions"
        >
          <div className="ms-ref-card-head">
            <h2 className="ms-ref-card-title">Agenda · {formatShortDate(selectedDayKey)}</h2>
            <button
              type="button"
              className="ms-ref-pill-link"
              onClick={() =>
                onOpenAssignModal(
                  learnerFilterId !== 'ALL'
                    ? learnerFilterId
                    : effectiveSelectedLearnerId || undefined,
                )
              }
            >
              Schedule
            </button>
          </div>

          {upcomingList.length === 0 ? (
            <p className="ms-ref-upcoming-empty">
              No sessions scheduled for {formatShortDate(selectedDayKey)}.
            </p>
          ) : (
            <div className="ms-ref-upcoming-list">
              {upcomingList.slice(0, 3).map((item) => (
                <article key={item.id} className="ms-ref-upcoming-item">
                  <div className="ms-ref-time-chip ms-tabular">
                    {formatShortTime(item.assignedAt)}
                  </div>
                  <div className="ms-ref-upcoming-mid">
                    <div className="ms-ref-upcoming-title">{item.activityTitle}</div>
                    <div className="ms-ref-upcoming-sub">
                      <span>{item.studentName}</span>
                      {(item.studentAudioCuesRequired ||
                        students.find((s) => s.id === item.studentId)?.audioCuesRequired) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className="ms-icon-inline"
                            style={{ color: '#1D4ED8', fontWeight: 700 }}
                          >
                            <Volume2 size={11} strokeWidth={2.2} aria-hidden="true" />
                            <span>Audio Required</span>
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="ms-icon-inline">
                        <Clock size={11} strokeWidth={2} aria-hidden="true" />
                        <span>{item.estimatedMinutes}m</span>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ms-ref-upcoming-go"
                    aria-label={
                      onStartSession
                        ? `Start ${item.activityTitle} for ${item.studentName}`
                        : `Open ${item.studentName}`
                    }
                    onClick={() =>
                      onStartSession ? onStartSession(item) : onOpenLearner(item.studentId)
                    }
                  >
                    <Play size={14} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          )}

          {/* Divider separating scheduled learner sessions from educator reminders */}
          <hr className="ms-ref-agenda-divider" />

          <div className="ms-ref-reminders-section">
            <div className="ms-ref-card-head">
              <h3 className="ms-ref-reminders-heading">
                <Pin size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Reminders</span>
              </h3>
              <button
                type="button"
                className="ms-ref-pill-link"
                aria-expanded={reminderFormOpen}
                onClick={() => setReminderFormOpen((prev) => !prev)}
              >
                {reminderFormOpen ? 'Cancel' : '+ Reminder'}
              </button>
            </div>

            {reminderFormOpen && (
              <form className="ms-ref-reminder-form" onSubmit={handleAddReminder}>
                <input
                  type="text"
                  className="ms-ref-reminder-input"
                  aria-label="Reminder title"
                  placeholder="Add a reminder for this day..."
                  value={reminderTitle}
                  onChange={(e) => setReminderTitle(e.target.value)}
                  required
                />
                <div className="ms-ref-reminder-row">
                  <input
                    type="time"
                    className="ms-ref-reminder-time"
                    aria-label="Reminder time (optional)"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                  />
                  <div
                    className="ms-ref-importance-group"
                    role="group"
                    aria-label="Reminder importance"
                  >
                    {(['low', 'medium', 'high'] as const).map((imp) => {
                      const meta = REMINDER_IMPORTANCE_META[imp];
                      const active = reminderImportance === imp;
                      return (
                        <button
                          key={imp}
                          type="button"
                          className={`ms-ref-importance-pill ${
                            active ? 'ms-ref-importance-pill--active' : ''
                          }`}
                          aria-pressed={active}
                          style={
                            active
                              ? {
                                  backgroundColor: meta.softBg,
                                  borderColor: meta.color,
                                  color: '#172033',
                                }
                              : undefined
                          }
                          onClick={() => setReminderImportance(imp)}
                        >
                          <span
                            className="ms-ref-importance-dot"
                            style={{ backgroundColor: meta.color }}
                            aria-hidden="true"
                          />
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button type="submit" className="ms-ref-reminder-submit">
                  Pin to {formatShortDate(selectedDayKey)}
                </button>
              </form>
            )}

            {(() => {
              const dayReminders = remindersByDateMap.get(selectedDayKey) ?? [];
              if (dayReminders.length === 0) {
                return (
                  <p className="ms-ref-upcoming-empty">
                    No reminders pinned for {formatShortDate(selectedDayKey)}.
                  </p>
                );
              }
              return (
                <ul className="ms-ref-reminder-list">
                  {dayReminders.map((rem) => {
                    const meta = REMINDER_IMPORTANCE_META[rem.importance];
                    return (
                      <li
                        key={rem.id}
                        className="ms-ref-reminder-item"
                        style={{
                          backgroundColor: meta.softBg,
                          borderColor: meta.border,
                        }}
                      >
                        <span
                          className="ms-ref-reminder-pin-dot"
                          style={{ backgroundColor: meta.color }}
                          aria-label={`${meta.label} importance`}
                        />
                        <div className="ms-ref-reminder-body">
                          <div className="ms-ref-reminder-title">{rem.title}</div>
                          {rem.time && (
                            <div className="ms-ref-reminder-meta ms-tabular">{rem.time}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="ms-ref-reminder-del"
                          aria-label={`Delete reminder ${rem.title}`}
                          onClick={() => handleDeleteReminder(rem.id)}
                        >
                          <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              );
            })()}
          </div>
        </section>
      </div>

      {boardViewOpen && (
        <BoardViewOverlay
          selectedLearner={
            learnerFilterId !== 'ALL' ? (studentsById.get(learnerFilterId) ?? null) : null
          }
          queue={pendingAssignments}
          studentsById={studentsById}
          classroomCalmMode={classroomCalmMode}
          onStartSession={onStartSession}
          onOpenWhiteboard={onOpenWhiteboard}
          onClose={() => setBoardViewOpen(false)}
        />
      )}
    </PullToRefresh>
  );
}
