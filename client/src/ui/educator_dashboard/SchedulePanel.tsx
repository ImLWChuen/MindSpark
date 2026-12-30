import { useMemo, useState } from 'react';
import { Calendar, Plus, RotateCcw, Search, Volume2, X } from 'lucide-react';
import type { Student } from '@shared/models/index.js';
import type { DashboardAssignmentItem } from '@shared/types/dashboard.types.js';
import { LearnerAvatar } from './LearnerAvatar.js';
import './AppleWorkspace.css';

interface SchedulePanelProps {
  assignments: DashboardAssignmentItem[];
  students: Student[];
  onAssignActivity: () => void;
  onStartAssignment?: (item: DashboardAssignmentItem) => void;
  onOpenLearner: (studentId: string) => void;
}

type DateFilter = 'all' | 'today' | '7d' | '30d' | string;
type SessionFilter = 'all' | 'assigned' | 'in_progress' | 'completed';
type DifficultyFilter = 'all' | 'EASY' | 'MEDIUM' | 'HARD';
type GroupMode = 'date' | 'student';

const DIFFICULTY_LABEL: Record<string, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};

function toDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function formatDayHeading(dayKey: string): string {
  if (dayKey === 'unknown') return 'Unscheduled';
  const todayKey = toDayKey(new Date().toISOString());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDayKey(yesterday.toISOString());

  const dateObj = new Date(`${dayKey}T12:00:00`);
  const formatted = Number.isNaN(dateObj.getTime())
    ? dayKey
    : dateObj.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  if (dayKey === todayKey) return `Today · ${formatted}`;
  if (dayKey === yesterdayKey) return `Yesterday · ${formatted}`;
  return formatted;
}

function getSessionState(item: DashboardAssignmentItem): 'assigned' | 'in_progress' | 'completed' {
  if (item.status === 'COMPLETED' || Boolean(item.completedAt)) return 'completed';
  if (item.hasInProgressAttempt || item.status === 'INCOMPLETE') return 'in_progress';
  return 'assigned';
}

