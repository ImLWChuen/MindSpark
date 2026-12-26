import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryLow,
  ChevronLeft,
  ChevronRight,
  Play,
  Smile,
  Star,
  Target,
  Wind,
} from 'lucide-react';
import type { User } from '@shared/models/user.model.js';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type {
  DashboardAssignmentItem,
  DashboardSummaryResponse,
} from '@shared/types/dashboard.types.js';
import { feedbackService } from '@service/feedback_service/index.js';
import {
  DashboardSkeleton,
  PullToRefresh,
  SwipeableRow,
  viewTransitionStyle,
} from '@ui/motion/index.js';

interface EducatorDashboardProps {
  user: User;
  data: DashboardSummaryResponse | null;
  isLoading: boolean;
  error: string | null;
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

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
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

function getPulseBadge(
  mood: 'HAPPY' | 'CALM' | 'TIRED' | undefined,
  needsBreak: boolean,
): {
  label: string;
  kind: 'break' | 'happy' | 'calm' | 'tired' | 'none';
  bg: string;
  color: string;
} {
  if (needsBreak) {
    return { label: 'Needs Break', kind: 'break', bg: '#FEE2E2', color: '#B91C1C' };
  }
  if (mood === 'HAPPY') {
    return { label: 'Happy', kind: 'happy', bg: '#DCFCE7', color: '#166534' };
  }
  if (mood === 'CALM') {
    return { label: 'Calm', kind: 'calm', bg: '#DBEAFE', color: '#1E40AF' };
  }
  if (mood === 'TIRED') {
    return { label: 'Tired', kind: 'tired', bg: '#FEF3C7', color: '#92400E' };
  }
  return { label: 'No check-in', kind: 'none', bg: '#F1F5F9', color: '#64748B' };
}

function PulseIcon({ kind }: { kind: 'break' | 'happy' | 'calm' | 'tired' | 'none' }) {
  if (kind === 'break') return <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />;
  if (kind === 'happy') return <Smile size={13} strokeWidth={2.2} aria-hidden="true" />;
  if (kind === 'calm') return <Wind size={13} strokeWidth={2.2} aria-hidden="true" />;
  if (kind === 'tired') return <BatteryLow size={13} strokeWidth={2.2} aria-hidden="true" />;
  return null;
}

export function EducatorDashboard({
  user,
  data,
  isLoading,
  error,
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
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('');
  const [summariesByStudentId, setSummariesByStudentId] = useState<Record<string, RewardSummary>>(
    {},
  );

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
  const maxDailyCount = Math.max(1, ...dailySessions.days.map((d) => d.completedCount));
  const rangeStartLabel = dailySessions.days[0]?.fullDateLabel ?? dailySessions.startDate;
  const rangeEndLabel =
    dailySessions.days[dailySessions.days.length - 1]?.fullDateLabel ?? dailySessions.endDate;

  const activityWord = weeklySummary.completedActivitiesCount === 1 ? 'activity' : 'activities';
  const pendingAssignments = assignments.filter((item) => item.status !== 'COMPLETED');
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

  return (
    <PullToRefresh onRefresh={onRetry}>
      <div className="ms-dash-grid ms-handoff-reveal">
        {error && (
          <div
            role="alert"
            className="ms-alert-error"
            style={{
              gridColumn: '1 / -1',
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

        {/* Row 1 Left: Shallow weekly activity banner */}
        <section className="ms-banner-card" aria-label="Weekly activity summary">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
            <img
              src="/assets/educator-tablet-session.jpg"
              alt=""
              aria-hidden="true"
              className="ms-banner-media"
            />
            <div style={{ minWidth: 0 }}>
              <h2 className="ms-banner-title">{weeklyHeadline}</h2>
              <p className="ms-banner-sub">{weeklySubline}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flexShrink: 0 }}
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
        </section>

        {/* Row 1 Right: Educator profile summary aligned with banner */}
        <section className="ms-card ms-profile-summary-card" aria-label="Educator profile">
          <span className="ms-avatar-card" aria-hidden="true">
            {getInitials(user.fullName)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: '1rem', overflowWrap: 'anywhere' }}>
              {user.fullName}
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
              {user.role === 'ADMIN' ? 'Centre Administrator' : 'PPDK Educator'}
            </div>
            <div
              style={{
                fontSize: '0.75rem',
                color: 'var(--ink-muted)',
                marginTop: '4px',
                overflowWrap: 'anywhere',
              }}
            >
              {user.email}
            </div>
          </div>
        </section>

        {/* Row 2 Left: 40:60 Learning sessions + Clean Recent learner activity */}
        <div className="ms-row2-pair">
          <section className="ms-card" aria-label="Learning sessions">
            <div className="ms-card-header">
              <h2 className="ms-card-title">Learning sessions</h2>
              <span className="ms-card-meta">
                {rangeStartLabel} – {rangeEndLabel}
              </span>
            </div>

            <div
              className="ms-chart-plot"
              role="img"
              aria-label={`Completed learning sessions from ${rangeStartLabel} to ${rangeEndLabel}: ${dailySessions.totalCompleted} total`}
            >
              {dailySessions.days.map((day) => {
                const barHeightPct =
                  day.completedCount === 0
                    ? 0
                    : Math.max(12, Math.round((day.completedCount / maxDailyCount) * 100));
                return (
                  <div key={day.date} className="ms-chart-col">
                    {day.completedCount > 0 && (
                      <span className="ms-chart-count">{day.completedCount}</span>
                    )}
                    <div
                      className="ms-chart-bar"
                      style={{ height: `${barHeightPct}%` }}
                      title={`${day.fullDateLabel}: ${day.completedCount} completed`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="ms-chart-weekdays" aria-hidden="true">
              {dailySessions.days.map((day) => (
                <span key={day.date} className="ms-chart-day">
                  {day.dayLabel}
                </span>
              ))}
            </div>

            <div className="ms-chart-footer">
              <span>Past 7 days</span>
              <span className="ms-chart-total">
                {dailySessions.totalCompleted}{' '}
                {dailySessions.totalCompleted === 1 ? 'session' : 'sessions'}
              </span>
            </div>

            <p className="ms-sr-only">
              {dailySessions.totalCompleted > 0
                ? `${dailySessions.totalCompleted} completed ${dailySessions.totalCompleted === 1 ? 'session' : 'sessions'} recorded from ${rangeStartLabel} to ${rangeEndLabel}.`
                : `No completed sessions recorded from ${rangeStartLabel} to ${rangeEndLabel}.`}
            </p>
          </section>

          <section className="ms-card" aria-label="Recent learner activity">
            <div className="ms-card-header">
              <h2 className="ms-card-title">Recent learner activity</h2>
              <span className="ms-card-meta">Latest sessions</span>
            </div>

            {recentActivity.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.875rem' }}>
                No recent learner activity yet.
              </p>
            ) : (
              <ul className="ms-recent-list">
                {recentActivity.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="ms-recent-item"
                      onClick={() => onOpenLearner(item.studentId)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                          {item.studentName}
                        </div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                          {item.activityTitle}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                          {Math.round(item.accuracy)}% ({item.correctCount}/{item.totalQuestions})
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          {formatShortDateTime(item.occurredAt)}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Row 2 Right: Calendar card */}
        <section className="ms-card ms-calendar-card" aria-label="Calendar">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '12px',
            }}
          >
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
            <strong style={{ fontSize: '0.9375rem', fontWeight: 600 }}>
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
              if (!cell) {
                return <div key={`empty-${index}`} />;
              }
              const hasAssignments = assignmentDateMap.has(cell.key);
              const isSelected = cell.key === selectedDayKey;
              return (
                <button
                  key={cell.key}
                  type="button"
                  className={`ms-cal-day ${isSelected ? 'ms-cal-day--selected' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${cell.day} (${hasAssignments ? 'has assignments' : 'no assignments'})`}
                  onClick={() => setSelectedDayKey(cell.key)}
                >
                  <span className="ms-cal-num">{cell.day}</span>
                  {hasAssignments && <span className="ms-cal-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Row 3 Left: Assigned activities table */}
        <section className="ms-card ms-assignments-card" aria-label="Assigned activities">
          <div className="ms-card-header">
            <h2 className="ms-card-title">Assigned activities</h2>
            <span className="ms-card-meta">
              {assignments.length} {assignments.length === 1 ? 'assignment' : 'assignments'}
            </span>
          </div>

          {assignments.length === 0 ? (
            <div
              style={{
                padding: '18px',
                borderRadius: 'var(--radius-control)',
                background: 'var(--canvas)',
                border: '1px dashed #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <p style={{ margin: 0, fontWeight: 600 }}>No activities assigned yet</p>
                <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.875rem' }}>
                  Assign an activity to a learner to prepare their next session.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onOpenAssignModal(effectiveSelectedLearnerId || undefined)}
              >
                Assign activity
              </button>
            </div>
          ) : (
            <>
              <div className="ms-table-wrap">
                <table className="ms-assignments-table">
                  <thead>
                    <tr>
                      <th className="ms-col-activity">Activity</th>
                      <th>Learner</th>
                      <th className="ms-col-date">Assigned</th>
                      <th className="ms-col-status">Status</th>
                      <th className="ms-col-action">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.map((row) => (
                      <tr key={row.id}>
                        <td className="ms-col-activity">
                          <div style={{ fontWeight: 600 }}>{row.activityTitle}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                            {row.activityCode} · {row.difficulty} · {row.estimatedMinutes} min
                          </div>
                        </td>
                        <td>{row.studentName}</td>
                        <td className="ms-col-date">{formatShortDate(row.assignedAt)}</td>
                        <td className="ms-col-status">
                          <span className={statusBadgeClass(row.status)}>
                            {formatStatusLabel(row.status)}
                          </span>
                        </td>
                        <td className="ms-col-action">
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            {onStartSession && (
                              <button
                                type="button"
                                className="btn btn-primary ms-open-btn"
                                onClick={() => onStartSession(row)}
                              >
                                Start
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn ms-open-btn"
                              onClick={() => onOpenLearner(row.studentId)}
                            >
                              Open learner
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ms-assignments-cards">
                {assignments.map((row) => (
                  <SwipeableRow
                    key={row.id}
                    actions={[
                      ...(onStartSession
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
                    ]}
                  >
                    <article className="ms-assignment-mobile-card">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <strong>{row.studentName}</strong>
                        <span className={statusBadgeClass(row.status)}>
                          {formatStatusLabel(row.status)}
                        </span>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{row.activityTitle}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                          {row.activityCode} · {row.difficulty} · Assigned{' '}
                          {formatShortDate(row.assignedAt)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {onStartSession && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => onStartSession(row)}
                          >
                            Start
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn"
                          onClick={() => onOpenLearner(row.studentId)}
                        >
                          Open learner
                        </button>
                      </div>
                    </article>
                  </SwipeableRow>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Row 3 Right: All-Learners Pulse List + Agenda */}
        <section className="ms-card ms-agenda-card" aria-label="Learner mood and agenda">
          {students.length > 0 && (
            <div style={{ marginBottom: '18px' }}>
              <div className="ms-card-header" style={{ marginBottom: '10px' }}>
                <h2 className="ms-card-title">Learner Pulse</h2>
                <span className="ms-card-meta">
                  {students.length} {students.length === 1 ? 'learner' : 'learners'}
                </span>
              </div>

              <div style={{ display: 'grid', gap: '8px' }}>
                {students.map((student) => {
                  const summary = summariesByStudentId[student.id];
                  const tokenBoard = feedbackService.getTokenBoard(student.id);
                  const latestMood = feedbackService.getLatestMood(student.id);
                  const moodInsights = feedbackService.getMoodInsights(student.id);
                  const badge = getPulseBadge(latestMood?.mood, moodInsights.recentFatigueAlert);

                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => onOpenLearner(student.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '9px 11px',
                        borderRadius: '12px',
                        border: moodInsights.recentFatigueAlert
                          ? '1px solid #FECACA'
                          : '1px solid #E2E8F0',
                        backgroundColor: '#FFFFFF',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '999px',
                            backgroundColor: student.avatarColor || 'var(--action)',
                            color: '#FFFFFF',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            ...viewTransitionStyle(`learner-avatar-${student.id}`),
                          }}
                        >
                          {getInitials(student.displayName)}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: '0.875rem',
                              color: 'var(--ink)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {student.displayName}
                          </div>
                          <div
                            className="ms-tabular"
                            style={{
                              fontSize: '0.74rem',
                              color: 'var(--ink-muted)',
                              marginTop: '2px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <Target size={12} strokeWidth={2} aria-hidden="true" />
                            <span>
                              {tokenBoard.tokensEarned}/{tokenBoard.targetTokens}
                            </span>
                            <span aria-hidden="true">·</span>
                            <Star
                              size={12}
                              strokeWidth={2}
                              fill="currentColor"
                              style={{ color: '#D97706' }}
                              aria-hidden="true"
                            />
                            <span>{summary ? summary.totalStars : '—'}</span>
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          className="ms-icon-inline"
                          style={{
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            backgroundColor: badge.bg,
                            color: badge.color,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <PulseIcon kind={badge.kind} />
                          <span>{badge.label}</span>
                        </span>
                        <ChevronRight
                          size={15}
                          strokeWidth={2}
                          aria-hidden="true"
                          style={{ color: 'var(--ink-muted)' }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {assignments.length > 0 ? (
            <>
              <div className="ms-card-header">
                <h2 className="ms-card-title">Agenda · {formatShortDate(selectedDayKey)}</h2>
                {students.length > 0 && (
                  <select
                    aria-label="Filter agenda by learner"
                    className="ms-input"
                    style={{
                      minHeight: '36px',
                      padding: '4px 10px',
                      fontSize: '0.8125rem',
                      width: 'auto',
                      maxWidth: '150px',
                    }}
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
                )}
              </div>

              {filteredDayAssignments.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  No activities assigned on {formatShortDate(selectedDayKey)}.
                </p>
              ) : (
                <ul className="ms-next-list">
                  {filteredDayAssignments.map((item) => (
                    <li key={item.id} className="ms-next-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                          {item.activityTitle}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          {item.studentName} · {item.difficulty} · {formatStatusLabel(item.status)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="ms-link-btn"
                        onClick={() => onOpenLearner(item.studentId)}
                      >
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div style={{ display: 'grid', gap: '12px' }}>
              <div className="ms-card-header" style={{ marginBottom: 0 }}>
                <h2 className="ms-card-title">Learner focus</h2>
              </div>

              <label style={{ display: 'grid', gap: '6px', fontWeight: 600, fontSize: '0.875rem' }}>
                <span>Select learner</span>
                <select
                  className="ms-input"
                  value={effectiveSelectedLearnerId}
                  onChange={(e) => setSelectedLearnerId(e.target.value)}
                  disabled={students.length === 0}
                >
                  {students.length === 0 ? (
                    <option value="">No learners assigned yet</option>
                  ) : (
                    students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName}
                      </option>
                    ))
                  )}
                </select>
              </label>

              {students.length > 0 ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => onOpenLearner(effectiveSelectedLearnerId)}
                >
                  Open learner profile
                </button>
              ) : (
                <button type="button" className="btn" onClick={onGoToLearners}>
                  Manage learners
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </PullToRefresh>
  );
}
