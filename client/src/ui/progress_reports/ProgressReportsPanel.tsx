import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { User } from '@shared/models/index.js';
import {
  REPORT_RANGES,
  type ProgressOverviewResponse,
  type ReportRange,
} from '@shared/types/index.js';
import {
  DEFAULT_REPORT_TIMEZONE,
  formatIsoWeek,
  listRecentIsoWeeks,
} from '@shared/utils/reportWindow.js';
import { buildCsvDocument, triggerCsvDownload } from '@shared/utils/csvExport.js';
import { weightedRoundedPct } from '@shared/utils/reportingMetrics.js';
import { progressService, type DeviceSyncStatus } from '@service/progress_service/index.js';
import { analyticsService } from '@service/analytics_service/index.js';
import {
  MorphButton,
  PullToRefresh,
  SkeletonRowList,
  startMindSparkViewTransition,
  viewTransitionStyle,
  type MorphState,
} from '@ui/motion/index.js';
import { DeviceSyncPanel } from './DeviceSyncPanel.js';
import { LearnerReport } from './LearnerReport.js';
import { RANGE_LABELS, formatDate, formatShortDate, formatTime, initials } from './labels.js';
import './ProgressReports.css';

interface ProgressReportsPanelProps {
  user: User;
  /** Open this learner's report directly (e.g. from the dashboard or search/notifications). */
  initialStudentId?: string;
  /** Preselect an ISO week (YYYY-Www), e.g. from a weekly report notification. */
  initialWeek?: string;
  /** Highlight a specific attempt (e.g. when opening an educator observation from search). */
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
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | undefined>(initialStudentId);
  const [focusedAttemptId, setFocusedAttemptId] = useState<string | undefined>(initialAttemptId);
  const [overview, setOverview] = useState<ProgressOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [summaryPdfState, setSummaryPdfState] = useState<MorphState>('idle');
  const [cohortPdfState, setCohortPdfState] = useState<MorphState>('idle');
  const [exportError, setExportError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [weekRefreshTick, setWeekRefreshTick] = useState<number>(0);
  const [deviceSync, setDeviceSync] = useState<DeviceSyncStatus>(() =>
    progressService.getDeviceSyncStatus(),
  );
  const overviewRequestIdRef = useRef<number>(0);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const resolvedTimeZone = overview?.timeZone ?? DEFAULT_REPORT_TIMEZONE;
  const currentIsoWeek = formatIsoWeek(new Date(), resolvedTimeZone);
  const recentWeeks = useMemo(
    () => listRecentIsoWeeks(12, new Date(), resolvedTimeZone),
    [resolvedTimeZone, currentIsoWeek, weekRefreshTick],
  );
  const activeExportWeek = selectedWeek || currentIsoWeek;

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

  useEffect(() => {
    if (!exportMenuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setExportMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  const loadOverview = useCallback(async () => {
    const requestId = ++overviewRequestIdRef.current;
    setIsLoading(true);
    setError(null);
    setWeekRefreshTick((t) => t + 1);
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
    if (!selectedId) void loadOverview();
    return () => {
      overviewRequestIdRef.current += 1;
    };
  }, [selectedId, loadOverview]);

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

  async function handleDownloadWeeklySummaryPdf() {
    if (summaryPdfState === 'loading') return;
    setSummaryPdfState('loading');
    setExportError(null);
    try {
      await progressService.downloadEducatorWeeklySummaryPdf(activeExportWeek, resolvedTimeZone);
      setSummaryPdfState('success');
      window.setTimeout(() => setSummaryPdfState('idle'), 1800);
    } catch (err) {
      setSummaryPdfState('error');
      window.setTimeout(() => setSummaryPdfState('idle'), 2200);
      setExportError(err instanceof Error ? err.message : 'Unable to generate weekly summary PDF.');
    }
  }

  async function handleDownloadCohortReportB() {
    if (cohortPdfState === 'loading') return;
    setCohortPdfState('loading');
    setExportError(null);
    try {
      await analyticsService.downloadCohortTeachingPdf({
        range,
        week: selectedWeek || undefined,
        tz: resolvedTimeZone,
      });
      setCohortPdfState('success');
      window.setTimeout(() => setCohortPdfState('idle'), 1800);
    } catch (err) {
      setCohortPdfState('error');
      window.setTimeout(() => setCohortPdfState('idle'), 2200);
      setExportError(
        err instanceof Error ? err.message : 'Unable to generate cohort teaching PDF.',
      );
    }
  }

  function handleExportCsv() {
    if (!overview || overview.learners.length === 0) return;
    const csv = buildCsvDocument(
      [
        'Learner',
        'Period',
        'Sessions Recorded',
        'Completed Attempts',
        'Started Attempts',
        'Correct Responses',
        'Total Scored Responses',
        'Weighted Accuracy (%)',
        'Observations Recorded',
        'Attempts Without Notes',
        'Last Activity',
      ],
      overview.learners.map((l) => {
        const weighted =
          typeof l.totalQuestions === 'number' && l.totalQuestions > 0
            ? weightedRoundedPct(l.totalCorrect ?? 0, l.totalQuestions)
            : l.averageAccuracy !== null
              ? Math.round(l.averageAccuracy)
              : null;
        return [
          l.displayName,
          overview.periodLabel ?? RANGE_LABELS[range],
          l.sessionsCount ?? 0,
          l.completedCount,
          l.attemptsCount,
          l.totalCorrect ?? '',
          l.totalQuestions ?? '',
          weighted ?? '',
          l.notesCount ?? '',
          l.attemptsWithoutNotes,
          l.lastAttemptAt ?? '',
        ];
      }),
    );
    const suffix =
      appliedStartDate && appliedEndDate
        ? `${appliedStartDate}_to_${appliedEndDate}`
        : selectedWeek || range;
    triggerCsvDownload(csv, `mindspark-progress-${suffix}.csv`);
    setExportMenuOpen(false);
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

  const summaryTotals = useMemo(() => {
    if (!overview) {
      return {
        activeLearnersCount: 0,
        totalLearnersCount: 0,
        sessionsCount: 0,
        completedAttempts: 0,
        totalAttempts: 0,
        observationsCount: 0,
      };
    }
    if (overview.totals) return overview.totals;
    return {
      activeLearnersCount: overview.learners.filter((l) => l.attemptsCount > 0).length,
      totalLearnersCount: overview.learners.length,
      sessionsCount: overview.learners.reduce((s, l) => s + (l.sessionsCount ?? 0), 0),
      completedAttempts: overview.learners.reduce((s, l) => s + l.completedCount, 0),
      totalAttempts: overview.learners.reduce((s, l) => s + l.attemptsCount, 0),
      observationsCount: overview.learners.reduce((s, l) => s + (l.notesCount ?? 0), 0),
    };
  }, [overview]);

  const hasCustomApplied = Boolean(appliedStartDate && appliedEndDate);

  return (
    <div className="pr-panel">
      <div className="pr-toolbar pr-no-print">
        <div>
          <h1 className="pr-page-title">Progress reports</h1>
          <p className="pr-meta">
            Results are recorded automatically. Add observations to explain learning context.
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

          <label className="pr-week-picker-wrap">
            <span className="pr-sr-only">Filter by ISO week</span>
            <select
              aria-label="Filter by ISO week"
              className="ms-input pr-week-select"
              value={selectedWeek}
              onChange={(e) => {
                setAppliedStartDate('');
                setAppliedEndDate('');
                setCustomOpen(false);
                setSelectedWeek(e.target.value);
              }}
            >
              <option value="">Rolling range</option>
              {recentWeeks.map((opt) => (
                <option key={opt.week} value={opt.week}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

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
        </div>
      </div>

      {customOpen && !selectedId && (
        <div
          className="ms-card pr-custom-range-bar pr-no-print"
          role="region"
          aria-label="Custom date range"
        >
          <label className="pr-date-field">
            <span className="pr-meta">Start date</span>
            <input
              type="date"
              className="ms-input"
              value={draftStartDate}
              onChange={(e) => setDraftStartDate(e.target.value)}
            />
          </label>
          <label className="pr-date-field">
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
            <button type="button" className="btn pr-small-btn" onClick={() => changeRange(range)}>
              Clear custom
            </button>
          )}
        </div>
      )}

      {selectedId ? (
        <LearnerReport
          key={selectedId}
          user={user}
          studentId={selectedId}
          range={range}
          week={selectedWeek || undefined}
          startDate={appliedStartDate || undefined}
          endDate={appliedEndDate || undefined}
          timeZone={overview?.timeZone}
          focusAttemptId={focusedAttemptId}
          onBack={() => {
            startMindSparkViewTransition(() => {
              setSelectedId(undefined);
              setFocusedAttemptId(undefined);
            });
          }}
        />
      ) : (
        <PullToRefresh onRefresh={loadOverview}>
          <DeviceSyncPanel status={deviceSync} learnerName={learnerName} onSyncNow={syncNow} />

          {/* Compact 4-Metric Evidence Summary Strip (Actual recorded totals, no cross-learner averages) */}
          {overview && (
            <section className="pr-overview-strip" aria-label="Reporting period totals">
              <div className="pr-overview-metric">
                <span className="pr-overview-label">Active learners</span>
                <span className="pr-overview-value">
                  {summaryTotals.activeLearnersCount} of {summaryTotals.totalLearnersCount}
                </span>
                <span className="pr-meta">With recorded data</span>
              </div>
              <div className="pr-overview-metric">
                <span className="pr-overview-label">Sessions recorded</span>
                <span className="pr-overview-value">{summaryTotals.sessionsCount}</span>
                <span className="pr-meta">Distinct learning sessions</span>
              </div>
              <div className="pr-overview-metric">
                <span className="pr-overview-label">Activities completed</span>
                <span className="pr-overview-value">
                  {summaryTotals.completedAttempts} / {summaryTotals.totalAttempts}
                </span>
                <span className="pr-meta">
                  {summaryTotals.totalAttempts > 0
                    ? `${weightedRoundedPct(summaryTotals.completedAttempts, summaryTotals.totalAttempts) ?? 0}% completion`
                    : 'No started attempts'}
                </span>
              </div>
              <div className="pr-overview-metric">
                <span className="pr-overview-label">Educator observations</span>
                <span className="pr-overview-value">{summaryTotals.observationsCount}</span>
                <span className="pr-meta">Recorded educator notes</span>
              </div>
            </section>
          )}

          <section className="ms-card" aria-labelledby="pr-overview-title" aria-busy={isLoading}>
            <div className="ms-card-header pr-overview-card-header">
              <div>
                <h2 id="pr-overview-title" className="ms-card-title">
                  Assigned learners
                </h2>
                <span className="ms-card-meta">
                  {overview?.periodLabel ?? RANGE_LABELS[range]}
                  {loadedAt ? ` · Updated ${formatTime(loadedAt.toISOString())}` : ''}
                </span>
              </div>

              <div className="pr-refresh">
                <label className="pr-search-wrap">
                  <Search size={15} strokeWidth={2} className="pr-search-icon" aria-hidden="true" />
                  <span className="pr-sr-only">Search learners</span>
                  <input
                    type="search"
                    className="ms-input pr-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search learners..."
                    aria-label="Search learners"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="pr-search-clear"
                      aria-label="Clear learner search"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  )}
                </label>

                <div className="pr-export-menu-wrap" ref={exportMenuRef}>
                  <button
                    type="button"
                    className="btn pr-small-btn ms-icon-inline"
                    aria-haspopup="menu"
                    aria-expanded={exportMenuOpen}
                    onClick={() => setExportMenuOpen((o) => !o)}
                  >
                    <Download size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Exports</span>
                    <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
                  </button>

                  {exportMenuOpen && (
                    <div className="pr-export-menu" role="menu" aria-label="Report exports">
                      <MorphButton
                        type="button"
                        role="menuitem"
                        state={summaryPdfState}
                        idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                        idleLabel={`Weekly Summary PDF (${activeExportWeek})`}
                        loadingLabel="Generating PDF…"
                        successLabel="Downloaded"
                        className="pr-export-menu-item"
                        onClick={() => void handleDownloadWeeklySummaryPdf()}
                      />
                      <MorphButton
                        type="button"
                        role="menuitem"
                        state={cohortPdfState}
                        idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                        idleLabel="Cohort Teaching PDF"
                        loadingLabel="Generating…"
                        successLabel="Downloaded"
                        className="pr-export-menu-item"
                        onClick={() => void handleDownloadCohortReportB()}
                      />
                      <button
                        type="button"
                        role="menuitem"
                        className="pr-export-menu-item"
                        onClick={handleExportCsv}
                        disabled={!overview || overview.learners.length === 0}
                      >
                        <FileSpreadsheet size={14} strokeWidth={2} aria-hidden="true" />
                        <span>Export CSV</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn pr-small-btn ms-icon-inline"
                  onClick={() => void loadOverview()}
                  disabled={isLoading}
                  aria-busy={isLoading}
                >
                  <RefreshCw
                    size={14}
                    strokeWidth={2}
                    className={isLoading ? 'ms-morph-spinner' : undefined}
                    aria-hidden="true"
                  />
                  <span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
                </button>
              </div>
            </div>

            {exportError && (
              <div role="alert" className="ms-alert-error" style={{ marginBottom: '12px' }}>
                {exportError}
              </div>
            )}

            {error && (
              <div role="alert" className="ms-alert-error pr-row">
                <span>{error}</span>
                <button type="button" className="btn" onClick={() => void loadOverview()}>
                  Try again
                </button>
              </div>
            )}

            {!overview && isLoading && <SkeletonRowList rows={4} label="Loading learners" />}

            {overview && overview.learners.length === 0 && (
              <p className="pr-meta">No learners are assigned to you yet.</p>
            )}

            {overview && overview.learners.length > 0 && filteredLearners.length === 0 && (
              <p className="pr-meta">No assigned learners match &ldquo;{searchQuery}&rdquo;.</p>
            )}

            {overview && filteredLearners.length > 0 && (
              <ul className="pr-learner-list ms-handoff-reveal">
                {filteredLearners.map((l) => {
                  return (
                    <li key={l.studentId}>
                      <button
                        type="button"
                        className="pr-learner-row"
                        onClick={() =>
                          startMindSparkViewTransition(() => setSelectedId(l.studentId))
                        }
                      >
                        <span
                          className="ms-avatar-circle"
                          style={{
                            background: l.avatarColor,
                            ...viewTransitionStyle(`learner-avatar-${l.studentId}`),
                          }}
                          aria-hidden="true"
                        >
                          {initials(l.displayName)}
                        </span>

                        <span className="pr-learner-row-main">
                          <span className="pr-learner-name-line">
                            <span className="pr-strong">{l.displayName}</span>
                            {l.ageGroup && <span className="pr-stage-pill">Age {l.ageGroup}</span>}
                          </span>
                          <span className="pr-meta">
                            {l.lastAttemptAt
                              ? `Last activity ${formatDate(l.lastAttemptAt)}`
                              : 'No activities recorded in this period'}
                            {l.goalProgressLabel ? ` · ${l.goalProgressLabel}` : ''}
                          </span>
                        </span>

                        <span className="pr-learner-stat">
                          <span className="pr-strong">{l.sessionsCount ?? 0}</span>
                          <span className="pr-meta">sessions</span>
                        </span>

                        <span className="pr-learner-stat">
                          <span className="pr-strong">
                            {l.completedCount} of {l.attemptsCount}
                          </span>
                          <span className="pr-meta">completed</span>
                        </span>

                        <span className="pr-learner-stat pr-learner-stat--secondary">
                          <span className="pr-strong">
                            {l.lastObservationAt
                              ? formatShortDate(l.lastObservationAt)
                              : 'No notes'}
                          </span>
                          <span className="pr-meta">
                            {l.attemptsWithoutNotes > 0
                              ? `${l.attemptsWithoutNotes} awaiting note`
                              : 'Latest note'}
                          </span>
                        </span>

                        <span className="pr-view-report-pill">
                          <span>View Report</span>
                          <ChevronRight size={15} strokeWidth={2.2} aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </PullToRefresh>
      )}
    </div>
  );
}