export function SchedulePanel({
  assignments,
  students,
  onAssignActivity,
  onStartAssignment,
  onOpenLearner,
}: SchedulePanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [studentFilter, setStudentFilter] = useState<string>('all');
  const [activityFilter, setActivityFilter] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [groupBy, setGroupBy] = useState<GroupMode>('date');

  const studentOptions = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((a) => map.set(a.studentId, a.studentName));
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [assignments]);

  const activityOptions = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((a) => map.set(a.activityId, a.activityTitle));
    return Array.from(map.entries())
      .map(([id, title]) => ({ id, title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [assignments]);

  const uniqueDates = useMemo(() => {
    const keys = new Set<string>();
    assignments.forEach((a) => {
      const key = toDayKey(a.assignedAt);
      if (key !== 'unknown') keys.add(key);
    });
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [assignments]);

  const studentLookup = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const todayKey = toDayKey(new Date().toISOString());
    const nowMs = Date.now();

    return assignments
      .filter((item) => {
        if (studentFilter !== 'all' && item.studentId !== studentFilter) return false;
        if (activityFilter !== 'all' && item.activityId !== activityFilter) return false;
        if (difficultyFilter !== 'all' && item.difficulty !== difficultyFilter) return false;
        if (sessionFilter !== 'all' && getSessionState(item) !== sessionFilter) return false;

        if (dateFilter !== 'all') {
          const itemDay = toDayKey(item.assignedAt);
          if (dateFilter === 'today') {
            if (itemDay !== todayKey) return false;
          } else if (dateFilter === '7d' || dateFilter === '30d') {
            const days = dateFilter === '7d' ? 7 : 30;
            const ts = new Date(item.assignedAt).getTime();
            if (Number.isNaN(ts) || nowMs - ts > days * 86_400_000) return false;
          } else if (itemDay !== dateFilter) {
            return false;
          }
        }

        if (q) {
          const hay = `${item.activityTitle} ${item.studentName} ${item.difficulty}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());
  }, [
    assignments,
    studentFilter,
    activityFilter,
    difficultyFilter,
    sessionFilter,
    dateFilter,
    searchQuery,
  ]);

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: DashboardAssignmentItem[] }>();
    for (const item of filteredAssignments) {
      if (groupBy === 'date') {
        const key = toDayKey(item.assignedAt);
        const existing = map.get(key);
        if (existing) {
          existing.items.push(item);
        } else {
          map.set(key, { key, label: formatDayHeading(key), items: [item] });
        }
      } else {
        const key = item.studentId;
        const existing = map.get(key);
        if (existing) {
          existing.items.push(item);
        } else {
          map.set(key, { key, label: item.studentName, items: [item] });
        }
      }
    }
    return Array.from(map.values());
  }, [filteredAssignments, groupBy]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    studentFilter !== 'all' ||
    activityFilter !== 'all' ||
    sessionFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    dateFilter !== 'all';

  function resetFilters() {
    setSearchQuery('');
    setStudentFilter('all');
    setActivityFilter('all');
    setSessionFilter('all');
    setDifficultyFilter('all');
    setDateFilter('all');
  }

  return (
    <section className="ap-surface" aria-label="Session schedule">
      <div className="ap-header">
        <div className="ap-header-copy">
          <div className="ap-title-row">
            <h2 className="ap-title">Schedule</h2>
            <span className="ap-count-pill">
              {filteredAssignments.length}{' '}
              {filteredAssignments.length === 1 ? 'session' : 'sessions'}
            </span>
          </div>
        </div>

        <div className="ap-actions">
          <div className="ap-segmented" role="group" aria-label="Group schedule by">
            <button
              type="button"
              className={`ap-segmented-btn ${groupBy === 'date' ? 'ap-segmented-btn--active' : ''}`}
              aria-pressed={groupBy === 'date'}
              onClick={() => setGroupBy('date')}
            >
              By Date
            </button>
            <button
              type="button"
              className={`ap-segmented-btn ${groupBy === 'student' ? 'ap-segmented-btn--active' : ''}`}
              aria-pressed={groupBy === 'student'}
              onClick={() => setGroupBy('student')}
            >
              By Student
            </button>
          </div>

          <button type="button" className="ap-btn ap-btn--primary" onClick={onAssignActivity}>
            <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>Assign activity</span>
          </button>
        </div>
      </div>

      {assignments.length > 0 && (
        <div className="ap-filter-bar" role="region" aria-label="Schedule filters">
          <div className="ap-search-wrap">
            <Search size={15} strokeWidth={2} className="ap-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="ap-search-input"
              placeholder="Search student or activity..."
              aria-label="Search scheduled sessions"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="ap-search-clear"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by student"
            className="ap-select"
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
          >
            <option value="all">All students</option>
            {studentOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by activity"
            className="ap-select"
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
          >
            <option value="all">All activities</option>
            {activityOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by session status"
            className="ap-select"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value as SessionFilter)}
          >
            <option value="all">All sessions</option>
            <option value="assigned">Ready</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>

          <select
            aria-label="Filter by date"
            className="ap-select"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          >
            <option value="all">All dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            {uniqueDates.length > 0 && (
              <optgroup label="Assigned date">
                {uniqueDates.map((d) => (
                  <option key={d} value={d}>
                    {new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <select
            aria-label="Filter by difficulty"
            className="ap-select"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as DifficultyFilter)}
          >
            <option value="all">All levels</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>

          {hasActiveFilters && (
            <button type="button" className="ap-btn ap-btn--sm" onClick={resetFilters}>
              <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}

      {assignments.length === 0 ? (
        <div className="ap-empty">
          <Calendar
            size={20}
            strokeWidth={1.8}
            style={{ marginBottom: '6px' }}
            aria-hidden="true"
          />
          <div>No scheduled assignments yet. Assign an activity to populate your schedule.</div>
        </div>
      ) : filteredAssignments.length === 0 ? (
        <div className="ap-empty">
          <div>No sessions match the selected filters.</div>
        </div>
      ) : (
        <div className="ap-group-stack">
          {groups.map((group) => (
            <div key={group.key} className="ap-group">
              <div className="ap-group-divider">
                <span className="ap-group-label">{group.label}</span>
                <span className="ap-group-line" aria-hidden="true" />
                <span className="ap-group-count">
                  {group.items.length} {group.items.length === 1 ? 'session' : 'sessions'}
                </span>
              </div>

              <ul className="ap-inset-list">
                {group.items.map((item) => {
                  const matchedStudent = studentLookup.get(item.studentId);
                  const audioReq =
                    Boolean(item.studentAudioCuesRequired) ||
                    Boolean(matchedStudent?.audioCuesRequired);
                  const sessionState = getSessionState(item);
                  const levelLabel = DIFFICULTY_LABEL[item.difficulty] ?? item.difficulty;
                  const assignedDateLabel = new Date(item.assignedAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });

                  return (
                    <li key={item.id} className="ap-inset-row">
                      <div className="ap-row-lead">
                        <LearnerAvatar
                          studentId={item.studentId}
                          displayName={item.studentName}
                          avatarColor={matchedStudent?.avatarColor ?? item.studentAvatarColor}
                          avatarPreset={matchedStudent?.avatarEmoji ?? item.studentAvatarEmoji}
                          size={38}
                          shape="circle"
                        />
                        <div className="ap-row-body">
                          <div className="ap-row-title-line">
                            <span className="ap-row-title">{item.activityTitle}</span>
                            {sessionState === 'in_progress' && (
                              <span className="ap-pill ap-pill--amber">In Progress</span>
                            )}
                            {sessionState === 'completed' && (
                              <span className="ap-pill ap-pill--green">Completed</span>
                            )}
                            {audioReq && (
                              <span className="ap-pill ap-pill--blue">
                                <Volume2 size={12} strokeWidth={2.2} aria-hidden="true" />
                                <span>Audio Required</span>
                              </span>
                            )}
                          </div>
                          <div className="ap-row-meta">
                            {item.studentName} · {levelLabel}
                            {item.estimatedMinutes ? ` · ${item.estimatedMinutes} min` : ''}
                            {groupBy === 'student' ? ` · ${assignedDateLabel}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="ap-row-actions">
                        {onStartAssignment && (
                          <button
                            type="button"
                            className="ap-btn ap-btn--primary"
                            onClick={() => onStartAssignment(item)}
                          >
                            {sessionState === 'in_progress' ? 'Resume' : 'Start'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ap-btn"
                          onClick={() => onOpenLearner(item.studentId)}
                        >
                          Open learner
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
