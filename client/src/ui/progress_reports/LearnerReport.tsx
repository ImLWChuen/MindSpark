import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { EducatorNote, SessionComparisonEntry, User } from '@shared/models/index.js';
import {
  REPORT_RANGES,
  type LearnerProgressOverviewItem,
  type ProgressClassificationThresholds,
  type ReportRange,
  type StudentProgressReport,
} from '@shared/types/index.js';
import { DEFAULT_REPORT_TIMEZONE } from '@shared/utils/reportWindow.js';
import {
  DEFAULT_CLASSIFICATION_THRESHOLDS,
  computeAssistanceDistribution,
  computeComparableHistoryGroups,
  computeSkillProgressList,
  formatFractionLabel,
  formatPercentage,
  weightedPct,
  type ReportMetricAttemptInput,
} from '@shared/utils/reportingMetrics.js';
import { progressService, type AddNoteResult } from '@service/progress_service/index.js';
import { apiFetch } from '@infra/authentication/index.js';
import { MorphButton, ReportSkeleton, type MorphState } from '@ui/motion/index.js';
import { ComparisonDialog } from './ComparisonDialog.js';
import { ObservationDialog } from './ObservationDialog.js';
import { ThresholdsDialog } from './ThresholdsDialog.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import {
  ASSISTANCE_INFO,
  CATEGORY_LABELS,
  CLASSIFICATION_META,
  DIFFICULTY_LABELS,
  RANGE_LABELS,
  STATUS_LABELS,
  formatDate,
  formatTime,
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
  focusAttemptId?: string;
  learners?: LearnerProgressOverviewItem[];
  onSelectStudent?: (studentId: string) => void;
  onChangeRange?: (range: ReportRange) => void;
  onChangeCustomDates?: (startDate: string, endDate: string) => void;
  onBack: () => void;
}
interface SourceBreakdown {
  classroom: { count: number; averageAccuracy: number };
  home: { count: number; averageAccuracy: number };
}

const TIER_LABEL: Record<string, string> = {
  KINDERGARTEN: 'Early Years (3 to 6)',
  PRIMARY: 'Primary (7 to 12)',
  TEEN: 'Secondary (13 to 17)',
};

function toMetricAttempts(entries: SessionComparisonEntry[]): ReportMetricAttemptInput[] {
  return entries.map((e) => ({
    id: e.attemptId,
    sessionId: e.sessionId,
    activityId: e.activityId,
    activityCode: e.activityCode,
    activityTitle: e.activityTitle,
    activityType: e.activityType,
    skillCategory: e.skillCategory,
    subject: e.subject,
    difficulty: e.difficulty,
    status: e.status,
    accuracy: e.accuracy,
    correctCount: e.correctCount,
    totalQuestions: e.totalQuestions,
    retries: e.retries,
    startedAt: e.startedAt,
    completedAt: e.completedAt,
    educatorNotes: e.educatorNotes,
  }));
}

