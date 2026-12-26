import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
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
import { RANGE_LABELS, formatDate, formatPercent, formatTime, initials } from './labels.js';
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

  // Follow the server's configured APP_TIMEZONE once loaded; fall back to default before first load.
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
      // Ensure older matched observations from global search are always visible in the report window.
      setRange('all');
    }
  }, [initialStudentId, initialWeek, initialAttemptId, navigationKey]);

  const loadOverview = useCallback(async () => {
    const requestId = ++overviewRequestIdRef.current;
    setIsLoading(true);
    setError(null);
    setWeekRefreshTick((t) => t + 1);
    try {
      const nextOverview = await progressService.getOverview(
        range,
        selectedWeek ? { week: selectedWeek } : undefined,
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
  }, [range, selectedWeek]);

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
    setRange(next);
    try {
      globalThis.localStorage?.setItem(RANGE_STORAGE_KEY, next);
    } catch {
      // Non-essential preference.
    }
  }

  async function handleDownloadWeeklySummaryPdf() {
    if (summaryPdfState === 'loading') return;
    setSummaryPdfState('loading');
    setExportError(null);
    try {
      await progressService.downloadEducatorWeeklySummaryPdf(activeExportWeek);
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
        'Completed Attempts',
        'Total Attempts',
        'Average Accuracy (%)',
        'Attempts Without Notes',
        'Last Activity',
      ],
      overview.learners.map((l) => [
        l.displayName,
        overview.periodLabel,
        l.completedCount,
        l.attemptsCount,
        l.averageAccuracy === null ? '' : Math.round(l.averageAccuracy),
        l.attemptsWithoutNotes,
        l.lastAttemptAt ?? '',
      ]),
    );
    const suffix = selectedWeek || range;
    triggerCsvDownload(csv, `mindspark-progress-${suffix}.csv`);
  }

  return (
    <div className="pr-panel">
      <div className="pr-toolbar pr-no-print">
        <div>
          <h1 className="pr-page-title">Progress reports</h1>
          <p className="pr-meta">
            Results are recorded automatically. Add observations to explain what the numbers
            can&apos;t.
          </p>
        </div>
        <div className="pr-toolbar-controls">
          <div className="pr-range" role="group" aria-label="Report period">
            {REPORT_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                className={`pr-range-btn ${!selectedWeek && range === r ? 'pr-range-btn--on' : ''}`}
                aria-pressed={!selectedWeek && range === r}
                onClick={() => changeRange(r)}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>

          <label className="pr-week-picker-wrap">
            <span className="pr-sr-only">Filter by ISO week (Mon–Sun)</span>
            <select
              aria-label="Filter by ISO week"
              className="ms-input pr-week-select"
              value={selectedWeek}
              onChange={(e) => setSelectedWeek(e.target.value)}
            >
              <option value="">Rolling range</option>
              {recentWeeks.map((opt) => (
                <option key={opt.week} value={opt.week}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {selectedId ? (
        <LearnerReport
          key={selectedId}
          user={user}
          studentId={selectedId}
          range={range}
          week={selectedWeek || undefined}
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
          <section className="ms-card" aria-labelledby="pr-overview-title" aria-busy={isLoading}>
            <div className="ms-card-header">
              <h2 id="pr-overview-title" className="ms-card-title">
                Learners
              </h2>
              <div className="pr-refresh">
                <span className="ms-card-meta">
                  {overview?.periodLabel ?? RANGE_LABELS[range]}
                  {loadedAt ? ` · Updated ${formatTime(loadedAt.toISOString())}` : ''}
                </span>
                <MorphButton
                  type="button"
                  state={summaryPdfState}
                  idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                  idleLabel={`Weekly Summary PDF (${activeExportWeek})`}
                  loadingLabel="Generating PDF…"
                  successLabel="Downloaded"
                  className="btn pr-small-btn"
                  onClick={() => void handleDownloadWeeklySummaryPdf()}
                />
                <MorphButton
                  type="button"
                  state={cohortPdfState}
                  idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                  idleLabel="Cohort Teaching PDF"
                  loadingLabel="Generating…"
                  successLabel="Downloaded"
                  className="btn pr-small-btn"
                  onClick={() => void handleDownloadCohortReportB()}
                />
                <button
                  type="button"
                  className="btn pr-small-btn ms-icon-inline"
                  onClick={handleExportCsv}
                  disabled={!overview || overview.learners.length === 0}
                >
                  <Download size={14} strokeWidth={2} aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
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

            {overview && overview.learners.length > 0 && (
              <ul className="pr-learner-list ms-handoff-reveal">
                {overview.learners.map((l) => (
                  <li key={l.studentId}>
                    <button
                      type="button"
                      className="pr-learner-row"
                      onClick={() => startMindSparkViewTransition(() => setSelectedId(l.studentId))}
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
                        <span className="pr-strong">{l.displayName}</span>
                        <span className="pr-meta">
                          {l.lastAttemptAt
                            ? `Last activity ${formatDate(l.lastAttemptAt)}`
                            : 'No activities in this period'}
                        </span>
                      </span>
                      <span className="pr-learner-stat">
                        <span className="pr-strong">
                          {l.completedCount} of {l.attemptsCount}
                        </span>
                        <span className="pr-meta">completed</span>
                      </span>
                      <span className="pr-learner-stat pr-learner-stat--secondary">
                        <span className="pr-strong">
                          {l.averageAccuracy === null ? '—' : formatPercent(l.averageAccuracy)}
                        </span>
                        <span className="pr-meta">accuracy</span>
                      </span>
                      <span className="pr-learner-stat pr-learner-stat--secondary">
                        {l.attemptsWithoutNotes > 0 ? (
                          <span className="ms-status-badge ms-status-badge--pending">
                            {l.attemptsWithoutNotes} without notes
                          </span>
                        ) : (
                          <span className="pr-meta">
                            {l.attemptsCount > 0 ? 'All observed' : ''}
                          </span>
                        )}
                      </span>
                      <span className="pr-chevron" aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </PullToRefresh>
      )}
    </div>
  );
}
