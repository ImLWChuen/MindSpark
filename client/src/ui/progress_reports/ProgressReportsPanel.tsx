import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  ChevronRight,
  MessageSquareText,
  RefreshCw,
  Search,
  Target,
  Users,
  X,
} from 'lucide-react';
import type { User } from '@shared/models/index.js';
import {
  REPORT_RANGES,
  type ProgressOverviewResponse,
  type ReportRange,
} from '@shared/types/index.js';
import { weightedRoundedPct } from '@shared/utils/reportingMetrics.js';
import { progressService, type DeviceSyncStatus } from '@service/progress_service/index.js';
import {
  PullToRefresh,
  SkeletonRowList,
  startMindSparkViewTransition,
  viewTransitionStyle,
} from '@ui/motion/index.js';
import { DeviceSyncPanel } from './DeviceSyncPanel.js';
import { LearnerReport } from './LearnerReport.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import { RANGE_LABELS, formatDate } from './labels.js';
import './ProgressReports.css';

interface ProgressReportsPanelProps {
  user: User;
  /** Open this learner's report directly (e.g. from dashboard, search, or notifications). */
  initialStudentId?: string;
  /** Preselect an ISO week (YYYY-Www), e.g. from a deep link. */
  initialWeek?: string;
  /** Highlight a specific attempt (e.g. when opening an observation from search). */
  initialAttemptId?: string;
  /** Monotonically incremented by parent when re-navigating to the same destination. */
  navigationKey?: number;
}

const RANGE_STORAGE_KEY = 'ms_progress_range';

function readStoredRange(): ReportRange {
  try {
    const stored = globalThis.localStorage?.getItem(RANGE_STORAGE_KEY);
    if (stored && (REPORT_RANGES as readonly string[]).includes(stored)) {
      return stored as ReportRange;
    }
  } catch {
    // Storage unavailable: fall back to default.
  }
  return '30d';
}