export function LearnerReport({
  user,
  studentId,
  range: initialRange,
  week,
  startDate: initialStartDate,
  endDate: initialEndDate,
  focusAttemptId,
  learners,
  onSelectStudent,
  onChangeRange,
  onChangeCustomDates,
  onBack,
}: LearnerReportProps) {
  const [localRange, setLocalRange] = useState<ReportRange>(initialRange);
  const [localWeek, setLocalWeek] = useState<string | undefined>(week);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftStartDate, setDraftStartDate] = useState(initialStartDate ?? '');
  const [draftEndDate, setDraftEndDate] = useState(initialEndDate ?? '');
  const [appliedStartDate, setAppliedStartDate] = useState(initialStartDate ?? '');
  const [appliedEndDate, setAppliedEndDate] = useState(initialEndDate ?? '');

  useEffect(() => {
    setLocalRange(initialRange);
  }, [initialRange]);

  useEffect(() => {
    setLocalWeek(week);
  }, [week]);

  useEffect(() => {
    setDraftStartDate(initialStartDate ?? '');
    setDraftEndDate(initialEndDate ?? '');
    setAppliedStartDate(initialStartDate ?? '');
    setAppliedEndDate(initialEndDate ?? '');
  }, [initialStartDate, initialEndDate]);

  const [report, setReport] = useState<StudentProgressReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [pdfState, setPdfState] = useState<MorphState>('idle');
  const [actionError, setActionError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [sourceBreakdown, setSourceBreakdown] = useState<SourceBreakdown | null>(null);
  const [dataSharingConsent, setDataSharingConsent] = useState(true);

  // Dialogs
  const [thresholdsOpen, setThresholdsOpen] = useState(false);
  const [noting, setNoting] = useState<{
    attempt: SessionComparisonEntry;
    editingNote?: EducatorNote | null;
  } | null>(null);
  const [comparing, setComparing] = useState<{
    activityId: string;
    activityTitle: string;
    difficulty: SessionComparisonEntry['difficulty'];
  } | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  // Learning History filters & expanded sessions
  const [skillFilter, setSkillFilter] = useState<string>('ALL');
  const [activityFilter, setActivityFilter] = useState<string>('ALL');
  const [historyFrom, setHistoryFrom] = useState<string>('');
  const [historyTo, setHistoryTo] = useState<string>('');
  const [expandedSessionKeys, setExpandedSessionKeys] = useState<Set<string>>(new Set());

  // Teacher Comments state (purely teacher-authored)
  const [commentsDraft, setCommentsDraft] = useState<string>('');
  const [stepsDraft, setStepsDraft] = useState<string>('');
  const [commentsSaving, setCommentsSaving] = useState<boolean>(false);
  const [commentsSavedNotice, setCommentsSavedNotice] = useState<string | null>(null);

  const requestIdRef = useRef<number>(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    setActionError(null);
    try {
      const next = await progressService.getStudentReport(
        studentId,
        localRange,
        appliedStartDate && appliedEndDate
          ? { startDate: appliedStartDate, endDate: appliedEndDate }
          : localWeek
            ? { week: localWeek }
            : undefined,
      );
      if (requestId !== requestIdRef.current) return;
      setReport(next);
      setSourceBreakdown(null);
      const breakdownParams = new URLSearchParams();
      if (appliedStartDate && appliedEndDate) {
        breakdownParams.set('startDate', appliedStartDate);
        breakdownParams.set('endDate', appliedEndDate);
      } else if (localWeek) {
        breakdownParams.set('week', localWeek);
      } else if (localRange) {
        breakdownParams.set('range', localRange);
      }
      if (next.timeZone) {
        breakdownParams.set('tz', next.timeZone);
      }
      const breakdownQuery = breakdownParams.toString();
      void Promise.all([
        apiFetch<SourceBreakdown>(
          `/cbr/students/${encodeURIComponent(studentId)}/source-breakdown${
            breakdownQuery ? `?${breakdownQuery}` : ''
          }`,
        ).catch(() => null),
        apiFetch<{ consent: { consentDataSharing: boolean } }>(
          `/cbr/students/${encodeURIComponent(studentId)}/consent`,
        ).catch(() => null),
      ]).then(([breakdown, consent]) => {
        if (requestId !== requestIdRef.current) return;
        setSourceBreakdown(breakdown);
        setDataSharingConsent(consent?.consent?.consentDataSharing ?? false);
      });
      setLoadedAt(new Date());
      setCommentsDraft(next.teacherComments?.comments ?? '');
      setStepsDraft(next.teacherComments?.nextTeachingSteps ?? '');

      // Auto-expand focused attempt session or the most recent session
      if (focusAttemptId) {
        const matchSession = next.sessions.find((s) => s.attemptIds.includes(focusAttemptId));
        if (matchSession) {
          setExpandedSessionKeys(new Set([matchSession.key]));
        }
      } else if (next.sessions.length > 0) {
        setExpandedSessionKeys(new Set([next.sessions[0].key]));
      } else {
        setExpandedSessionKeys(new Set());
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load learner report.');
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [studentId, localRange, localWeek, appliedStartDate, appliedEndDate, focusAttemptId]);

  useEffect(() => {
    void load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [load]);

  const thresholds: ProgressClassificationThresholds = useMemo(
    () => report?.thresholds ?? DEFAULT_CLASSIFICATION_THRESHOLDS,
    [report],
  );

  const timeZone = report?.timeZone ?? DEFAULT_REPORT_TIMEZONE;

  const skillProgress = useMemo(() => {
    if (!report) return [];
    if (report.skillProgress) return report.skillProgress;
    return computeSkillProgressList(toMetricAttempts(report.recentAttempts), thresholds, timeZone);
  }, [report, thresholds, timeZone]);

  const allNotes = useMemo(() => {
    if (!report) return [];
    return report.recentAttempts
      .flatMap((a) =>
        a.educatorNotes.map((note) => ({
          note,
          attempt: a,
        })),
      )
      .sort((a, b) => new Date(b.note.createdAt).getTime() - new Date(a.note.createdAt).getTime());
  }, [report]);

  const independence = useMemo(() => {
    if (!report) return null;
    if (report.independence) return report.independence;
    return computeAssistanceDistribution(
      toMetricAttempts(report.recentAttempts),
      allNotes.map((item) => item.note),
    );
  }, [report, allNotes]);

  const historicalComparisons = useMemo(() => {
    if (!report) return [];
    if (report.historicalComparisons) return report.historicalComparisons;
    return computeComparableHistoryGroups(toMetricAttempts(report.recentAttempts));
  }, [report]);

  const attemptById = useMemo(() => {
    const map = new Map<string, SessionComparisonEntry>();
    for (const entry of report?.recentAttempts ?? []) {
      map.set(entry.attemptId, entry);
    }
    return map;
  }, [report]);

  const availableSkills = useMemo(() => {
    const set = new Set<string>();
    for (const entry of report?.recentAttempts ?? []) {
      const label = entry.skillCategory?.trim() || CATEGORY_LABELS[entry.activityType];
      if (label) set.add(label);
    }
    return Array.from(set).sort();
  }, [report]);

  const availableActivities = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of report?.recentAttempts ?? []) {
      map.set(entry.activityId, entry.activityTitle);
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [report]);

  const filteredSessions = useMemo(() => {
    if (!report) return [];
    return report.sessions
      .map((session) => {
        const attempts = session.attemptIds
          .map((id) => attemptById.get(id))
          .filter((a): a is SessionComparisonEntry => Boolean(a))
          .filter((a) => {
            const skillLabel = a.skillCategory?.trim() || CATEGORY_LABELS[a.activityType];
            if (skillFilter !== 'ALL' && skillLabel !== skillFilter) return false;
            if (activityFilter !== 'ALL' && a.activityId !== activityFilter) return false;
            const dateIso = a.startedAt.slice(0, 10);
            if (historyFrom && dateIso < historyFrom) return false;
            if (historyTo && dateIso > historyTo) return false;
            return true;
          });
        return { session, attempts };
      })
      .filter((item) => item.attempts.length > 0);
  }, [report, attemptById, skillFilter, activityFilter, historyFrom, historyTo]);

  function handleSelectRange(next: ReportRange) {
    setLocalWeek(undefined);
    setAppliedStartDate('');
    setAppliedEndDate('');
    setCustomOpen(false);
    setLocalRange(next);
    onChangeRange?.(next);
  }

  function handleApplyCustomDates() {
    if (!draftStartDate || !draftEndDate) {
      setActionError('Choose both start and end dates.');
      return;
    }
    if (draftStartDate > draftEndDate) {
      setActionError('Start date must be on or before end date.');
      return;
    }
    setActionError(null);
    setLocalWeek(undefined);
    setAppliedStartDate(draftStartDate);
    setAppliedEndDate(draftEndDate);
    setCustomOpen(false);
    onChangeCustomDates?.(draftStartDate, draftEndDate);
  }

  async function handleDownloadPdf() {
    if (!report || !dataSharingConsent || pdfState === 'loading') return;
    setPdfState('loading');
    setActionError(null);
    try {
      await progressService.downloadStudentPdf(studentId, report.student.displayName, {
        range: localRange,
        week: localWeek,
        startDate: appliedStartDate || undefined,
        endDate: appliedEndDate || undefined,
        tz: timeZone,
      });
      setPdfState('success');
      window.setTimeout(() => setPdfState('idle'), 1800);
    } catch (err) {
      setPdfState('error');
      window.setTimeout(() => setPdfState('idle'), 2200);
      setActionError(err instanceof Error ? err.message : 'Unable to generate PDF report.');
    }
  }

  async function handleSaveComments(e: FormEvent) {
    e.preventDefault();
    if (!report || commentsSaving) return;
    setCommentsSaving(true);
    setActionError(null);
    setCommentsSavedNotice(null);
    try {
      const saved = await progressService.saveTeacherComments(studentId, {
        comments: commentsDraft,
        nextTeachingSteps: stepsDraft,
      });
      setReport((cur) => (cur ? { ...cur, teacherComments: saved } : cur));
      setCommentsSavedNotice('Comments saved');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save teacher comments.');
    } finally {
      setCommentsSaving(false);
    }
  }

  async function handleNoteSaved(result: AddNoteResult) {
    const wasEdit = Boolean(noting?.editingNote);
    setNoting(null);
    if (result.status === 'synced') {
      setBanner(wasEdit ? 'Observation updated.' : 'Observation saved.');
      await load();
    } else {
      setBanner('Observation queued on this device and will sync when online.');
    }
  }

  async function handleDeleteNote(noteId: string) {
    setDeletingNoteId(noteId);
    setActionError(null);
    try {
      await progressService.deleteNote(noteId);
      setConfirmDeleteNoteId(null);
      setBanner('Observation removed.');
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove this observation.');
    } finally {
      setDeletingNoteId(null);
    }
  }

  function toggleSession(key: string) {
    setExpandedSessionKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const hasCustomApplied = Boolean(appliedStartDate && appliedEndDate);

  const completionPct = report
    ? weightedPct(report.summary.completedAttempts, report.summary.totalAttempts)
    : null;
  const accuracyPct = report
    ? (report.summary.weightedAccuracyPct ??
      weightedPct(report.summary.totalCorrect, report.summary.totalQuestions))
    : null;
  const independentPct =
    report?.summary.independentRatePct ?? independence?.independentRatePct ?? null;

  return (
    <div className="pr-panel">
      {/* Unified Top Bar */}
      <div className="pr-report-topbar pr-no-print">
        <div className="pr-topbar-left">
          <button type="button" className="btn pr-small-btn ms-icon-inline" onClick={onBack}>
            <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
            <span>All learners</span>
          </button>

          {learners && learners.length > 0 && onSelectStudent && (
            <label className="pr-learner-switcher">
              <span className="pr-sr-only">Select learner</span>
              <select
                aria-label="Select learner"
                className="ms-input pr-switcher-select"
                value={studentId}
                onChange={(e) => onSelectStudent(e.target.value)}
              >
                {learners.map((l) => (
                  <option key={l.studentId} value={l.studentId}>
                    {l.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="pr-topbar-controls">
          <div className="pr-range" role="group" aria-label="Reporting period">
            {REPORT_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                className={`pr-range-btn ${
                  !localWeek && !hasCustomApplied && localRange === r ? 'pr-range-btn--on' : ''
                }`}
                aria-pressed={!localWeek && !hasCustomApplied && localRange === r}
                onClick={() => handleSelectRange(r)}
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
            onClick={() => setThresholdsOpen(true)}
            disabled={!report}
          >
            <SlidersHorizontal size={15} strokeWidth={2} aria-hidden="true" />
            <span>Thresholds</span>
          </button>

          <MorphButton
            type="button"
            state={pdfState}
            idleLabel="Download PDF"
            loadingLabel="Preparing PDF..."
            successLabel="Downloaded"
            errorLabel="Retry PDF"
            idleIcon={<Download size={15} strokeWidth={2} />}
            className="btn btn-primary pr-small-btn ms-icon-inline"
            disabled={!report || !dataSharingConsent}
            onClick={() => void handleDownloadPdf()}
          />
          {!dataSharingConsent && (
            <p role="status">PDF export disabled. Guardian data-sharing consent is missing.</p>
          )}

          <button
            type="button"
            className="btn pr-small-btn ms-icon-inline"
            onClick={() => window.print()}
            disabled={!report}
          >
            <Printer size={15} strokeWidth={2} aria-hidden="true" />
            <span>Print</span>
          </button>

          <button
            type="button"
            className="btn pr-small-btn ms-icon-inline"
            aria-label="Refresh report"
            onClick={() => void load()}
            disabled={isLoading}
          >
            <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
          </button>

          {loadedAt && (
            <span className="pr-meta pr-updated-stamp">
              Last updated{' '}
              {loadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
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
          <button
            type="button"
            className="btn btn-primary pr-small-btn"
            onClick={handleApplyCustomDates}
          >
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

      {banner && (
        <div role="status" className="pr-banner pr-no-print">
          <span>{banner}</span>
          <button type="button" className="pr-inline-link" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="ms-alert-error pr-no-print">
          {actionError}
        </div>
      )}

      {error && (
        <div role="alert" className="ms-alert-error">
          {error}{' '}
          <button type="button" className="pr-inline-link" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {isLoading && !report && (
        <div role="status" aria-label="Loading student progress report">
          <ReportSkeleton />
        </div>
      )}

      {report && (
        <article className="pr-document" aria-label="Student Progress Report">
          {/* Canonical Document Header */}
          <header className="pr-doc-header">
            <div>
              <p className="pr-doc-eyebrow">MindSpark · PPDK Universiti Sains Malaysia</p>
              <h1 className="pr-doc-title">Student Progress Report</h1>
              <p className="pr-meta">
                Individual learning progress · {report.periodLabel ?? RANGE_LABELS[localRange]}
              </p>
            </div>
            <div className="pr-doc-meta">
              <span className="pr-meta">Report date: {formatDate(report.generatedAt)}</span>
              <span className="pr-meta">
                Educator: {report.assignedEducatorName ?? user.fullName}
              </span>
            </div>
          </header>

          {/* Section A: Student Overview */}
          <section className="ms-card pr-section" aria-labelledby="sec-overview">
            <div className="pr-identity-bar">
              <LearnerAvatar
                studentId={report.student.id}
                displayName={report.student.displayName}
                avatarColor={report.student.avatarColor}
                avatarPreset={report.student.avatarEmoji}
                size={48}
                shape="circle"
              />
              <div className="pr-identity-meta">
                <h2 id="sec-overview" className="pr-learner-name">
                  {report.student.displayName}
                </h2>
                <p className="pr-meta">
                  Age {report.student.ageGroup}
                  {report.student.developmentalTier
                    ? ` · ${TIER_LABEL[report.student.developmentalTier] ?? report.student.developmentalTier}`
                    : ''}{' '}
                  · {report.summary.sessionsCount} recorded{' '}
                  {report.summary.sessionsCount === 1 ? 'session' : 'sessions'} ·{' '}
                  {report.summary.lastSessionAt
                    ? `Last activity ${formatDate(report.summary.lastSessionAt)}`
                    : 'No activities recorded'}
                </p>
              </div>
            </div>

            <div className="pr-kpi-grid">
              <div className="pr-kpi-card">
                <span className="pr-kpi-label">Activities completed</span>
                <strong className="pr-kpi-value">
                  {report.summary.completedAttempts}/{report.summary.totalAttempts}
                </strong>
                <span className="pr-kpi-sub">
                  {completionPct !== null
                    ? `${Math.round(completionPct)}% completion rate`
                    : 'No attempts in period'}
                </span>
              </div>

              <div className="pr-kpi-card">
                <span className="pr-kpi-label">Classroom Mastery</span>
                <strong className="pr-kpi-value">
                  {sourceBreakdown?.classroom
                    ? sourceBreakdown.classroom.count > 0
                      ? `${Math.round(sourceBreakdown.classroom.averageAccuracy)}%`
                      : 'No Data'
                    : formatPercentage(accuracyPct, 'No Data')}
                </strong>
                <span className="pr-kpi-sub">
                  {sourceBreakdown?.classroom
                    ? `${sourceBreakdown.classroom.count} classroom attempts`
                    : formatFractionLabel(
                        report.summary.totalCorrect,
                        report.summary.totalQuestions,
                        'responses',
                      )}
                </span>
              </div>
              <div className="pr-kpi-card">
                <span className="pr-kpi-label">Home Practice (Supplementary)</span>
                <strong className="pr-kpi-value">
                  {sourceBreakdown?.home && sourceBreakdown.home.count > 0
                    ? `${Math.round(sourceBreakdown.home.averageAccuracy)}%`
                    : 'No Data'}
                </strong>
                <span className="pr-kpi-sub">
                  {sourceBreakdown?.home?.count ?? 0} attempts · Practice completed at home (may
                  include caregiver assistance).
                </span>
              </div>

              <div className="pr-kpi-card">
                <span className="pr-kpi-label">Independent response rate</span>
                <strong className="pr-kpi-value">
                  {formatPercentage(independentPct, 'No Data')}
                </strong>
                <span className="pr-kpi-sub">
                  {independence && independence.knownAssistanceResponses > 0
                    ? `${independence.independentResponses} of ${independence.knownAssistanceResponses} classified responses`
                    : 'Assistance not classified'}
                </span>
              </div>

              <div className="pr-kpi-card">
                <span className="pr-kpi-label">Recorded observations</span>
                <strong className="pr-kpi-value">{report.summary.notesCount}</strong>
                <span className="pr-kpi-sub">Teacher notes in period</span>
              </div>
            </div>
          </section>

          {/* Section B: Learning Progress */}
          <section className="ms-card pr-section" aria-labelledby="sec-learning-progress">
            <div className="pr-section-head">
              <div>
                <h2 id="sec-learning-progress" className="pr-section-title">
                  Learning progress
                </h2>
                <p className="pr-meta">
                  Rules: Consistent at {thresholds.consistentMinPct}% or above, Developing from{' '}
                  {thresholds.developingMinPct}%, minimum {thresholds.minValidResponses} responses
                  across {thresholds.minDistinctSessions} sessions
                </p>
              </div>
              <button
                type="button"
                className="btn pr-small-btn ms-icon-inline pr-no-print"
                onClick={() => setThresholdsOpen(true)}
              >
                <SlidersHorizontal size={14} strokeWidth={2} aria-hidden="true" />
                <span>Configure rules</span>
              </button>
            </div>

            {skillProgress.length === 0 ? (
              <p className="pr-meta">No skill activity recorded in this reporting period.</p>
            ) : (
              <ul className="pr-skill-list">
                {skillProgress.map((skill) => {
                  const meta = CLASSIFICATION_META[skill.classification];
                  return (
                    <li key={skill.skillKey} className="pr-skill-row">
                      <div className="pr-skill-top">
                        <div>
                          <span className="pr-strong">{skill.skillName}</span>
                          <span className="pr-meta" style={{ marginLeft: '10px' }}>
                            {skill.totalQuestions > 0
                              ? `${skill.totalCorrect} of ${skill.totalQuestions} correct · ${skill.sessionsCount} ${skill.sessionsCount === 1 ? 'session' : 'sessions'}`
                              : `${skill.attemptsCount} incomplete`}
                          </span>
                        </div>
                        <div className="pr-skill-right">
                          <strong className="pr-skill-pct">
                            {formatPercentage(skill.accuracyPct, 'No Data')}
                          </strong>
                          <span className={`pr-badge pr-badge--${meta.tone}`}>
                            {skill.classificationLabel}
                          </span>
                        </div>
                      </div>

                      <div className="pr-bar-track" aria-hidden="true">
                        <div
                          className={`pr-bar-fill pr-bar-fill--${meta.tone}`}
                          style={{
                            width: `${skill.accuracyPct !== null ? Math.min(100, Math.round(skill.accuracyPct)) : 0}%`,
                          }}
                        />
                      </div>

                      <div className="pr-skill-foot">
                        <span className="pr-meta">{skill.evidenceNote}</span>
                        {skill.comparableDeltaPts !== null && (
                          <span className="pr-meta">
                            Same-task change: {trendLabel(skill.comparableDeltaPts).text}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {historicalComparisons.length > 0 && (
              <div className="pr-subsection">
                <h3 className="pr-sub-title">
                  Like-for-like activity comparison (same activity and difficulty)
                </h3>
                <div className="pr-table-wrap">
                  <table className="pr-table">
                    <thead>
                      <tr>
                        <th scope="col">Activity</th>
                        <th scope="col">Difficulty</th>
                        <th scope="col">Completed</th>
                        <th scope="col">First to latest</th>
                        <th scope="col">Change</th>
                        <th scope="col" className="pr-no-print">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {historicalComparisons.map((group) => {
                        const trend =
                          group.completedCount >= 2 ? trendLabel(group.accuracyDeltaPts) : null;
                        return (
                          <tr key={`${group.activityId}-${group.difficulty}`}>
                            <td>
                              <span className="pr-strong">{group.activityTitle}</span>
                              <div className="pr-meta">
                                {group.activityCode} · {CATEGORY_LABELS[group.activityType]}
                              </div>
                            </td>
                            <td>{DIFFICULTY_LABELS[group.difficulty]}</td>
                            <td>{group.completedCount}</td>
                            <td>
                              {group.completedCount >= 2
                                ? `${Math.round(group.firstAccuracyPct)}% to ${Math.round(group.latestAccuracyPct)}%`
                                : `${Math.round(group.latestAccuracyPct)}%`}
                            </td>
                            <td>
                              {trend ? (
                                <span className={`pr-trend pr-trend--${trend.tone}`}>
                                  {trend.symbol} {trend.text}
                                </span>
                              ) : (
                                <span className="pr-meta">Need 2 completed to compare</span>
                              )}
                            </td>
                            <td className="pr-no-print">
                              <button
                                type="button"
                                className="btn pr-small-btn"
                                onClick={() =>
                                  setComparing({
                                    activityId: group.activityId,
                                    activityTitle: group.activityTitle,
                                    difficulty: group.difficulty,
                                  })
                                }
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
          </section>

          {/* Section C: Independence and Assistance */}
          {independence && (
            <section className="ms-card pr-section" aria-labelledby="sec-independence">
              <div className="pr-section-head">
                <div>
                  <h2 id="sec-independence" className="pr-section-title">
                    Independence and assistance
                  </h2>
                  <p className="pr-meta">
                    Correct responses and assistance levels are tracked separately so prompted work
                    is never confused with independent work.
                  </p>
                </div>
              </div>

              <div className="pr-assist-grid">
                <div className="pr-assist-item">
                  <span className="pr-meta">Independent responses</span>
                  <strong className="pr-assist-val">{independence.independentResponses}</strong>
                  <span className="pr-meta">
                    {formatPercentage(independence.independentRatePct, 'No Data')} of classified
                  </span>
                </div>
                <div className="pr-assist-item">
                  <span className="pr-meta">Verbal prompts</span>
                  <strong className="pr-assist-val">{independence.verbalPromptResponses}</strong>
                  <span className="pr-meta">Recorded responses</span>
                </div>
                <div className="pr-assist-item">
                  <span className="pr-meta">Visual prompts</span>
                  <strong className="pr-assist-val">{independence.visualPromptResponses}</strong>
                  <span className="pr-meta">Hints or cues</span>
                </div>
                <div className="pr-assist-item">
                  <span className="pr-meta">Gesture or physical assistance</span>
                  <strong className="pr-assist-val">
                    {independence.gestureAssistanceResponses +
                      independence.physicalAssistanceResponses}
                  </strong>
                  <span className="pr-meta">Guided responses</span>
                </div>
                <div className="pr-assist-item">
                  <span className="pr-meta">Retries recorded</span>
                  <strong className="pr-assist-val">{independence.totalRetries}</strong>
                  <span className="pr-meta">
                    {independence.retryResponses} responses with retry (
                    {formatPercentage(independence.retryRatePct, 'No Data')})
                  </span>
                </div>
              </div>

              {independence.missingAssistanceResponses > 0 && (
                <div className="pr-info-panel" role="note">
                  {independence.missingAssistanceResponses} scored{' '}
                  {independence.missingAssistanceResponses === 1
                    ? 'response has'
                    : 'responses have'}{' '}
                  unrecorded assistance metadata. It is shown separately and excluded from the
                  independent response rate.
                </div>
              )}
            </section>
          )}

          {/* Section D: Learning History */}
          <section className="ms-card pr-section" aria-labelledby="sec-history">
            <div className="pr-section-head">
              <div>
                <h2 id="sec-history" className="pr-section-title">
                  Learning history
                </h2>
                <p className="pr-meta">
                  Chronological sessions and activities. Select a session to view details or add an
                  observation.
                </p>
              </div>
            </div>

            <div className="pr-history-filters pr-no-print">
              <label className="pr-filter-field">
                <span className="pr-meta">Skill category</span>
                <select
                  className="ms-input"
                  aria-label="Filter by skill category"
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                >
                  <option value="ALL">All skills</option>
                  {availableSkills.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pr-filter-field">
                <span className="pr-meta">Activity</span>
                <select
                  className="ms-input"
                  aria-label="Filter by activity"
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value)}
                >
                  <option value="ALL">All activities</option>
                  {availableActivities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pr-filter-field">
                <span className="pr-meta">From date</span>
                <input
                  type="date"
                  className="ms-input"
                  aria-label="History from date"
                  value={historyFrom}
                  onChange={(e) => setHistoryFrom(e.target.value)}
                />
              </label>

              <label className="pr-filter-field">
                <span className="pr-meta">To date</span>
                <input
                  type="date"
                  className="ms-input"
                  aria-label="History to date"
                  value={historyTo}
                  onChange={(e) => setHistoryTo(e.target.value)}
                />
              </label>
            </div>

            {filteredSessions.length === 0 ? (
              <p className="pr-meta">No learning sessions match the selected filters.</p>
            ) : (
              <ul className="pr-session-list">
                {filteredSessions.map(({ session, attempts }) => {
                  const isOpen = expandedSessionKeys.has(session.key);
                  return (
                    <li key={session.key} className="pr-session-item">
                      <button
                        type="button"
                        className="pr-session-toggle"
                        aria-expanded={isOpen}
                        onClick={() => toggleSession(session.key)}
                      >
                        <span className="ms-icon-inline">
                          {isOpen ? (
                            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                          )}
                          <span className="pr-strong">{formatDate(session.startedAt)}</span>
                          <span className="pr-meta">{formatTime(session.startedAt)}</span>
                        </span>
                        <span className="pr-meta">
                          {session.completedCount}/{session.attemptsCount} completed ·{' '}
                          {session.totalQuestions > 0
                            ? `${session.correctCount} of ${session.totalQuestions} correct (${Math.round(session.averageAccuracy)}%)`
                            : 'No score'}{' '}
                          · {session.notesCount}{' '}
                          {session.notesCount === 1 ? 'observation' : 'observations'}
                        </span>
                      </button>

                      {isOpen && (
                        <ul className="pr-attempt-list">
                          {attempts.map((attempt) => {
                            const isFocused = attempt.attemptId === focusAttemptId;
                            return (
                              <li
                                key={attempt.attemptId}
                                className={`pr-attempt-row ${isFocused ? 'pr-attempt-row--focus' : ''}`}
                              >
                                <div className="pr-attempt-info">
                                  <div className="pr-attempt-title">
                                    <span className="pr-strong">{attempt.activityTitle}</span>
                                    <span className="pr-badge pr-badge--muted">
                                      {DIFFICULTY_LABELS[attempt.difficulty]}
                                    </span>
                                    <span className="pr-badge pr-badge--blue">
                                      {STATUS_LABELS[attempt.status]}
                                    </span>
                                  </div>
                                  <p className="pr-meta">
                                    {attempt.totalQuestions > 0
                                      ? `${scoreLabel(attempt.correctCount, attempt.totalQuestions)} (${Math.round(attempt.accuracy)}%)`
                                      : 'No scored questions'}{' '}
                                    · {attempt.retries}{' '}
                                    {attempt.retries === 1 ? 'retry' : 'retries'} ·{' '}
                                    {formatTime(attempt.startedAt)}
                                  </p>
                                </div>

                                <div className="pr-attempt-actions pr-no-print">
                                  <button
                                    type="button"
                                    className="btn pr-small-btn"
                                    onClick={() =>
                                      setComparing({
                                        activityId: attempt.activityId,
                                        activityTitle: attempt.activityTitle,
                                        difficulty: attempt.difficulty,
                                      })
                                    }
                                  >
                                    Compare
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-primary pr-small-btn ms-icon-inline"
                                    onClick={() => setNoting({ attempt, editingNote: null })}
                                  >
                                    <Plus size={14} strokeWidth={2} aria-hidden="true" />
                                    <span>Add observation</span>
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Section E: Teacher Observations and Comments */}
          <section className="ms-card pr-section" aria-labelledby="sec-observations">
            <div className="pr-section-head">
              <div>
                <h2 id="sec-observations" className="pr-section-title">
                  Teacher observations and comments
                </h2>
                <p className="pr-meta">
                  Teacher-written observations and next teaching steps. No automated text is
                  generated.
                </p>
              </div>
            </div>

            {allNotes.length === 0 ? (
              <p className="pr-meta">
                No observations recorded yet. Expand a session above to add one.
              </p>
            ) : (
              <ul className="pr-note-list">
                {allNotes.map(({ note, attempt }) => {
                  const canManage = user.role === 'ADMIN' || note.educatorId === user.id;
                  const confirming = confirmDeleteNoteId === note.id;
                  return (
                    <li key={note.id} className="pr-note-card">
                      <div className="pr-note-head">
                        <div className="pr-note-tags">
                          {note.category && (
                            <span className="pr-badge pr-badge--blue">{note.category}</span>
                          )}
                          <span className="pr-badge pr-badge--muted">
                            {ASSISTANCE_INFO[note.assistanceLevel]?.label ?? note.assistanceLevel}
                          </span>
                          <span className="pr-meta">
                            {attempt.activityTitle} · {formatDate(note.createdAt)}
                          </span>
                        </div>

                        {canManage && (
                          <div className="pr-note-actions pr-no-print">
                            {confirming ? (
                              <>
                                <button
                                  type="button"
                                  className="btn pr-small-btn pr-btn-danger"
                                  disabled={deletingNoteId === note.id}
                                  onClick={() => void handleDeleteNote(note.id)}
                                >
                                  {deletingNoteId === note.id ? 'Removing...' : 'Confirm delete'}
                                </button>
                                <button
                                  type="button"
                                  className="btn pr-small-btn"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="btn pr-small-btn ms-icon-inline"
                                  aria-label={`Edit observation for ${attempt.activityTitle}`}
                                  onClick={() => setNoting({ attempt, editingNote: note })}
                                >
                                  <Pencil size={13} strokeWidth={2} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn pr-small-btn ms-icon-inline"
                                  aria-label={`Delete observation for ${attempt.activityTitle}`}
                                  onClick={() => setConfirmDeleteNoteId(note.id)}
                                >
                                  <Trash2 size={13} strokeWidth={2} aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="pr-note-body">{note.text || 'No comment text recorded.'}</p>
                      <p className="pr-meta">Recorded by {note.educatorName ?? 'Educator'}</p>
                    </li>
                  );
                })}
              </ul>
            )}

            <form className="pr-comments-form" onSubmit={handleSaveComments}>
              <div className="pr-comments-grid">
                <label className="pr-field">
                  <span className="pr-legend">Teacher's comments</span>
                  <textarea
                    className="ms-input pr-textarea"
                    rows={4}
                    value={commentsDraft}
                    onChange={(e) => {
                      setCommentsDraft(e.target.value);
                      setCommentsSavedNotice(null);
                    }}
                    placeholder="Write classroom observations, support notes, and context."
                  />
                </label>

                <label className="pr-field">
                  <span className="pr-legend">Next teaching steps</span>
                  <textarea
                    className="ms-input pr-textarea"
                    rows={4}
                    value={stepsDraft}
                    onChange={(e) => {
                      setStepsDraft(e.target.value);
                      setCommentsSavedNotice(null);
                    }}
                    placeholder="Write specific activities, prompt levels, or skills to practise next."
                  />
                </label>
              </div>

              <div className="pr-comments-foot">
                <span className="pr-meta">
                  {report.teacherComments?.updatedAt
                    ? `Last saved by ${report.teacherComments.updatedBy ?? 'Educator'} on ${formatDate(report.teacherComments.updatedAt)}`
                    : 'Not saved yet'}
                  {commentsSavedNotice ? ` · ${commentsSavedNotice}` : ''}
                </span>
                <button
                  type="submit"
                  className="btn btn-primary pr-small-btn ms-icon-inline pr-no-print"
                  disabled={commentsSaving}
                >
                  <Save size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{commentsSaving ? 'Saving...' : 'Save comments'}</span>
                </button>
              </div>
            </form>
          </section>

          <footer className="pr-doc-footer">
            <span>
              Prepared by{' '}
              {report.teacherComments?.updatedBy ?? report.assignedEducatorName ?? user.fullName}
            </span>
            <span>Report date: {formatDate(report.generatedAt)}</span>
          </footer>
        </article>
      )}

      {thresholdsOpen && report && (
        <ThresholdsDialog
          studentId={studentId}
          studentName={report.student.displayName}
          initialThresholds={thresholds}
          onClose={() => setThresholdsOpen(false)}
          onSaved={(updated) => {
            setThresholdsOpen(false);
            setReport((cur) => (cur ? { ...cur, thresholds: updated } : cur));
            setBanner('Classification thresholds updated.');
            void load();
          }}
        />
      )}

      {noting && report && (
        <ObservationDialog
          studentId={studentId}
          studentName={report.student.displayName}
          attempt={noting.attempt}
          editingNote={noting.editingNote}
          onClose={() => setNoting(null)}
          onSaved={(result) => void handleNoteSaved(result)}
        />
      )}

      {comparing && report && (
        <ComparisonDialog
          studentId={studentId}
          studentName={report.student.displayName}
          activityId={comparing.activityId}
          activityTitle={comparing.activityTitle}
          difficulty={comparing.difficulty}
          onClose={() => setComparing(null)}
        />
      )}
    </div>
  );
}
