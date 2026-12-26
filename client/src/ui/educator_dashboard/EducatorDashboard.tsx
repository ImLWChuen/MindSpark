import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BatteryLow,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Play,
  Smile,
  Star,
  Target,
  Users,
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
  const completedTotal = assignments.filter((item) => item.status === 'COMPLETED').length;
  const audioReadyCount = students.filter((s) => s.preferences.audioEnabled).length;
  const educatorFirstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;

  return (
    <PullToRefresh onRefresh={onRetry}>
      <div className="ms-bento-shell ms-handoff-reveal">
        {error && (
          <div
            role="alert"
            className="ms-alert-error"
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

        {/* ROW 1: Asymmetric Hero Split (58% Luminous Brand Hero / 42% High-Contrast Deep Navy Agenda) */}
        <div className="ms-bento-hero-row">
          <section className="ms-hero-banner" aria-label="Weekly activity summary">
            <div className="ms-hero-banner-copy">
              <span className="ms-hero-eyebrow">Weekly snapshot</span>
              <h2 className="ms-hero-title">{weeklyHeadline}</h2>
              <p className="ms-hero-sub">{weeklySubline}</p>
              <div className="ms-hero-actions">
                <button
                  type="button"
                  className="btn ms-hero-cta"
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
                <button type="button" className="btn ms-hero-secondary" onClick={onGoToLearners}>
                  View learners
                </button>
              </div>
            </div>
            <div className="ms-hero-media-frame" aria-hidden="true">
              <img src="/assets/educator-tablet-session.jpg" alt="" className="ms-hero-media-img" />
            </div>
          </section>

          <section className="ms-hero-dark-card" aria-label="Learner mood and agenda">
            {assignments.length > 0 ? (
              <div className="ms-hero-dark-split">
                <div className="ms-hero-dark-main">
                  <div className="ms-hero-dark-head">
                    <span className="ms-hero-dark-eyebrow ms-icon-inline">
                      <CalendarIcon size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Up-coming schedule</span>
                    </span>
                    {students.length > 0 && (
                      <select
                        aria-label="Filter agenda by learner"
                        className="ms-hero-dark-select"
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

                  <h2 className="ms-hero-dark-title">Agenda · {formatShortDate(selectedDayKey)}</h2>

                  {filteredDayAssignments.length === 0 ? (
                    <p className="ms-hero-dark-sub">
                      No activities assigned on {formatShortDate(selectedDayKey)}. Pick a dotted
                      date on the calendar below or assign a new activity.
                    </p>
                  ) : (
                    <ul className="ms-hero-agenda-list">
                      {filteredDayAssignments.slice(0, 2).map((item) => (
                        <li key={item.id} className="ms-hero-agenda-item">
                          <div style={{ minWidth: 0 }}>
                            <div className="ms-hero-agenda-title">{item.activityTitle}</div>
                            <div className="ms-hero-agenda-meta">
                              {item.studentName} · {item.difficulty} ·{' '}
                              {formatStatusLabel(item.status)}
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
                </div>

                <div className="ms-hero-dark-inset">
                  <div className="ms-hero-inset-brand">MindSpark</div>
                  <div className="ms-hero-inset-greeting">Hi, {educatorFirstName}</div>
                  <div className="ms-hero-inset-stat ms-tabular">
                    {filteredDayAssignments.length}{' '}
                    {filteredDayAssignments.length === 1 ? 'session' : 'sessions'}
                  </div>
                  <div className="ms-hero-inset-caption">
                    {pendingAssignments.length} pending across {students.length}{' '}
                    {students.length === 1 ? 'learner' : 'learners'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="ms-hero-dark-split">
                <div className="ms-hero-dark-main">
                  <span className="ms-hero-dark-eyebrow">Quick start</span>
                  <h2 className="ms-hero-dark-title">Learner focus</h2>
                  <p className="ms-hero-dark-sub">
                    Pick a learner to configure audio prompts, contrast, and starting difficulty.
                  </p>
                  <label className="ms-hero-dark-label">
                    <span>Select learner</span>
                    <select
                      className="ms-hero-dark-select ms-hero-dark-select--full"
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
                  <div style={{ marginTop: '10px' }}>
                    {students.length > 0 ? (
                      <button
                        type="button"
                        className="btn ms-hero-dark-cta"
                        onClick={() => onOpenLearner(effectiveSelectedLearnerId)}
                      >
                        Open learner profile
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn ms-hero-dark-cta"
                        onClick={onGoToLearners}
                      >
                        Manage learners
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* ROW 2: 3-Column Equal Quick-Stat Strip */}
        <div className="ms-bento-kpi-row" aria-label="Workspace metrics">
          <article className="ms-card ms-kpi-tile">
            <div className="ms-kpi-top">
              <span className="ms-kpi-label">Sessions completed</span>
              <span className="ms-kpi-icon ms-kpi-icon--blue" aria-hidden="true">
                <CheckCircle2 size={17} strokeWidth={2} />
              </span>
            </div>
            <div className="ms-kpi-value ms-tabular">{dailySessions.totalCompleted}</div>
            <div className="ms-kpi-foot">
              {rangeStartLabel} – {rangeEndLabel}
            </div>
          </article>

          <article className="ms-card ms-kpi-tile">
            <div className="ms-kpi-top">
              <span className="ms-kpi-label">Assigned learners</span>
              <span className="ms-kpi-icon ms-kpi-icon--indigo" aria-hidden="true">
                <Users size={17} strokeWidth={2} />
              </span>
            </div>
            <div className="ms-kpi-value ms-tabular">{students.length}</div>
            <div className="ms-kpi-foot">
              {audioReadyCount} with audio prompts · {students.length - audioReadyCount} visual only
            </div>
          </article>

          <article className="ms-card ms-kpi-tile">
            <div className="ms-kpi-top">
              <span className="ms-kpi-label">Activity queue</span>
              <span className="ms-kpi-icon ms-kpi-icon--emerald" aria-hidden="true">
                <ClipboardList size={17} strokeWidth={2} />
              </span>
            </div>
            <div className="ms-kpi-value ms-tabular">{pendingAssignments.length}</div>
            <div className="ms-kpi-foot">
              {completedTotal} completed · {assignments.length} total assigned
            </div>
          </article>
        </div>

        {/* ROW 3: Asymmetric 2-Column Workspace (62% Wide Primary Column / 38% Companion Column) */}
        <div className="ms-bento-main-row">
          <div className="ms-bento-primary-col">
            {/* Wide Assigned Activities Card */}
            <section className="ms-card" aria-label="Assigned activities">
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
                    <p
                      style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.875rem' }}
                    >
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
                              <div
                                style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}
                              >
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

            {/* Asymmetric Analytics Pair (45% Sessions Chart / 55% Recent Learner Activity) */}
            <div className="ms-bento-analytics-pair">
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
                            <div
                              className="ms-tabular"
                              style={{ fontWeight: 600, fontSize: '0.8125rem' }}
                            >
                              {Math.round(item.accuracy)}% ({item.correctCount}/
                              {item.totalQuestions})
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
          </div>

          {/* Right Companion Column: Learner Pulse (stacked inset cards + arrow) + Calendar */}
          <div className="ms-bento-side-col">
            {students.length > 0 && (
              <section className="ms-card" aria-label="Learner Pulse">
                <div className="ms-card-header">
                  <div>
                    <h2 className="ms-card-title">Learner Pulse</h2>
                    <p className="ms-card-sub">Mood check-ins, stars &amp; token progress</p>
                  </div>
                  <span className="ms-card-meta ms-tabular">
                    {students.length} {students.length === 1 ? 'learner' : 'learners'}
                  </span>
                </div>

                <div className="ms-pulse-stack">
                  {students.map((student, index) => {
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
                        className={`ms-pulse-row ${
                          moodInsights.recentFatigueAlert ? 'ms-pulse-row--alert' : ''
                        }`}
                      >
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
                            <div className="ms-pulse-meta ms-tabular">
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

                        <div className="ms-pulse-row-right">
                          <span
                            className="ms-icon-inline ms-pulse-badge"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            <PulseIcon kind={badge.kind} />
                            <span>{badge.label}</span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={`ms-pulse-arrow ${index === 0 ? 'ms-pulse-arrow--solid' : ''}`}
                          >
                            <ArrowUpRight size={14} strokeWidth={2.2} />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="ms-card" aria-label="Calendar">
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
          </div>
        </div>
      </div>
    </PullToRefresh>
  );
}