export function ProgressReportsPanel({
  user,
  initialStudentId,
  initialWeek,
  initialAttemptId,
  navigationKey = 0,
}: ProgressReportsPanelProps) {
  const [range, setRange] = useState<ReportRange>(() =>
    initialAttemptId ? 'all' : readStoredRange(),
  );
  const [selectedWeek, setSelectedWeek] = useState<string>(initialWeek ?? '');
  const [customOpen, setCustomOpen] = useState<boolean>(false);
  const [draftStartDate, setDraftStartDate] = useState<string>('');
  const [draftEndDate, setDraftEndDate] = useState<string>('');
  const [appliedStartDate, setAppliedStartDate] = useState<string>('');
  const [appliedEndDate, setAppliedEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [selectedId, setSelectedId] = useState<string | undefined>(initialStudentId);
  const [focusedAttemptId, setFocusedAttemptId] = useState<string | undefined>(initialAttemptId);
  const [overview, setOverview] = useState<ProgressOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [deviceSync, setDeviceSync] = useState<DeviceSyncStatus>(() =>
    progressService.getDeviceSyncStatus(),
  );
  const overviewRequestIdRef = useRef<number>(0);

  useEffect(() => {
    setSelectedId(initialStudentId);
    setSelectedWeek(initialWeek ?? '');
    setFocusedAttemptId(initialAttemptId);
    if (initialAttemptId) {
      setRange('all');
      setAppliedStartDate('');
      setAppliedEndDate('');
    }
  }, [initialStudentId, initialWeek, initialAttemptId, navigationKey]);

  const loadOverview = useCallback(async () => {
    const requestId = ++overviewRequestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const nextOverview = await progressService.getOverview(
        range,
        appliedStartDate && appliedEndDate
          ? { startDate: appliedStartDate, endDate: appliedEndDate }
          : selectedWeek
            ? { week: selectedWeek }
            : undefined,
      );
      if (requestId !== overviewRequestIdRef.current) return;
      setOverview(nextOverview);
      setLoadedAt(new Date());
    } catch (err) {
      if (requestId !== overviewRequestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load progress reports.');
    } finally {
      if (requestId === overviewRequestIdRef.current) {
        setIsLoading(false);
        setDeviceSync(progressService.getDeviceSyncStatus());
      }
    }
  }, [range, selectedWeek, appliedStartDate, appliedEndDate]);

  const syncNow = useCallback(async () => {
    const result = await progressService.syncNow();
    setDeviceSync(progressService.getDeviceSyncStatus());
    if (result.syncedAttempts + result.syncedNotes > 0) await loadOverview();
    return result;
  }, [loadOverview]);

  const learnerName = useCallback(
    (studentId: string) =>
      overview?.learners.find((l) => l.studentId === studentId)?.displayName ?? 'Learner',
    [overview],
  );

  useEffect(() => {
    void loadOverview();
    return () => {
      overviewRequestIdRef.current += 1;
    };
  }, [loadOverview]);

  function changeRange(next: ReportRange) {
    setSelectedWeek('');
    setAppliedStartDate('');
    setAppliedEndDate('');
    setCustomOpen(false);
    setRange(next);
    try {
      globalThis.localStorage?.setItem(RANGE_STORAGE_KEY, next);
    } catch {
      // Non-essential preference.
    }
  }

  function applyCustomDates() {
    if (!draftStartDate || !draftEndDate) {
      setError('Choose both start and end dates for a custom range.');
      return;
    }
    if (draftStartDate > draftEndDate) {
      setError('Start date must be on or before end date.');
      return;
    }
    setError(null);
    setSelectedWeek('');
    setAppliedStartDate(draftStartDate);
    setAppliedEndDate(draftEndDate);
    setCustomOpen(false);
  }

  const filteredLearners = useMemo(() => {
    const list = overview?.learners ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        l.displayName.toLowerCase().includes(q) ||
        (l.ageGroup ?? '').toLowerCase().includes(q) ||
        (l.schoolLevel ?? '').toLowerCase().includes(q),
    );
  }, [overview, searchQuery]);

  const hasCustomApplied = Boolean(appliedStartDate && appliedEndDate);

  if (selectedId) {
    return (
      <LearnerReport
        user={user}
        studentId={selectedId}
        range={range}
        week={selectedWeek || undefined}
        startDate={appliedStartDate || undefined}
        endDate={appliedEndDate || undefined}
        focusAttemptId={focusedAttemptId}
        learners={overview?.learners}
        onSelectStudent={(nextId) => {
          setFocusedAttemptId(undefined);
          startMindSparkViewTransition(() => setSelectedId(nextId));
        }}
        onChangeRange={changeRange}
        onChangeCustomDates={(start, end) => {
          setSelectedWeek('');
          setDraftStartDate(start);
          setDraftEndDate(end);
          setAppliedStartDate(start);
          setAppliedEndDate(end);
        }}
        onBack={() =>
          startMindSparkViewTransition(() => {
            setSelectedId(undefined);
            setFocusedAttemptId(undefined);
          })
        }
      />
    );
  }

  return (
    <div className="pr-panel">
      <div className="pr-toolbar pr-no-print">
        <div className="pr-header-copy">
          <h1 className="pr-page-title">Progress reports</h1>
          <p className="pr-meta">
            {overview?.periodLabel ?? RANGE_LABELS[range]}
            {loadedAt
              ? ` · Updated ${loadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
              : ''}
          </p>
        </div>

        <div className="pr-toolbar-controls">
          <div className="pr-range" role="group" aria-label="Report period">
            {REPORT_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                className={`pr-range-btn ${
                  !selectedWeek && !hasCustomApplied && range === r ? 'pr-range-btn--on' : ''
                }`}
                aria-pressed={!selectedWeek && !hasCustomApplied && range === r}
                onClick={() => changeRange(r)}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn pr-small-btn ms-icon-inline ${hasCustomApplied || customOpen ? 'btn-primary' : ''}`}
            aria-expanded={customOpen}
            onClick={() => setCustomOpen((o) => !o)}
          >
            <Calendar size={15} strokeWidth={2} aria-hidden="true" />
            <span>
              {hasCustomApplied ? `${appliedStartDate} to ${appliedEndDate}` : 'Custom dates'}
            </span>
          </button>

          <button
            type="button"
            className="btn pr-small-btn ms-icon-inline"
            onClick={() => void loadOverview()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {customOpen && (
        <div className="ms-card pr-custom-range-bar pr-no-print">
          <label className="pr-custom-date-field">
            <span className="pr-meta">Start date</span>
            <input
              type="date"
              className="ms-input"
              value={draftStartDate}
              onChange={(e) => setDraftStartDate(e.target.value)}
            />
          </label>
          <label className="pr-custom-date-field">
            <span className="pr-meta">End date</span>
            <input
              type="date"
              className="ms-input"
              value={draftEndDate}
              onChange={(e) => setDraftEndDate(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary pr-small-btn" onClick={applyCustomDates}>
            Apply dates
          </button>
          {hasCustomApplied && (
            <button
              type="button"
              className="btn pr-small-btn"
              onClick={() => {
                setAppliedStartDate('');
                setAppliedEndDate('');
                setDraftStartDate('');
                setDraftEndDate('');
                setCustomOpen(false);
              }}
            >
              Clear dates
            </button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="ms-alert-error">
          {error}{' '}
          <button type="button" className="pr-inline-link" onClick={() => void loadOverview()}>
            Try again
          </button>
        </div>
      )}

      <PullToRefresh onRefresh={loadOverview}>
        <DeviceSyncPanel status={deviceSync} learnerName={learnerName} onSyncNow={syncNow} />

        <section className="ms-card pr-stack pr-surface-card" aria-label="Learners">
          <div className="pr-list-header">
            <div className="pr-list-title-group">
              <span className="pr-cat-icon-badge pr-cat-icon-badge--blue" aria-hidden="true">
                <Users size={15} strokeWidth={2.2} />
              </span>
              <h2 className="pr-section-title" style={{ margin: 0 }}>
                Learners
              </h2>
              <span className="pr-count-pill">{filteredLearners.length}</span>
            </div>

            <div className="pr-search-wrap pr-no-print">
              <Search size={15} strokeWidth={2} className="pr-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="ms-input pr-search-input"
                placeholder="Search learners..."
                aria-label="Search learners"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="pr-search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {isLoading && !overview && (
            <div role="status" aria-label="Loading learner reports">
              <SkeletonRowList rows={3} />
            </div>
          )}

          {overview && filteredLearners.length === 0 && (
            <div className="pr-empty">
              <p className="pr-meta">
                {searchQuery.trim()
                  ? `No learners match "${searchQuery.trim()}".`
                  : 'No learners are assigned to your account yet.'}
              </p>
            </div>
          )}

          {filteredLearners.length > 0 && (
            <ul className="pr-learner-list">
              {filteredLearners.map((learner) => {
                const weighted =
                  typeof learner.totalQuestions === 'number' && learner.totalQuestions > 0
                    ? weightedRoundedPct(learner.totalCorrect ?? 0, learner.totalQuestions)
                    : learner.averageAccuracy !== null
                      ? Math.round(learner.averageAccuracy)
                      : null;

                return (
                  <li key={learner.studentId}>
                    <button
                      type="button"
                      className="pr-learner-row"
                      onClick={() =>
                        startMindSparkViewTransition(() => {
                          setFocusedAttemptId(undefined);
                          setSelectedId(learner.studentId);
                        })
                      }
                    >
                      <LearnerAvatar
                        studentId={learner.studentId}
                        displayName={learner.displayName}
                        avatarColor={learner.avatarColor}
                        avatarPreset={learner.avatarEmoji}
                        size={40}
                        shape="circle"
                        style={viewTransitionStyle(`learner-avatar-${learner.studentId}`)}
                      />
                      <span className="pr-learner-main">
                        <span className="pr-strong">{learner.displayName}</span>
                        <span className="pr-meta">
                          Age {learner.ageGroup ?? 'Not set'} ·{' '}
                          {learner.lastAttemptAt
                            ? `Last activity ${formatDate(learner.lastAttemptAt)}`
                            : 'No activities recorded in this period'}
                        </span>
                      </span>
                      <span className="pr-learner-stat" title="Recorded sessions">
                        <span className="pr-learner-stat-val">
                          <Activity
                            size={13}
                            strokeWidth={2}
                            className="pr-cat--blue"
                            aria-hidden="true"
                          />
                          <span className="pr-strong">{learner.sessionsCount ?? 0}</span>
                        </span>
                        <span className="pr-meta">sessions</span>
                      </span>
                      <span className="pr-learner-stat" title="Activities completed">
                        <span className="pr-learner-stat-val">
                          <CheckCircle2
                            size={13}
                            strokeWidth={2}
                            className="pr-cat--green"
                            aria-hidden="true"
                          />
                          <span className="pr-strong">
                            {learner.completedCount}/{learner.attemptsCount}
                          </span>
                        </span>
                        <span className="pr-meta">completed</span>
                      </span>
                      <span className="pr-learner-stat" title="Weighted accuracy">
                        <span className="pr-learner-stat-val">
                          <Target
                            size={13}
                            strokeWidth={2}
                            className="pr-cat--indigo"
                            aria-hidden="true"
                          />
                          <span className="pr-strong">
                            {weighted !== null ? `${weighted}%` : 'No Data'}
                          </span>
                        </span>
                        <span className="pr-meta">accuracy</span>
                      </span>
                      <span className="pr-learner-stat" title="Educator observations">
                        <span className="pr-learner-stat-val">
                          <MessageSquareText
                            size={13}
                            strokeWidth={2}
                            className="pr-cat--amber"
                            aria-hidden="true"
                          />
                          <span className="pr-strong">{learner.notesCount ?? 0}</span>
                        </span>
                        <span className="pr-meta">notes</span>
                      </span>
                      <span className="pr-chevron" aria-hidden="true">
                        <ChevronRight size={18} strokeWidth={2} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </PullToRefresh>
    </div>
  );
}
