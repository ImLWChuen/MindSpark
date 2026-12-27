import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Download,
  Edit3,
  HeartHandshake,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trash2,
} from 'lucide-react';
import type {
  DifficultyLevel,
  EducatorNote,
  SessionComparisonEntry,
  User,
} from '@shared/models/index.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import type {
  LearningGoalProgressSummary,
  ReportNarrativeSummary,
  ReportRange,
  StudentProgressReport,
} from '@shared/types/index.js';
import { DEFAULT_REPORT_TIMEZONE, formatIsoWeek } from '@shared/utils/reportWindow.js';
import {
  buildDeterministicNarrativeSummary,
  computeAssistanceBreakdown,
  countDistinctSessions,
  summarizeSkillDomains,
  summarizeStudentAccommodations,
  weightedRoundedPct,
  type ReportMetricAttemptInput,
} from '@shared/utils/reportingMetrics.js';
import { progressService, type DeviceSyncStatus } from '@service/progress_service/index.js';
import { analyticsService } from '@service/analytics_service/index.js';
import {
  MorphButton,
  PullToRefresh,
  ReportSkeleton,
  SwipeableRow,
  useToast,
  viewTransitionStyle,
  type MorphState,
} from '@ui/motion/index.js';
import { AccuracyChart } from './AccuracyChart.js';
import { ComparisonDialog } from './ComparisonDialog.js';
import { DeviceSyncPanel } from './DeviceSyncPanel.js';
import { GoalDialog } from './GoalDialog.js';
import { ObservationDialog } from './ObservationDialog.js';
import {
  ASSISTANCE_INFO,
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  GOAL_STATUS_INFO,
  RANGE_LABELS,
  STATUS_LABELS,
  axisLabels,
  formatDate,
  formatPercent,
  formatShortDate,
  formatTime,
  initials,
  scoreLabel,
  trendLabel,
} from './labels.js';

interface LearnerReportProps {
  user: User;
  studentId: string;
  range: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  focusAttemptId?: string;
  onBack: () => void;
}

type ReportAudience = 'educator' | 'parent';
type ParentLang = 'en' | 'ms';

export function LearnerReport({
  user,
  studentId,
  range,
  week,
  startDate,
  endDate,
  timeZone,
  focusAttemptId,
  onBack,
}: LearnerReportProps) {
  const [report, setReport] = useState<StudentProgressReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [audience, setAudience] = useState<ReportAudience>('educator');
  const [parentLang, setParentLang] = useState<ParentLang>('en');

  const [pdfState, setPdfState] = useState<MorphState>('idle');
  const [twoPagePdfState, setTwoPagePdfState] = useState<MorphState>('idle');
  const [parentPdfState, setParentPdfState] = useState<MorphState>('idle');
  const [moreExportsOpen, setMoreExportsOpen] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(() => new Set());
  const { pushUndoToast } = useToast();
  const [deviceSync, setDeviceSync] = useState<DeviceSyncStatus>(() =>
    progressService.getDeviceSyncStatus(studentId),
  );
  const pending = deviceSync.notes;
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const [noteTarget, setNoteTarget] = useState<{
    attempt: SessionComparisonEntry;
    editingNote?: EducatorNote | null;
  } | null>(null);
  const [compareTarget, setCompareTarget] = useState<{
    activityId: string;
    activityTitle: string;
    difficulty: DifficultyLevel;
  } | null>(null);
  const [goalDialogTarget, setGoalDialogTarget] = useState<{
    open: boolean;
    goal?: LearningGoalProgressSummary | null;
  }>({ open: false });

  const [showTechProfile, setShowTechProfile] = useState(false);
  const [showMixedChart, setShowMixedChart] = useState(false);
  const [editingNarrative, setEditingNarrative] = useState(false);
  const [narrativeDraft, setNarrativeDraft] = useState<ReportNarrativeSummary | null>(null);
  const [savingNarrative, setSavingNarrative] = useState(false);

  const [selectedPracticeCodes, setSelectedPracticeCodes] = useState<string[]>([]);
  const [savingPractice, setSavingPractice] = useState(false);

  // Session history filters & accordion expansion
  const [filterActivityId, setFilterActivityId] = useState<string>('');
  const [filterSkill, setFilterSkill] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [expandedSessionKeys, setExpandedSessionKeys] = useState<Set<string>>(() => new Set());
  const [showAllSessions, setShowAllSessions] = useState(false);

  const loadRequestIdRef = useRef(0);
  const moreExportsRef = useRef<HTMLDivElement>(null);

  const effectiveTimeZone = report?.timeZone ?? timeZone ?? DEFAULT_REPORT_TIMEZONE;
  const exportWeek = week ?? formatIsoWeek(new Date(), effectiveTimeZone);
  const isFixedWeekMismatch = Boolean(week && (!report || report.week !== week));

  useEffect(() => {
    if (!moreExportsOpen) return;
    function onDocClick(e: MouseEvent) {
      if (moreExportsRef.current && !moreExportsRef.current.contains(e.target as Node)) {
        setMoreExportsOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMoreExportsOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreExportsOpen]);

  const load = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const nextReport = await progressService.getStudentReport(
        studentId,
        range,
        startDate && endDate
          ? { startDate, endDate, ...(timeZone ? { tz: timeZone } : {}) }
          : week
            ? { week, ...(timeZone ? { tz: timeZone } : {}) }
            : timeZone
              ? { tz: timeZone }
              : undefined,
      );
      if (requestId !== loadRequestIdRef.current) return;
      setReport(nextReport);
      setLoadedAt(new Date());

      // Default newest 2 sessions expanded cleanly
      setExpandedSessionKeys(new Set(nextReport.sessions.slice(0, 2).map((s) => s.key)));

      // Seed practice selection from server approvals
      const recs = nextReport.homePracticeRecommendations ?? [];
      const approved = recs.filter((r) => r.approvedForParents).map((r) => r.code);
      setSelectedPracticeCodes(
        approved.length > 0 ? approved : recs.slice(0, 2).map((r) => r.code),
      );
    } catch (err) {
      if (requestId !== loadRequestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load this progress report.');
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setIsLoading(false);
        setDeviceSync(progressService.getDeviceSyncStatus(studentId));
      }
    }
  }, [studentId, range, week, startDate, endDate, timeZone]);

  const syncNow = useCallback(async () => {
    const result = await progressService.syncNow();
    setDeviceSync(progressService.getDeviceSyncStatus(studentId));
    const synced = result.syncedAttempts + result.syncedNotes;
    if (synced > 0) {
      setSyncMessage(
        result.remaining === 0
          ? `Synced ${synced} ${synced === 1 ? 'result' : 'results'} from this device.`
          : `Synced ${synced}, ${result.remaining} still waiting on this device.`,
      );
      await load();
    }
    return result;
  }, [studentId, load]);

  const syncPending = useCallback(async () => {
    const status = progressService.getDeviceSyncStatus(studentId);
    if (status.attempts.length + status.notes.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    await syncNow();
  }, [studentId, syncNow]);

  useEffect(() => {
    void load();
    return () => {
      loadRequestIdRef.current += 1;
    };
  }, [load]);

  useEffect(() => {
    void syncPending();
    function onOnline() {
      void syncPending();
    }
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncPending]);

  const sessionsChronological = useMemo(
    () => (report ? [...report.sessions].reverse().filter((s) => s.completedCount > 0) : []),
    [report],
  );

  const attemptsById = useMemo(() => {
    const map = new Map<string, SessionComparisonEntry>();
    report?.recentAttempts.forEach((a) => map.set(a.attemptId, a));
    return map;
  }, [report]);

  useEffect(() => {
    if (!focusAttemptId || !report) return;
    const ownerSession = report.sessions.find((s) => s.attemptIds.includes(focusAttemptId));
    if (ownerSession) {
      setExpandedSessionKeys((prev) => new Set([...prev, ownerSession.key]));
    }
    const el = document.getElementById(`pr-attempt-${focusAttemptId}`);
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [focusAttemptId, report]);

  function handleDeleteNote(noteId: string) {
    setPendingDeleteIds((prev) => {
      const next = new Set(prev);
      next.add(noteId);
      return next;
    });

    pushUndoToast({
      title: 'Observation removed',
      description: 'Click Undo within 5 seconds to keep this educator note.',
      tone: 'info',
      durationMs: 5000,
      onCommit: async () => {
        await progressService.deleteNote(noteId);
        setPendingDeleteIds((prev) => {
          const next = new Set(prev);
          next.delete(noteId);
          return next;
        });
        await load();
      },
      onUndo: () => {
        setPendingDeleteIds((prev) => {
          const next = new Set(prev);
          next.delete(noteId);
          return next;
        });
      },
      commitErrorTitle: 'Unable to remove observation',
    });
  }

  async function handleDownloadWeeklyPdf() {
    if (!report || pdfState === 'loading' || isFixedWeekMismatch) return;
    setPdfState('loading');
    setPdfError(null);
    try {
      await progressService.downloadStudentWeeklyPdf(
        studentId,
        exportWeek,
        report.student.displayName,
        effectiveTimeZone,
      );
      setPdfState('success');
      window.setTimeout(() => setPdfState('idle'), 1800);
    } catch (err) {
      setPdfState('error');
      window.setTimeout(() => setPdfState('idle'), 2200);
      setPdfError(err instanceof Error ? err.message : 'Unable to generate weekly PDF report.');
    }
  }

  async function handleDownloadTwoPageReportA() {
    if (!report || twoPagePdfState === 'loading' || isFixedWeekMismatch) return;
    setTwoPagePdfState('loading');
    setPdfError(null);
    try {
      await analyticsService.downloadIndividualTwoPagePdf(studentId, report.student.displayName, {
        range,
        week,
        tz: effectiveTimeZone,
      });
      setTwoPagePdfState('success');
      window.setTimeout(() => setTwoPagePdfState('idle'), 1800);
    } catch (err) {
      setTwoPagePdfState('error');
      window.setTimeout(() => setTwoPagePdfState('idle'), 2200);
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate 2-page individual PDF report.',
      );
    }
  }

  async function handleDownloadParentPdf() {
    if (!report || parentPdfState === 'loading' || isFixedWeekMismatch) return;
    setParentPdfState('loading');
    setPdfError(null);
    try {
      await progressService.downloadParentSummaryPdf(studentId, report.student.displayName, {
        range,
        week,
        startDate,
        endDate,
        tz: effectiveTimeZone,
        lang: parentLang,
      });
      setParentPdfState('success');
      window.setTimeout(() => setParentPdfState('idle'), 1800);
    } catch (err) {
      setParentPdfState('error');
      window.setTimeout(() => setParentPdfState('idle'), 2200);
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate family summary PDF report.',
      );
    }
  }

  function handlePrintReport() {
    if (isFixedWeekMismatch) return;
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  async function handleSaveNarrative() {
    if (!narrativeDraft || savingNarrative) return;
    setSavingNarrative(true);
    setPdfError(null);
    try {
      await progressService.updateReportSettings(studentId, {
        customNarrative: narrativeDraft,
      });
      setEditingNarrative(false);
      setSyncMessage('Learning highlights updated.');
      await load();
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to save report summary.');
    } finally {
      setSavingNarrative(false);
    }
  }

  async function handleApproveHomePractice(approved: boolean) {
    if (savingPractice) return;
    setSavingPractice(true);
    setPdfError(null);
    try {
      await progressService.updateReportSettings(studentId, {
        approvedHomePracticeCodes: selectedPracticeCodes,
        homePracticeApprovedForParents: approved,
      });
      setSyncMessage(
        approved
          ? 'Home practice recommendations approved for family sharing.'
          : 'Family home practice sharing paused.',
      );
      await load();
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to save home practice approval.');
    } finally {
      setSavingPractice(false);
    }
  }

  if (isLoading && !report) {
    return <ReportSkeleton />;
  }

  if (error && !report) {
    return (
      <div className="pr-stack">
        <DeviceSyncPanel status={deviceSync} onSyncNow={syncNow} />
        <section className="ms-card">
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
          <div className="pr-row">
            <button type="button" className="btn" onClick={onBack}>
              Back to all learners
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Try again
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!report) return null;

  const { student, summary, rewards } = report;
  const periodDisplay = report.periodLabel ?? RANGE_LABELS[range];

  // Safe local derived metrics via shared reportingMetrics when optional API fields are omitted (e.g. unit mocks)
  const metricAttemptInputs: ReportMetricAttemptInput[] = report.recentAttempts.map((a) => ({
    id: a.attemptId,
    sessionId: a.sessionId,
    activityId: a.activityId,
    activityCode: a.activityCode,
    activityTitle: a.activityTitle,
    activityType: a.activityType,
    skillCategory: a.skillCategory,
    subject: a.subject,
    difficulty: a.difficulty,
    status: a.status,
    accuracy: a.accuracy,
    correctCount: a.correctCount,
    totalQuestions: a.totalQuestions,
    retries: a.retries,
    startedAt: a.startedAt,
    completedAt: a.completedAt,
    educatorNotes: a.educatorNotes,
  }));

  const distinctSessionsCount =
    summary.sessionsCount ?? countDistinctSessions(metricAttemptInputs, effectiveTimeZone);
  const weightedAccPct = weightedRoundedPct(summary.totalCorrect, summary.totalQuestions);
  const completionPct = weightedRoundedPct(summary.completedAttempts, summary.totalAttempts);

  const baseAssistance = computeAssistanceBreakdown(metricAttemptInputs);
  const assistance =
    report.assistanceBreakdown ??
    ((summary.knownAssistanceCount ?? 0) > 0 && baseAssistance.knownAssistanceResponses === 0
      ? {
          ...baseAssistance,
          knownAssistanceResponses: summary.knownAssistanceCount ?? 0,
          missingAssistanceResponses: summary.missingAssistanceCount ?? 0,
          independentResponses: summary.independentCount ?? 0,
          independentRatePct: summary.independentRatePct ?? null,
          retryResponses: summary.retryResponsesCount ?? 0,
          retryRatePct: summary.retryRatePct ?? null,
        }
      : baseAssistance);
  const independentPct = weightedRoundedPct(
    assistance.independentResponses,
    assistance.knownAssistanceResponses,
  );
  const goals = report.learningGoals ?? [];
  const domains =
    report.skillDomains ?? summarizeSkillDomains(metricAttemptInputs, goals, effectiveTimeZone);
  const accommodations = report.accommodationsSummary ?? summarizeStudentAccommodations(student);
  const narrative =
    report.narrativeSummary ??
    buildDeterministicNarrativeSummary({
      displayName: student.displayName,
      sessionsCount: distinctSessionsCount,
      completedAttempts: summary.completedAttempts,
      totalAttempts: summary.totalAttempts,
      totalCorrect: summary.totalCorrect,
      totalQuestions: summary.totalQuestions,
      assistance,
      domains,
      goals,
    });

  const unlockedStickerNames = rewards.badges.map((code) => {
    const found = STICKER_CATALOG.find((s) => s.code === code);
    return found ? found.name : code;
  });

  // Filtered session list for Section E
  const filteredSessions = report.sessions
    .map((session) => {
      const matchingIds = session.attemptIds.filter((id) => {
        const att = attemptsById.get(id);
        if (!att) return false;
        if (filterActivityId && att.activityId !== filterActivityId) return false;
        if (filterSkill && att.activityType !== filterSkill) return false;
        if (filterDate && !att.startedAt.startsWith(filterDate)) return false;
        return true;
      });
      return { session, matchingIds };
    })
    .filter((entry) => entry.matchingIds.length > 0);

  const visibleSessions = showAllSessions ? filteredSessions : filteredSessions.slice(0, 6);
  const homePracticeList = report.homePracticeRecommendations ?? [];
  const approvedPracticeList = homePracticeList.filter((h) => h.approvedForParents);

  const sensoryCfg = student.preferences.sensoryConfig;

  return (
    <PullToRefresh onRefresh={load}>
      <div className="pr-stack pr-report ms-handoff-reveal">
        {/* Structured A4 Print Header */}
        <header className="pr-print-header" aria-hidden="true">
          <div className="pr-print-brand-row">
            <div className="ms-wordmark pr-print-logo">
              <img
                src="/assets/mindspark-logo-icon.svg"
                alt=""
                aria-hidden="true"
                className="ms-wordmark-icon-img"
              />
              <span className="ms-wordmark-text">MindSpark</span>
            </div>
            <span className="pr-print-centre">
              PPDK USM ·{' '}
              {audience === 'parent' ? 'Family Progress Summary' : 'Educator Progress Report'}
            </span>
          </div>
          <div className="pr-print-meta-grid">
            <div>
              <strong>Learner:</strong> {student.displayName}
              {student.ageGroup ? ` · Age ${student.ageGroup}` : ''}
              {student.schoolLevel ? ` · ${student.schoolLevel}` : ''}
            </div>
            <div>
              <strong>Reporting period:</strong> {periodDisplay}
              {report.timeZone ? ` (${report.timeZone})` : ''}
            </div>
            <div>
              <strong>Prepared by:</strong> {user.fullName}
            </div>
            <div>
              <strong>Generated:</strong> {formatDate(report.generatedAt)},{' '}
              {formatTime(report.generatedAt)} · Confidential Learner Record
            </div>
          </div>
        </header>

        {/* Top Report Header & View Switcher */}
        <div className="pr-learner-head">
          <div className="pr-head-top-row pr-no-print">
            <button type="button" className="ms-link-btn pr-back ms-icon-inline" onClick={onBack}>
              <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
              <span>All learners</span>
            </button>

            <div className="pr-audience-controls">
              <div className="pr-range" role="tablist" aria-label="Report audience">
                <button
                  type="button"
                  role="tab"
                  aria-selected={audience === 'educator'}
                  className={`pr-range-btn ${audience === 'educator' ? 'pr-range-btn--on' : ''}`}
                  onClick={() => setAudience('educator')}
                >
                  Educator Detail
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={audience === 'parent'}
                  className={`pr-range-btn ${audience === 'parent' ? 'pr-range-btn--on' : ''}`}
                  onClick={() => setAudience('parent')}
                >
                  Parent Summary
                </button>
              </div>

              {audience === 'parent' && (
                <div className="pr-range" role="group" aria-label="Family report language">
                  <button
                    type="button"
                    className={`pr-range-btn ${parentLang === 'en' ? 'pr-range-btn--on' : ''}`}
                    aria-pressed={parentLang === 'en'}
                    onClick={() => setParentLang('en')}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    className={`pr-range-btn ${parentLang === 'ms' ? 'pr-range-btn--on' : ''}`}
                    aria-pressed={parentLang === 'ms'}
                    onClick={() => setParentLang('ms')}
                  >
                    BM
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pr-learner-id">
            <span
              className="ms-avatar-card pr-no-print"
              style={{
                background: student.avatarColor,
                ...viewTransitionStyle(`learner-avatar-${student.id}`),
              }}
              aria-hidden="true"
            >
              {initials(student.displayName)}
            </span>

            <div>
              <h2 className="pr-learner-name">{student.displayName}</h2>
              <p className="pr-meta">
                {student.ageGroup ? `Age ${student.ageGroup} · ` : ''}
                {student.schoolLevel ? `${student.schoolLevel} · ` : ''}
                {periodDisplay}
                {summary.lastSessionAt
                  ? ` · Last activity ${formatDate(summary.lastSessionAt)}`
                  : ''}
              </p>
            </div>

            <div className="pr-refresh pr-no-print">
              <button
                type="button"
                className="btn pr-small-btn ms-icon-inline"
                onClick={handlePrintReport}
                disabled={isFixedWeekMismatch}
              >
                <Printer size={14} strokeWidth={2} aria-hidden="true" />
                <span>Print Report</span>
              </button>

              <MorphButton
                type="button"
                state={pdfState}
                idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                idleLabel={`Weekly PDF (${exportWeek})`}
                loadingLabel="Generating PDF…"
                successLabel="Downloaded"
                className="btn btn-primary pr-small-btn"
                onClick={() => void handleDownloadWeeklyPdf()}
                disabled={isFixedWeekMismatch}
              />

              <div className="pr-export-menu-wrap" ref={moreExportsRef}>
                <button
                  type="button"
                  className="btn pr-small-btn ms-icon-inline"
                  aria-haspopup="menu"
                  aria-expanded={moreExportsOpen}
                  onClick={() => setMoreExportsOpen((o) => !o)}
                >
                  <span>More PDFs</span>
                  <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
                </button>
                {moreExportsOpen && (
                  <div className="pr-export-menu" role="menu" aria-label="Additional PDF formats">
                    <MorphButton
                      type="button"
                      role="menuitem"
                      state={twoPagePdfState}
                      idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                      idleLabel="Educator 2-Page PDF"
                      loadingLabel="Generating…"
                      successLabel="Downloaded"
                      className="pr-export-menu-item"
                      onClick={() => void handleDownloadTwoPageReportA()}
                      disabled={isFixedWeekMismatch}
                    />
                    <MorphButton
                      type="button"
                      role="menuitem"
                      state={parentPdfState}
                      idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                      idleLabel={`Parent Summary PDF (${parentLang.toUpperCase()})`}
                      loadingLabel="Generating…"
                      successLabel="Downloaded"
                      className="pr-export-menu-item"
                      onClick={() => void handleDownloadParentPdf()}
                      disabled={isFixedWeekMismatch}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn pr-small-btn ms-icon-inline"
                onClick={() => void load()}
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

              {loadedAt && (
                <span className="pr-meta" aria-live="polite">
                  Updated {formatTime(loadedAt.toISOString())}
                </span>
              )}
            </div>
          </div>
        </div>

        {pdfError && (
          <div role="alert" className="ms-alert-error pr-no-print">
            {pdfError}
          </div>
        )}

        <DeviceSyncPanel
          status={deviceSync}
          activityTitle={(id) => report.activities.find((a) => a.activityId === id)?.activityTitle}
          onSyncNow={syncNow}
        />

        <p className="pr-sr-only" aria-live="polite">
          {syncMessage ?? ''}
        </p>
        {syncMessage && (
          <p className="pr-sync pr-sync--done ms-icon-inline">
            <Check size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{syncMessage}</span>
          </p>
        )}

        {/* ==================== PARENT & GUARDIAN SUMMARY VIEW ==================== */}
        {audience === 'parent' ? (
          <div className="pr-stack">
            <section className="ms-card pr-parent-hero">
              <div className="pr-section-head">
                <div>
                  <h3 className="ms-card-title">
                    {parentLang === 'ms'
                      ? 'Perkara yang Pelajar Boleh Lakukan dan Pencapaian Terkini'
                      : 'What Your Child Can Do & Recent Achievements'}
                  </h3>
                  <p className="pr-meta">
                    {parentLang === 'ms'
                      ? `Ringkasan untuk keluarga · Disediakan oleh ${user.fullName}`
                      : `Family summary · Prepared by ${user.fullName}`}
                  </p>
                </div>
                <MorphButton
                  type="button"
                  state={parentPdfState}
                  idleIcon={<Download size={14} strokeWidth={2} aria-hidden="true" />}
                  idleLabel={
                    parentLang === 'ms'
                      ? 'Muat Turun PDF Keluarga (BM)'
                      : 'Download Family Summary PDF'
                  }
                  loadingLabel="Generating…"
                  successLabel="Downloaded"
                  className="btn btn-primary pr-small-btn pr-no-print"
                  onClick={() => void handleDownloadParentPdf()}
                />
              </div>

              <p className="pr-parent-lead">{narrative.strengths}</p>

              <div className="pr-reward-strip pr-reward-strip--parent">
                <div className="ms-icon-inline pr-strong">
                  <Star size={16} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                  <span>
                    {parentLang === 'ms'
                      ? `${rewards.totalStars} bintang dikumpul`
                      : `${rewards.totalStars} stars earned`}
                  </span>
                </div>
                {unlockedStickerNames.length > 0 && (
                  <span className="pr-meta">
                    {parentLang === 'ms' ? 'Pelekat dibuka: ' : 'Stickers unlocked: '}
                    {unlockedStickerNames.join(', ')}
                  </span>
                )}
              </div>
            </section>

            <section className="ms-card">
              <h3 className="ms-card-title">
                {parentLang === 'ms'
                  ? 'Kemahiran dan Matlamat Sedang Dibangunkan'
                  : 'Skills & Learning Goals in Progress'}
              </h3>
              {goals.filter((g) => g.parentSharingApproved).length > 0 ? (
                <div className="pr-goal-grid">
                  {goals
                    .filter((g) => g.parentSharingApproved)
                    .map((g) => {
                      const info = GOAL_STATUS_INFO[g.status];
                      return (
                        <article key={g.id} className="pr-goal-card">
                          <div className="pr-goal-card-top">
                            <strong>{g.title}</strong>
                            <span className={`pr-goal-badge pr-goal-badge--${info.tone}`}>
                              {parentLang === 'ms' ? info.labelMs : info.label}
                            </span>
                          </div>
                          <p className="pr-meta">{g.learningObjective}</p>
                          <p className="pr-meta">
                            {g.totalQuestions > 0
                              ? `${g.totalCorrect} of ${g.totalQuestions} (${Math.round((g.totalCorrect / g.totalQuestions) * 100)}%) across ${g.sessionsCount} session(s)`
                              : g.statusReason}
                          </p>
                        </article>
                      );
                    })}
                </div>
              ) : domains.length > 0 ? (
                <div className="pr-category-list" style={{ marginTop: '12px' }}>
                  {domains.map((dom) => {
                    const pct =
                      dom.weightedAccuracyPct !== null ? Math.round(dom.weightedAccuracyPct) : 0;
                    return (
                      <div key={dom.domainKey} className="pr-category-row">
                        <div className="pr-category-head">
                          <span className="pr-strong">{dom.domainLabel}</span>
                          <span className="pr-meta">
                            {dom.totalQuestions > 0
                              ? `${dom.totalCorrect} of ${dom.totalQuestions} (${pct}%)`
                              : dom.trendNotice}
                          </span>
                        </div>
                        <div className="pr-category-track">
                          <div className="pr-category-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="pr-meta" style={{ marginTop: '8px' }}>
                  {parentLang === 'ms'
                    ? 'Rekod kemahiran akan dipaparkan apabila aktiviti diselesaikan.'
                    : 'Skill progress notes will appear here as activities are completed.'}
                </p>
              )}
            </section>

            <section className="ms-card">
              <h3 className="ms-card-title">
                {parentLang === 'ms'
                  ? 'Sokongan yang Membantu Anak Belajar'
                  : 'What Support Helps Learning'}
              </h3>
              <ul className="pr-acc-pill-list" style={{ marginTop: '12px' }}>
                {accommodations.map((item) => (
                  <li key={item.key} className="pr-acc-pill">
                    <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>{parentLang === 'ms' ? item.labelMs : item.labelEn}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="ms-card">
              <h3 className="ms-card-title">
                {parentLang === 'ms'
                  ? 'Aktiviti Praktikal di Rumah (Disahkan Guru)'
                  : 'Practical Home Activities'}
              </h3>
              {approvedPracticeList.length === 0 ? (
                <p className="pr-meta" style={{ marginTop: '8px' }}>
                  {parentLang === 'ms'
                    ? 'Cadangan aktiviti di rumah sedang menunggu pengesahan guru sebelum dikongsi bersama keluarga.'
                    : 'Home practice activities will appear here once approved by the learner’s educator.'}
                </p>
              ) : (
                <div className="pr-practice-grid" style={{ marginTop: '12px' }}>
                  {approvedPracticeList.map((act) => (
                    <article key={act.code} className="pr-practice-card">
                      <div className="pr-practice-head">
                        <strong>{act.title}</strong>
                        <span className="pr-stage-pill">{act.estimatedMinutes} min</span>
                      </div>
                      <p className="pr-meta">{act.description}</p>
                      <p className="pr-meta">
                        <strong>{parentLang === 'ms' ? 'Bahan:' : 'Materials:'}</strong>{' '}
                        {act.materialsNeeded}
                      </p>
                      <p className="pr-meta">
                        <strong>{parentLang === 'ms' ? 'Bimbingan:' : 'Adult support:'}</strong>{' '}
                        {act.adultSupportLevel}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="ms-card pr-next-steps-card">
              <h3 className="ms-card-title">
                {parentLang === 'ms' ? 'Langkah Seterusnya' : 'Encouraging Next Steps'}
              </h3>
              <p className="pr-parent-lead" style={{ marginTop: '8px' }}>
                {narrative.nextTeachingFocus}
              </p>
            </section>
          </div>
        ) : (
          /* ==================== EDUCATOR DETAIL REPORT (6 SECTIONS) ==================== */
          <div className="pr-stack">
            {/* Section A: Learner Overview & Plain-Language Accommodations */}
            <section className="ms-card" aria-labelledby="pr-sec-a-title">
              <div className="ms-card-header">
                <div>
                  <h3 id="pr-sec-a-title" className="ms-card-title">
                    Learner overview &amp; classroom accommodations
                  </h3>
                  <span className="ms-card-meta">
                    Prepared by {user.fullName} · {periodDisplay} · Timezone {effectiveTimeZone}
                  </span>
                </div>
                {sensoryCfg && (
                  <button
                    type="button"
                    className="btn pr-small-btn pr-no-print"
                    aria-expanded={showTechProfile}
                    onClick={() => setShowTechProfile((v) => !v)}
                  >
                    {showTechProfile ? 'Hide technical settings' : 'Technical profile'}
                  </button>
                )}
              </div>

              <ul className="pr-acc-pill-list">
                {accommodations.map((item) => (
                  <li key={item.key} className="pr-acc-pill">
                    <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span>{item.labelEn}</span>
                  </li>
                ))}
              </ul>

              {showTechProfile && sensoryCfg && (
                <div className="pr-tech-box">
                  <span>Theme: {sensoryCfg.visual.theme}</span>
                  <span>
                    Font: {sensoryCfg.visual.fontFamily} ({sensoryCfg.visual.fontScale}x)
                  </span>
                  <span>
                    Audio: Narration {sensoryCfg.audio.narrationVol}%, SFX {sensoryCfg.audio.sfxVol}
                    %, BGM {sensoryCfg.audio.bgmVol}% ({sensoryCfg.audio.toneProfile})
                  </span>
                  <span>
                    Motor: {sensoryCfg.motor.inputMode} ({sensoryCfg.motor.tapDebounceMs}ms
                    debounce)
                  </span>
                </div>
              )}
            </section>

            {/* Section B: Progress Summary (Max 5 Academic KPI Cards + Separate Rewards + Highlights) */}
            <section className="pr-stack" aria-label="Progress summary">
              <div className="pr-tiles">
                <div className="pr-tile">
                  <span className="pr-tile-label">Sessions</span>
                  <span className="pr-tile-value">{distinctSessionsCount}</span>
                  <span className="pr-meta">Distinct learning sessions</span>
                </div>

                <div className="pr-tile">
                  <span className="pr-tile-label">Activity completion</span>
                  <span className="pr-tile-value">
                    {summary.completedAttempts}/{summary.totalAttempts}
                  </span>
                  <span className="pr-meta">
                    {completionPct !== null ? `${completionPct}% completed` : 'No attempts'}
                    {summary.incompleteAttempts > 0
                      ? ` · ${summary.incompleteAttempts} stopped early`
                      : ''}
                  </span>
                </div>

                <div className="pr-tile">
                  <span className="pr-tile-label">Accuracy</span>
                  <span className="pr-tile-value">
                    {weightedAccPct !== null ? formatPercent(weightedAccPct) : 'No Data'}
                  </span>
                  <span className="pr-meta">
                    {summary.totalQuestions > 0
                      ? `${summary.totalCorrect}/${summary.totalQuestions} correct responses`
                      : 'No scored responses'}
                  </span>
                </div>

                <div className="pr-tile">
                  <span className="pr-tile-label">Independent responding</span>
                  <span className="pr-tile-value">
                    {independentPct !== null ? formatPercent(independentPct) : 'No Data'}
                  </span>
                  <span className="pr-meta">
                    {assistance.knownAssistanceResponses > 0
                      ? `${assistance.independentResponses}/${assistance.knownAssistanceResponses} recorded`
                      : 'Assistance status not recorded'}
                  </span>
                </div>

                <div className="pr-tile">
                  <span className="pr-tile-label">Learning observations</span>
                  <span className="pr-tile-value">{summary.notesCount}</span>
                  <span className="pr-meta">
                    {pending.length > 0
                      ? `${pending.length} waiting to sync`
                      : `${summary.totalRetries} total retries`}
                  </span>
                </div>
              </div>

              {/* Separate Reward Strip (Explicitly separated from academic mastery) */}
              <div className="pr-reward-strip">
                <span className="pr-reward-chip ms-icon-inline">
                  <Star size={15} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                  <span>{rewards.totalStars} stars</span>
                </span>
                <span className="pr-meta">
                  {rewards.totalPoints} points · {rewards.badges.length} sticker milestone(s)
                  {unlockedStickerNames.length > 0 ? `: ${unlockedStickerNames.join(', ')}` : ''}
                </span>
                <span className="pr-reward-tag">Motivation only, private to this learner</span>
              </div>

              {/* Evidence-Based Learning Highlights (Editable by teacher) */}
              <div className="ms-card pr-highlights-card">
                <div className="ms-card-header">
                  <div>
                    <h3 className="ms-card-title ms-icon-inline">
                      <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
                      <span>Evidence-based highlights &amp; next teaching focus</span>
                    </h3>
                    <span className="ms-card-meta">
                      {narrative.editedByTeacher
                        ? 'Edited by educator and grounded in recorded sessions'
                        : 'Generated from recorded responses and editable for parent summaries'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn pr-small-btn ms-icon-inline pr-no-print"
                    onClick={() => {
                      setNarrativeDraft(narrative);
                      setEditingNarrative((v) => !v);
                    }}
                  >
                    <Edit3 size={14} strokeWidth={2} aria-hidden="true" />
                    <span>{editingNarrative ? 'Close editor' : 'Edit summary'}</span>
                  </button>
                </div>

                {editingNarrative && narrativeDraft ? (
                  <div className="pr-narrative-editor pr-no-print">
                    <label className="pr-field">
                      <span className="pr-strong">Strengths</span>
                      <textarea
                        className="ms-input"
                        rows={2}
                        value={narrativeDraft.strengths}
                        onChange={(e) =>
                          setNarrativeDraft({ ...narrativeDraft, strengths: e.target.value })
                        }
                      />
                    </label>
                    <label className="pr-field">
                      <span className="pr-strong">Emerging skills</span>
                      <textarea
                        className="ms-input"
                        rows={2}
                        value={narrativeDraft.emergingSkills}
                        onChange={(e) =>
                          setNarrativeDraft({ ...narrativeDraft, emergingSkills: e.target.value })
                        }
                      />
                    </label>
                    <label className="pr-field">
                      <span className="pr-strong">Continued practice</span>
                      <textarea
                        className="ms-input"
                        rows={2}
                        value={narrativeDraft.continuedPractice}
                        onChange={(e) =>
                          setNarrativeDraft({
                            ...narrativeDraft,
                            continuedPractice: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="pr-field">
                      <span className="pr-strong">Next teaching focus</span>
                      <textarea
                        className="ms-input"
                        rows={2}
                        value={narrativeDraft.nextTeachingFocus}
                        onChange={(e) =>
                          setNarrativeDraft({
                            ...narrativeDraft,
                            nextTeachingFocus: e.target.value,
                          })
                        }
                      />
                    </label>
                    <div className="pr-dialog-actions">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setEditingNarrative(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={savingNarrative}
                        onClick={() => void handleSaveNarrative()}
                      >
                        {savingNarrative ? 'Saving…' : 'Save highlights'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <dl className="pr-narrative-grid">
                    <div>
                      <dt>Strengths</dt>
                      <dd>{narrative.strengths}</dd>
                    </div>
                    <div>
                      <dt>Emerging skills</dt>
                      <dd>{narrative.emergingSkills}</dd>
                    </div>
                    <div>
                      <dt>Continued practice</dt>
                      <dd>{narrative.continuedPractice}</dd>
                    </div>
                    <div>
                      <dt>Next teaching focus</dt>
                      <dd>{narrative.nextTeachingFocus}</dd>
                    </div>
                  </dl>
                )}
              </div>
            </section>

            {/* Section C: Skill Development & Individualised Learning Goals */}
            <section className="ms-card pr-section-card" aria-labelledby="pr-sec-c-title">
              <div className="ms-card-header">
                <div>
                  <h3 id="pr-sec-c-title" className="ms-card-title ms-icon-inline">
                    <Target size={17} strokeWidth={2} aria-hidden="true" />
                    <span>Skill development &amp; learning goals</span>
                  </h3>
                  <span className="ms-card-meta">Performance by skill category</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary pr-small-btn ms-icon-inline pr-no-print"
                  onClick={() => setGoalDialogTarget({ open: true, goal: null })}
                >
                  <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>Add learning goal</span>
                </button>
              </div>

              {goals.length > 0 && (
                <div className="pr-goal-grid">
                  {goals.map((g) => {
                    const info = GOAL_STATUS_INFO[g.status];
                    const hasChart = g.evidencePoints.length >= 2;
                    return (
                      <article key={g.id} className="pr-goal-card">
                        <div className="pr-goal-card-top">
                          <div>
                            <span className="pr-stage-pill">{g.domain}</span>
                            <h4 className="pr-goal-title">{g.title}</h4>
                          </div>
                          <div className="pr-goal-top-actions">
                            <span className={`pr-goal-badge pr-goal-badge--${info.tone}`}>
                              {info.label}
                            </span>
                            <button
                              type="button"
                              className="btn pr-small-btn pr-no-print"
                              onClick={() => setGoalDialogTarget({ open: true, goal: g })}
                            >
                              Edit goal
                            </button>
                          </div>
                        </div>

                        <p className="pr-meta">{g.learningObjective}</p>

                        <div className="pr-goal-metrics">
                          <div>
                            <span className="pr-meta">Baseline</span>
                            <strong>
                              {g.baselinePct !== null && g.baselinePct !== undefined
                                ? `${Math.round(g.baselinePct)}%`
                                : 'Not recorded'}
                            </strong>
                          </div>
                          <div>
                            <span className="pr-meta">Latest</span>
                            <strong>
                              {g.latestTotalQuestions > 0
                                ? `${g.latestCorrectCount}/${g.latestTotalQuestions} (${Math.round(g.latestAccuracyPct ?? 0)}%)`
                                : 'No Data'}
                            </strong>
                          </div>
                          <div>
                            <span className="pr-meta">Target</span>
                            <strong>{g.targetMasteryPct}%</strong>
                          </div>
                          <div>
                            <span className="pr-meta">Sessions / Notes</span>
                            <strong>
                              {g.sessionsCount} / {g.observationsCount}
                            </strong>
                          </div>
                          <div>
                            <span className="pr-meta">Independence</span>
                            <strong>
                              {g.independenceRatePct !== null
                                ? `${Math.round(g.independenceRatePct)}% (${g.independentCount}/${g.knownAssistanceCount})`
                                : 'No Data'}
                            </strong>
                          </div>
                        </div>

                        <p className="pr-meta">
                          <strong>Criterion:</strong> {g.masteryCriterion} ·{' '}
                          <strong>Measurement:</strong> {g.measurementMethod}
                        </p>
                        <p className="pr-meta">{g.statusReason}</p>

                        {g.instructionalChanges.length > 0 && (
                          <div className="pr-instruction-log">
                            <strong>Instructional adjustments:</strong>{' '}
                            {g.instructionalChanges[0].note} (
                            {formatShortDate(g.instructionalChanges[0].date)})
                          </div>
                        )}

                        {hasChart && (
                          <div style={{ marginTop: '8px' }}>
                            <AccuracyChart
                              height={175}
                              baselinePct={g.baselinePct}
                              targetPct={g.targetMasteryPct}
                              ariaLabel={`${g.title} progress against baseline and ${g.targetMasteryPct}% target`}
                              points={g.evidencePoints.map((pt, i, all) => ({
                                id: `${g.id}-${i}`,
                                label: axisLabels(all.map((p) => p.date))[i],
                                value: pt.accuracyPct,
                                title: formatShortDate(pt.date),
                                details: [
                                  scoreLabel(pt.correctCount, pt.totalQuestions),
                                  `Difficulty: ${DIFFICULTY_LABELS[pt.difficulty]}`,
                                ],
                              }))}
                            />
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Taxonomy Domain Summary */}
              {domains.length > 0 ? (
                <div className="pr-category-list" style={{ marginTop: '14px' }}>
                  {domains.map((dom) => {
                    const pct =
                      dom.weightedAccuracyPct !== null ? Math.round(dom.weightedAccuracyPct) : 0;
                    return (
                      <div key={dom.domainKey} className="pr-category-row">
                        <div className="pr-category-head">
                          <span className="pr-strong">{dom.domainLabel}</span>
                          <span className="pr-meta">
                            {dom.totalQuestions > 0
                              ? `${pct}% (${dom.totalCorrect}/${dom.totalQuestions} correct) · ${dom.completedCount}/${dom.attemptsCount} attempts · ${dom.sessionsCount} session(s)`
                              : dom.trendNotice}
                          </span>
                        </div>
                        <div
                          className="pr-category-track"
                          role="progressbar"
                          aria-label={`${dom.domainLabel} weighted accuracy`}
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div className="pr-category-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="pr-meta">{dom.trendNotice}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="pr-meta" style={{ marginTop: '12px' }}>
                  No skill domain activity recorded in this reporting window yet.
                </p>
              )}

              {report.activities.length > 0 && (
                <div style={{ marginTop: '18px' }}>
                  <div className="ms-card-header">
                    <h4 className="ms-card-title" style={{ fontSize: '1rem' }}>
                      Like-for-like performance by activity
                    </h4>
                    <span className="ms-card-meta">Grouped by activity and difficulty</span>
                  </div>
                  <div
                    className="pr-table-wrap"
                    role="region"
                    aria-label="Scrollable activity table"
                    tabIndex={0}
                  >
                    <table className="pr-table pr-table--activity">
                      <thead>
                        <tr>
                          <th scope="col">Activity</th>
                          <th scope="col">Difficulty</th>
                          <th scope="col">Attempts</th>
                          <th scope="col">Latest</th>
                          <th scope="col">Best</th>
                          <th scope="col">Change</th>
                          <th scope="col">Assistance</th>
                          <th scope="col" className="pr-no-print">
                            <span className="pr-sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.activities.map((a) => {
                          const trend = trendLabel(a.accuracyTrendDelta);
                          return (
                            <tr key={`${a.activityId}:${a.difficulty}`}>
                              <td>
                                <div className="pr-strong">{a.activityTitle}</div>
                                <div className="pr-meta">
                                  {a.activityCode} · {CATEGORY_LABELS[a.activityType]}
                                </div>
                              </td>
                              <td>{DIFFICULTY_LABELS[a.difficulty]}</td>
                              <td>
                                {a.completedCount} of {a.attemptsCount} completed
                              </td>
                              <td>
                                <div className="pr-strong">
                                  {scoreLabel(a.latestCorrectCount, a.latestTotalQuestions)}
                                </div>
                                <div className="pr-meta">{formatPercent(a.latestAccuracy)}</div>
                              </td>
                              <td>
                                {a.completedCount > 0 ? formatPercent(a.bestAccuracy) : 'No Data'}
                              </td>
                              <td>
                                {a.completedCount >= 2 ? (
                                  <span className={`pr-trend pr-trend--${trend.tone}`}>
                                    <span aria-hidden="true">{trend.symbol}</span> {trend.text}
                                  </span>
                                ) : (
                                  <span className="pr-meta">Needs 2 completed</span>
                                )}
                              </td>
                              <td>
                                {a.latestAssistanceLevel
                                  ? ASSISTANCE_INFO[a.latestAssistanceLevel].label
                                  : 'Not recorded'}
                              </td>
                              <td className="pr-no-print">
                                <button
                                  type="button"
                                  className="btn pr-small-btn"
                                  onClick={() =>
                                    setCompareTarget({
                                      activityId: a.activityId,
                                      activityTitle: a.activityTitle,
                                      difficulty: a.difficulty,
                                    })
                                  }
                                  aria-label={`Compare attempts at ${a.activityTitle}, ${DIFFICULTY_LABELS[a.difficulty]}`}
                                >
                                  Compare
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {sessionsChronological.length > 0 && (
                <div className="pr-secondary-chart-wrap">
                  <button
                    type="button"
                    className="ms-link-btn pr-no-print"
                    aria-expanded={showMixedChart}
                    onClick={() => setShowMixedChart((v) => !v)}
                  >
                    {showMixedChart
                      ? 'Hide cross-activity session trend'
                      : 'Show cross-activity session trend'}
                  </button>
                  {showMixedChart && (
                    <div style={{ marginTop: '10px' }}>
                      <AccuracyChart
                        ariaLabel={`Weighted accuracy across ${sessionsChronological.length} sessions for ${student.displayName}`}
                        points={sessionsChronological.map((s, i, all) => ({
                          id: s.key,
                          label: axisLabels(all.map((x) => x.startedAt))[i],
                          value: s.averageAccuracy,
                          title: formatDate(s.startedAt),
                          details: [
                            scoreLabel(s.correctCount, s.totalQuestions),
                            `${s.completedCount} of ${s.attemptsCount} activities completed`,
                            `${s.notesCount} ${s.notesCount === 1 ? 'observation' : 'observations'}`,
                          ],
                        }))}
                      />
                      <p className="pr-meta pr-chart-note">
                        Mixed activities are shown here for context. Use Compare above for
                        like-for-like skill trends.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Section D: Independence & Support */}
            <section className="ms-card" aria-labelledby="pr-sec-d-title">
              <div className="ms-card-header">
                <div>
                  <h3 id="pr-sec-d-title" className="ms-card-title ms-icon-inline">
                    <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
                    <span>Independence &amp; scaffolding support</span>
                  </h3>
                  <span className="ms-card-meta">
                    Correctness, independence, retries, and educator assistance are tracked
                    separately
                  </span>
                </div>
              </div>

              <div className="pr-support-grid">
                <div className="pr-support-box">
                  <span className="pr-meta">Independent responses</span>
                  <strong className="pr-support-val">
                    {assistance.knownAssistanceResponses > 0
                      ? `${assistance.independentResponses}/${assistance.knownAssistanceResponses} (${independentPct ?? 0}%)`
                      : 'No Data'}
                  </strong>
                  <span className="pr-meta">Recorded without hints or retries</span>
                </div>

                <div className="pr-support-box">
                  <span className="pr-meta">Visual or hint prompt</span>
                  <strong className="pr-support-val">
                    {assistance.knownAssistanceResponses > 0
                      ? `${assistance.hintOrVisualPromptResponses}/${assistance.knownAssistanceResponses} (${weightedRoundedPct(assistance.hintOrVisualPromptResponses, assistance.knownAssistanceResponses) ?? 0}%)`
                      : 'No Data'}
                  </strong>
                  <span className="pr-meta">Completed with scaffolded cue</span>
                </div>

                <div className="pr-support-box">
                  <span className="pr-meta">Guided retries</span>
                  <strong className="pr-support-val">
                    {assistance.knownAssistanceResponses > 0
                      ? `${assistance.guidedRetryResponses}/${assistance.knownAssistanceResponses} (${weightedRoundedPct(assistance.guidedRetryResponses, assistance.knownAssistanceResponses) ?? 0}%)`
                      : 'No Data'}
                  </strong>
                  <span className="pr-meta">Responses requiring 2+ retries</span>
                </div>

                <div className="pr-support-box">
                  <span className="pr-meta">Retry frequency</span>
                  <strong className="pr-support-val">
                    {assistance.totalScoredResponses > 0
                      ? `${assistance.retryResponses}/${assistance.totalScoredResponses} (${assistance.retryRatePct ?? 0}%)`
                      : 'No Data'}
                  </strong>
                  <span className="pr-meta">Scored items with at least 1 retry</span>
                </div>
              </div>

              {assistance.missingAssistanceResponses > 0 && (
                <p className="pr-meta" style={{ marginTop: '10px' }}>
                  {assistance.missingAssistanceResponses} response(s) did not record an assistance
                  status and are excluded from the independence denominator rather than marked
                  independent.
                </p>
              )}

              {assistance.educatorObservedCounts.totalNotes > 0 && (
                <div className="pr-educator-support-row">
                  <span className="pr-strong">
                    Educator-logged observations ({assistance.educatorObservedCounts.totalNotes}):
                  </span>
                  <span>Independent {assistance.educatorObservedCounts.independent}</span>
                  <span>Verbal prompt {assistance.educatorObservedCounts.verbalPrompt}</span>
                  <span>
                    Gesture / light help {assistance.educatorObservedCounts.physicalGuidance}
                  </span>
                  <span>Hand-over-hand {assistance.educatorObservedCounts.fullAssistance}</span>
                </div>
              )}
            </section>

            {/* Section E: Learning Observations & Grouped Session History */}
            <section className="ms-card" aria-labelledby="pr-history-title">
              <div className="ms-card-header">
                <div>
                  <h3 id="pr-history-title" className="ms-card-title">
                    Learning observations &amp; session history
                  </h3>
                  <span className="ms-card-meta">
                    Grouped by session and date · Learning event time and observation time are shown
                    separately
                  </span>
                </div>
              </div>

              {report.recentAttempts.length > 0 && (
                <div className="pr-history-filters pr-no-print">
                  <select
                    aria-label="Filter sessions by activity"
                    className="ms-input"
                    value={filterActivityId}
                    onChange={(e) => setFilterActivityId(e.target.value)}
                  >
                    <option value="">All activities</option>
                    {Array.from(
                      new Map(
                        report.recentAttempts.map((a) => [a.activityId, a.activityTitle]),
                      ).entries(),
                    ).map(([id, title]) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter sessions by skill category"
                    className="ms-input"
                    value={filterSkill}
                    onChange={(e) => setFilterSkill(e.target.value)}
                  >
                    <option value="">All skill categories</option>
                    {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    aria-label="Filter sessions by date"
                    className="ms-input"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                  />

                  {(filterActivityId || filterSkill || filterDate) && (
                    <button
                      type="button"
                      className="btn pr-small-btn"
                      onClick={() => {
                        setFilterActivityId('');
                        setFilterSkill('');
                        setFilterDate('');
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}

              {filteredSessions.length === 0 ? (
                <p className="pr-meta">
                  {report.recentAttempts.length === 0
                    ? `No activities recorded in ${periodDisplay}. Results appear here automatically after a learner finishes an activity.`
                    : 'No sessions match the selected filters.'}
                </p>
              ) : (
                <>
                  <ol className="pr-session-list">
                    {visibleSessions.map(({ session, matchingIds }) => {
                      const isExpanded = expandedSessionKeys.has(session.key);
                      const sessPct = weightedRoundedPct(
                        session.correctCount,
                        session.totalQuestions,
                      );
                      return (
                        <li key={session.key} className="pr-session pr-session--grouped">
                          <button
                            type="button"
                            className="pr-session-toggle"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedSessionKeys((prev) => {
                                const next = new Set(prev);
                                if (next.has(session.key)) next.delete(session.key);
                                else next.add(session.key);
                                return next;
                              })
                            }
                          >
                            <span className="pr-session-toggle-main">
                              {isExpanded ? (
                                <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
                              ) : (
                                <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />
                              )}
                              <span className="pr-session-title">
                                {formatDate(session.startedAt)}
                              </span>
                            </span>
                            <span className="pr-meta">
                              {session.sessionId
                                ? `Session ${formatTime(session.startedAt)}`
                                : 'Unlinked session'}{' '}
                              · {session.completedCount}/{session.attemptsCount} completed
                              {session.totalQuestions > 0
                                ? ` · ${session.correctCount}/${session.totalQuestions} (${sessPct ?? 0}%)`
                                : ''}
                              {session.notesCount > 0 ? ` · ${session.notesCount} note(s)` : ''}
                            </span>
                          </button>

                          {isExpanded && (
                            <ul className="pr-attempt-list">
                              {matchingIds.map((id) => {
                                const attempt = attemptsById.get(id);
                                if (!attempt) return null;
                                const pendingForAttempt = pending.filter((p) => p.attemptId === id);
                                const isFocused = Boolean(focusAttemptId && focusAttemptId === id);
                                return (
                                  <li
                                    key={id}
                                    id={`pr-attempt-${id}`}
                                    className={`pr-attempt ${isFocused ? 'pr-attempt--focused' : ''}`}
                                  >
                                    <div className="pr-attempt-main">
                                      <div>
                                        <div className="pr-strong">{attempt.activityTitle}</div>
                                        <div className="pr-meta">
                                          {CATEGORY_LABELS[attempt.activityType]} ·{' '}
                                          {DIFFICULTY_LABELS[attempt.difficulty]} · Learning event{' '}
                                          {formatShortDate(attempt.completedAt)}{' '}
                                          {formatTime(attempt.completedAt)} · {attempt.retries}{' '}
                                          {attempt.retries === 1 ? 'retry' : 'retries'}
                                        </div>
                                      </div>

                                      <div className="pr-attempt-score">
                                        <span className="pr-strong">
                                          {attempt.totalQuestions > 0
                                            ? `${attempt.correctCount}/${attempt.totalQuestions} (${Math.round(attempt.accuracy)}%)`
                                            : 'No Data'}
                                        </span>
                                        <span
                                          className={`ms-status-badge ms-icon-inline ${
                                            attempt.status === 'COMPLETED'
                                              ? 'ms-status-badge--completed'
                                              : 'ms-status-badge--incomplete'
                                          }`}
                                        >
                                          {attempt.status === 'COMPLETED' ? (
                                            <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                                          ) : (
                                            <CircleDot
                                              size={12}
                                              strokeWidth={2.2}
                                              aria-hidden="true"
                                            />
                                          )}
                                          <span>{STATUS_LABELS[attempt.status]}</span>
                                        </span>
                                      </div>

                                      <button
                                        type="button"
                                        className="btn pr-small-btn pr-no-print"
                                        onClick={() =>
                                          setNoteTarget({ attempt, editingNote: null })
                                        }
                                        aria-label={`Add observation for ${attempt.activityTitle} at ${formatTime(attempt.completedAt)}`}
                                      >
                                        Add observation
                                      </button>
                                    </div>

                                    {(attempt.educatorNotes.some(
                                      (n) => !pendingDeleteIds.has(n.id),
                                    ) ||
                                      pendingForAttempt.length > 0) && (
                                      <ul className="pr-note-list">
                                        {attempt.educatorNotes
                                          .filter((n) => !pendingDeleteIds.has(n.id))
                                          .map((n) => {
                                            const canModify =
                                              user.role === 'ADMIN' || n.educatorId === user.id;
                                            return (
                                              <li key={n.id}>
                                                <SwipeableRow
                                                  disabled={!canModify}
                                                  actions={
                                                    canModify
                                                      ? [
                                                          {
                                                            id: 'delete-note',
                                                            label: 'Remove',
                                                            tone: 'danger',
                                                            icon: (
                                                              <Trash2
                                                                size={14}
                                                                strokeWidth={2}
                                                                aria-hidden="true"
                                                              />
                                                            ),
                                                            onTrigger: () => handleDeleteNote(n.id),
                                                          },
                                                        ]
                                                      : []
                                                  }
                                                >
                                                  <div className="pr-note">
                                                    <div className="pr-note-head">
                                                      <span className="pr-assist-label">
                                                        {ASSISTANCE_INFO[n.assistanceLevel].label}
                                                      </span>
                                                      <span className="pr-meta ms-icon-inline">
                                                        <span>
                                                          Recorded by {n.educatorName ?? 'Educator'}{' '}
                                                          on {formatShortDate(n.createdAt)}{' '}
                                                          {formatTime(n.createdAt)} ·
                                                        </span>
                                                        <Check
                                                          size={12}
                                                          strokeWidth={2.4}
                                                          aria-hidden="true"
                                                        />
                                                        <span>Synced</span>
                                                      </span>
                                                      {canModify && (
                                                        <div className="pr-note-actions pr-no-print">
                                                          <button
                                                            type="button"
                                                            className="ms-link-btn pr-note-edit"
                                                            onClick={() =>
                                                              setNoteTarget({
                                                                attempt,
                                                                editingNote: n,
                                                              })
                                                            }
                                                          >
                                                            Edit
                                                          </button>
                                                          <button
                                                            type="button"
                                                            className="ms-link-btn pr-note-remove"
                                                            onClick={() => handleDeleteNote(n.id)}
                                                          >
                                                            Remove
                                                          </button>
                                                        </div>
                                                      )}
                                                    </div>
                                                    {n.text && (
                                                      <p className="pr-note-text">{n.text}</p>
                                                    )}
                                                  </div>
                                                </SwipeableRow>
                                              </li>
                                            );
                                          })}
                                        {pendingForAttempt.map((p) => (
                                          <li key={p.localId} className="pr-note pr-note--pending">
                                            <div className="pr-note-head">
                                              <span className="pr-assist-label">
                                                {ASSISTANCE_INFO[p.assistanceLevel].label}
                                              </span>
                                              <span className="pr-sync">
                                                <span aria-hidden="true">⟳</span> Saved on this
                                                device · Waiting to sync
                                              </span>
                                            </div>
                                            {p.text && <p className="pr-note-text">{p.text}</p>}
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  {filteredSessions.length > 6 && (
                    <div className="pr-no-print" style={{ marginTop: '12px' }}>
                      <button
                        type="button"
                        className="btn pr-small-btn"
                        onClick={() => setShowAllSessions((v) => !v)}
                      >
                        {showAllSessions
                          ? 'Show fewer sessions'
                          : `Show all ${filteredSessions.length} sessions`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Section F: Approved Recommendations & Home Practice */}
            <section className="ms-card" aria-labelledby="pr-sec-f-title">
              <div className="ms-card-header">
                <div>
                  <h3 id="pr-sec-f-title" className="ms-card-title ms-icon-inline">
                    <HeartHandshake size={17} strokeWidth={2} aria-hidden="true" />
                    <span>Home-practice recommendations &amp; family approval</span>
                  </h3>
                  <span className="ms-card-meta">
                    Approved PPDK catalogue activities · Requires educator confirmation before
                    sharing with parents
                  </span>
                </div>
                <div className="pr-practice-actions pr-no-print">
                  {report.homePracticeApprovedForParents ? (
                    <button
                      type="button"
                      className="btn pr-small-btn"
                      disabled={savingPractice}
                      onClick={() => void handleApproveHomePractice(false)}
                    >
                      Pause family sharing
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary pr-small-btn"
                    disabled={savingPractice || homePracticeList.length === 0}
                    onClick={() => void handleApproveHomePractice(true)}
                  >
                    {savingPractice
                      ? 'Saving…'
                      : report.homePracticeApprovedForParents
                        ? 'Update approved activities'
                        : 'Approve for family sharing'}
                  </button>
                </div>
              </div>

              {homePracticeList.length === 0 ? (
                <p className="pr-meta">No home-practice catalogue activities loaded yet.</p>
              ) : (
                <div className="pr-practice-grid">
                  {homePracticeList.map((act) => {
                    const checked = selectedPracticeCodes.includes(act.code);
                    return (
                      <label
                        key={act.code}
                        className={`pr-practice-card ${checked ? 'pr-practice-card--checked' : ''}`}
                      >
                        <div className="pr-practice-head">
                          <span className="pr-practice-check-title">
                            <input
                              type="checkbox"
                              className="pr-no-print"
                              checked={checked}
                              onChange={() =>
                                setSelectedPracticeCodes((prev) =>
                                  prev.includes(act.code)
                                    ? prev.filter((c) => c !== act.code)
                                    : [...prev, act.code],
                                )
                              }
                            />
                            <strong>{act.title}</strong>
                          </span>
                          <span className="pr-stage-pill">
                            {act.skillPractised} · {act.estimatedMinutes} min
                          </span>
                        </div>
                        <p className="pr-meta">{act.description}</p>
                        <p className="pr-meta">
                          <strong>Materials:</strong> {act.materialsNeeded}
                        </p>
                        <p className="pr-meta">
                          <strong>Adult support:</strong> {act.adultSupportLevel}
                        </p>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {noteTarget && (
          <ObservationDialog
            studentId={student.id}
            studentName={student.displayName}
            attempt={noteTarget.attempt}
            editingNote={noteTarget.editingNote}
            onClose={() => setNoteTarget(null)}
            onSaved={(result) => {
              setNoteTarget(null);
              if (result.status === 'queued') {
                setDeviceSync(progressService.getDeviceSyncStatus(studentId));
                setSyncMessage(null);
              } else {
                setSyncMessage('Observation saved.');
                void load();
              }
            }}
          />
        )}

        {compareTarget && (
          <ComparisonDialog
            studentId={student.id}
            studentName={student.displayName}
            activityId={compareTarget.activityId}
            activityTitle={compareTarget.activityTitle}
            difficulty={compareTarget.difficulty}
            onClose={() => setCompareTarget(null)}
          />
        )}

        {goalDialogTarget.open && (
          <GoalDialog
            studentId={student.id}
            studentName={student.displayName}
            editingGoal={goalDialogTarget.goal}
            onClose={() => setGoalDialogTarget({ open: false })}
            onSaved={() => {
              setGoalDialogTarget({ open: false });
              setSyncMessage('Learning goal saved.');
              void load();
            }}
          />
        )}
      </div>
    </PullToRefresh>
  );
}
