import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Pencil,
  Plus,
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
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import { ComparisonDialog } from './ComparisonDialog.js';
import { ObservationDialog } from './ObservationDialog.js';
import { ThresholdsDialog } from './ThresholdsDialog.js';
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

interface NormalizedSourceBreakdown {
  classroom: { attempts: number; accuracy: number };
  home: { attempts: number; accuracy: number };
}

interface CbrSourceBreakdownResponse {
  classroom?: { count?: number; averageAccuracy?: number; attempts?: number; accuracy?: number };
  home?: { count?: number; averageAccuracy?: number; attempts?: number; accuracy?: number };
}

const TIER_LABEL: Record<string, string> = {
  KINDERGARTEN: 'Early Years (3 to 6)',
  EARLY_YEARS: 'Early Years (3 to 6)',
  PRIMARY: 'Primary (7 to 12)',
  TEEN: 'Secondary (13 to 17)',
  SECONDARY: 'Secondary (13 to 17)',
};

function normalizeSourceBreakdown(
  primary?: StudentProgressReport['sourceBreakdown'],
  fallback?: CbrSourceBreakdownResponse | null,
): NormalizedSourceBreakdown | null {
  if (primary) {
    return {
      classroom: {
        attempts: primary.classroom.attempts,
        accuracy: primary.classroom.accuracy,
      },
      home: {
        attempts: primary.home.attempts,
        accuracy: primary.home.accuracy,
      },
    };
  }
  if (fallback?.classroom || fallback?.home) {
    return {
      classroom: {
        attempts: fallback.classroom?.attempts ?? fallback.classroom?.count ?? 0,
        accuracy: fallback.classroom?.accuracy ?? fallback.classroom?.averageAccuracy ?? 0,
      },
      home: {
        attempts: fallback.home?.attempts ?? fallback.home?.count ?? 0,
        accuracy: fallback.home?.accuracy ?? fallback.home?.averageAccuracy ?? 0,
      },
    };
  }
  return null;
}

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
  const [cbrBreakdown, setCbrBreakdown] = useState<CbrSourceBreakdownResponse | null>(null);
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
      setCbrBreakdown(null);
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

      // Fetch guardian data-sharing consent (and CBR source breakdown only if report omitted it)
      const consentPromise = apiFetch<{ consent?: { consentDataSharing?: boolean } }>(
        `/cbr/students/${encodeURIComponent(studentId)}/consent`,
      ).catch(() => null);

      let breakdownPromise: Promise<CbrSourceBreakdownResponse | null> = Promise.resolve(null);
      if (!next.sourceBreakdown) {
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
        breakdownPromise = apiFetch<CbrSourceBreakdownResponse>(
          `/cbr/students/${encodeURIComponent(studentId)}/source-breakdown${
            breakdownQuery ? `?${breakdownQuery}` : ''
          }`,
        ).catch(() => null);
      }

      void Promise.all([breakdownPromise, consentPromise]).then(([breakdown, consent]) => {
        if (requestId !== requestIdRef.current) return;
        if (breakdown) setCbrBreakdown(breakdown);
        if (typeof consent?.consent?.consentDataSharing === 'boolean') {
          setDataSharingConsent(consent.consent.consentDataSharing);
        } else {
          setDataSharingConsent(true);
        }
      });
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

  const sourceBreakdown = useMemo(
    () => normalizeSourceBreakdown(report?.sourceBreakdown, cbrBreakdown),
    [report?.sourceBreakdown, cbrBreakdown],
  );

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

  const comparableCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of historicalComparisons) {
      map.set(`${g.activityId}:${g.difficulty}`, g.completedCount);
    }
    return map;
  }, [historicalComparisons]);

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

  const classroomMasteryValue = sourceBreakdown
    ? sourceBreakdown.classroom.attempts > 0
      ? `${Math.round(sourceBreakdown.classroom.accuracy)}%`
      : 'No Data'
    : formatPercentage(accuracyPct, 'No Data');

  const classroomMasterySub = sourceBreakdown
    ? sourceBreakdown.classroom.attempts > 0
      ? `${sourceBreakdown.classroom.attempts} classroom ${sourceBreakdown.classroom.attempts === 1 ? 'attempt' : 'attempts'}`
      : 'No classroom attempts in period'
    : formatFractionLabel(
        report?.summary.totalCorrect ?? 0,
        report?.summary.totalQuestions ?? 0,
        'responses',
      );

  const homePracticeValue =
    sourceBreakdown && sourceBreakdown.home.attempts > 0
      ? `${Math.round(sourceBreakdown.home.accuracy)}%`
      : 'No Data';

  const homePracticeSub =
    sourceBreakdown && sourceBreakdown.home.attempts > 0
      ? `${sourceBreakdown.home.attempts} home ${sourceBreakdown.home.attempts === 1 ? 'attempt' : 'attempts'} (supplementary)`
      : '0 home attempts in period';

  const educationLevelText = report
    ? [
        report.student.developmentalTier
          ? (TIER_LABEL[report.student.developmentalTier] ?? report.student.developmentalTier)
          : null,
        report.student.schoolLevel ?? null,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div className="pr-panel">
      {/* Streamlined Apple Toolbar: Back, Student Selector, Period, Custom Dates, Refresh, Download PDF */}
      <div className="pr-report-nav" aria-label="Report controls">
        <div className="pr-report-nav-row">
          <div className="pr-topbar-left">
            <button type="button" className="pr-btn pr-btn--subtle" onClick={onBack}>
              <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
              <span>All learners</span>
            </button>

            {learners && learners.length > 0 && onSelectStudent && (
              <label className="pr-learner-switcher">
                <span className="pr-sr-only">Select learner</span>
                <select
                  aria-label="Select learner"
                  className="pr-select pr-switcher-select"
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

          <div className="pr-topbar-actions">
            <button
              type="button"
              className="pr-btn pr-btn--subtle pr-btn--icon"
              aria-label="Refresh report"
              onClick={() => void load()}
              disabled={isLoading}
            >
              <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
            </button>

            <MorphButton
              type="button"
              state={pdfState}
              idleLabel="Download PDF"
              loadingLabel="Preparing PDF..."
              successLabel="Downloaded"
              errorLabel="Retry PDF"
              idleIcon={<Download size={15} strokeWidth={2} />}
              className="pr-btn pr-btn--primary"
              disabled={!report || !dataSharingConsent}
              onClick={() => void handleDownloadPdf()}
            />
          </div>
        </div>

        <div className="pr-report-nav-row pr-report-nav-row--sub">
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
              className={`pr-btn pr-btn--subtle ${hasCustomApplied || customOpen ? 'pr-btn--active' : ''}`}
              aria-expanded={customOpen}
              onClick={() => setCustomOpen((o) => !o)}
            >
              <Calendar size={15} strokeWidth={2} aria-hidden="true" />
              <span>
                {hasCustomApplied ? `${appliedStartDate} to ${appliedEndDate}` : 'Custom dates'}
              </span>
            </button>
          </div>

          <div className="pr-topbar-meta">
            {!dataSharingConsent && (
              <p role="status" className="pr-meta pr-consent-note">
                PDF export disabled. Guardian data-sharing consent is missing.
              </p>
            )}
            {loadedAt && (
              <span className="pr-meta pr-updated-stamp">
                Updated{' '}
                {loadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
        </div>
      </div>

      {customOpen && (
        <div className="pr-surface pr-custom-range-bar">
          <label className="pr-custom-date-field">
            <span className="pr-field-label">Start date</span>
            <input
              type="date"
              className="pr-input"
              value={draftStartDate}
              onChange={(e) => setDraftStartDate(e.target.value)}
            />
          </label>
          <label className="pr-custom-date-field">
            <span className="pr-field-label">End date</span>
            <input
              type="date"
              className="pr-input"
              value={draftEndDate}
              onChange={(e) => setDraftEndDate(e.target.value)}
            />
          </label>
          <button type="button" className="pr-btn pr-btn--primary" onClick={handleApplyCustomDates}>
            Apply dates
          </button>
          {hasCustomApplied && (
            <button
              type="button"
              className="pr-btn pr-btn--subtle"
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
        <div role="status" className="pr-banner">
          <span>{banner}</span>
          <button type="button" className="pr-inline-link" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="ms-alert-error">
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
          {/* Editorial Report Header + Student Identity */}
          <header className="pr-surface pr-doc-intro">
            <div className="pr-doc-header-top">
              <div className="pr-doc-brand">
                <p className="pr-doc-eyebrow">MindSpark · PPDK Universiti Sains Malaysia</p>
                <h1 className="pr-doc-title">Student Progress Report</h1>
                <p className="pr-supporting">
                  Reporting period: {report.periodLabel ?? RANGE_LABELS[localRange]}
                </p>
              </div>
              <dl className="pr-doc-meta-list">
                <div>
                  <dt>Report date</dt>
                  <dd>{formatDate(report.generatedAt)}</dd>
                </div>
                <div>
                  <dt>Educator</dt>
                  <dd>{report.assignedEducatorName ?? user.fullName}</dd>
                </div>
              </dl>
            </div>

            <div className="pr-identity-strip" aria-labelledby="sec-overview">
              <LearnerAvatar
                studentId={report.student.id}
                displayName={report.student.displayName}
                avatarColor={report.student.avatarColor}
                avatarPreset={report.student.avatarEmoji}
                size={52}
                shape="circle"
              />
              <div className="pr-identity-main">
                <h2 id="sec-overview" className="pr-learner-name">
                  {report.student.displayName}
                </h2>
                <div className="pr-identity-facts">
                  <span>Age {report.student.ageGroup}</span>
                  {educationLevelText && <span>{educationLevelText}</span>}
                  <span>
                    {report.summary.sessionsCount} recorded{' '}
                    {report.summary.sessionsCount === 1 ? 'session' : 'sessions'}
                  </span>
                  <span>
                    {report.summary.lastSessionAt
                      ? `Last activity ${formatDate(report.summary.lastSessionAt)}`
                      : 'No activities recorded'}
                  </span>
                </div>
              </div>
            </div>
          </header>

          {/* Performance Overview (5 Consistent KPIs) */}
          <section className="pr-surface pr-section" aria-labelledby="sec-kpis">
            <div className="pr-section-head">
              <h2 id="sec-kpis" className="pr-section-title">
                Performance overview
              </h2>
            </div>

            <div className="pr-kpi-grid">
              <div className="pr-kpi-item">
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

              <div className="pr-kpi-item">
                <span className="pr-kpi-label">Classroom mastery</span>
                <strong className="pr-kpi-value">{classroomMasteryValue}</strong>
                <span className="pr-kpi-sub">{classroomMasterySub}</span>
              </div>

              <div className="pr-kpi-item">
                <span className="pr-kpi-label">Home practice</span>
                <strong className="pr-kpi-value">{homePracticeValue}</strong>
                <span className="pr-kpi-sub">{homePracticeSub}</span>
              </div>

              <div className="pr-kpi-item">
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

              <div className="pr-kpi-item">
                <span className="pr-kpi-label">Recorded observations</span>
                <strong className="pr-kpi-value">{report.summary.notesCount}</strong>
                <span className="pr-kpi-sub">Educator notes in period</span>
              </div>
            </div>
          </section>

          {/* Two-Column Apple Health Summary: Learning Progress (left) + Independence & Assistance (right) */}
          <div className="pr-two-col-overview">
            {/* Learning Progress with Apple Health-style Progress Rings */}
            <section className="pr-surface pr-section" aria-labelledby="sec-learning-progress">
              <div className="pr-section-head">
                <div>
                  <h2 id="sec-learning-progress" className="pr-section-title">
                    Learning progress
                  </h2>
                  <p className="pr-meta">
                    Consistent {thresholds.consistentMinPct}%+, Developing{' '}
                    {thresholds.developingMinPct}%+, min {thresholds.minValidResponses} responses
                    across {thresholds.minDistinctSessions} sessions.
                  </p>
                </div>
                <button
                  type="button"
                  className="pr-btn pr-btn--subtle pr-btn--sm"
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
                    const isInsufficient = skill.classification === 'INSUFFICIENT_DATA';
                    const ringPct =
                      skill.accuracyPct !== null
                        ? Math.max(0, Math.min(100, Math.round(skill.accuracyPct)))
                        : 0;
                    const radius = 21;
                    const circumference = 2 * Math.PI * radius;
                    const dashOffset = circumference * (1 - ringPct / 100);
                    const ringColor = isInsufficient
                      ? '#8E8E93'
                      : meta.tone === 'green'
                        ? '#248A3D'
                        : meta.tone === 'blue'
                          ? '#2870CF'
                          : '#B25000';

                    return (
                      <li key={skill.skillKey} className="pr-skill-row pr-skill-row--ring">
                        <div
                          className="pr-skill-ring"
                          role="progressbar"
                          aria-label={`${skill.skillName}: ${formatPercentage(skill.accuracyPct, 'No Data')}, ${skill.classificationLabel}`}
                          aria-valuenow={ringPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <svg
                            width="52"
                            height="52"
                            viewBox="0 0 52 52"
                            aria-hidden="true"
                            className="pr-ring-svg"
                          >
                            <circle
                              cx="26"
                              cy="26"
                              r={radius}
                              fill="none"
                              stroke="#E5E5EA"
                              strokeWidth="5"
                              strokeDasharray={isInsufficient ? '3 3' : undefined}
                            />
                            {skill.accuracyPct !== null && (
                              <circle
                                cx="26"
                                cy="26"
                                r={radius}
                                fill="none"
                                stroke={ringColor}
                                strokeWidth="5"
                                strokeLinecap="round"
                                strokeDasharray={circumference}
                                strokeDashoffset={dashOffset}
                                opacity={isInsufficient ? 0.45 : 1}
                                transform="rotate(-90 26 26)"
                              />
                            )}
                          </svg>
                          <span className="pr-ring-label">
                            {formatPercentage(skill.accuracyPct, '--')}
                          </span>
                        </div>

                        <div className="pr-skill-body">
                          <div className="pr-skill-top">
                            <span className="pr-skill-name">{skill.skillName}</span>
                            <span className={`pr-badge pr-badge--${meta.tone}`}>
                              {skill.classificationLabel}
                            </span>
                          </div>
                          <div className="pr-skill-counts">
                            <span className="pr-meta pr-tabular">
                              {skill.totalQuestions > 0
                                ? `${skill.totalCorrect} of ${skill.totalQuestions} correct, ${skill.sessionsCount} ${skill.sessionsCount === 1 ? 'session' : 'sessions'}`
                                : `${skill.attemptsCount} incomplete`}
                            </span>
                            {skill.comparableDeltaPts !== null && (
                              <span className="pr-meta">
                                Same-task: {trendLabel(skill.comparableDeltaPts).text}
                              </span>
                            )}
                          </div>
                          <p className="pr-supporting">{skill.evidenceNote}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Independence and Assistance (Right Column) */}
            {independence && (
              <section className="pr-surface pr-section" aria-labelledby="sec-independence">
                <div className="pr-section-head">
                  <div>
                    <h2 id="sec-independence" className="pr-section-title">
                      Independence and assistance
                    </h2>
                    <p className="pr-meta">
                      Correctness and support tracked separately. Unrecorded metadata is never
                      counted as independent.
                    </p>
                  </div>
                </div>

                {/* Apple Health-style Summary Card + Proportion Bar */}
                {(() => {
                  const totalTracked = Math.max(
                    1,
                    independence.independentResponses +
                      independence.verbalPromptResponses +
                      independence.visualPromptResponses +
                      independence.gestureAssistanceResponses +
                      independence.physicalAssistanceResponses +
                      independence.guidedRetryResponses +
                      independence.missingAssistanceResponses,
                  );
                  const indepW = (independence.independentResponses / totalTracked) * 100;
                  const promptedW =
                    ((independence.verbalPromptResponses + independence.visualPromptResponses) /
                      totalTracked) *
                    100;
                  const guidedW =
                    ((independence.gestureAssistanceResponses +
                      independence.physicalAssistanceResponses +
                      independence.guidedRetryResponses) /
                      totalTracked) *
                    100;
                  const unrecW = (independence.missingAssistanceResponses / totalTracked) * 100;

                  return (
                    <div className="pr-indep-summary-box">
                      <div className="pr-indep-summary-top">
                        <div>
                          <span className="pr-kpi-label">Independent response rate</span>
                          <div className="pr-meta">
                            {independence.knownAssistanceResponses > 0
                              ? `${independence.independentResponses} of ${independence.knownAssistanceResponses} classified responses`
                              : 'No classified responses in period'}
                          </div>
                        </div>
                        <strong className="pr-independence-hero-value">
                          {formatPercentage(independence.independentRatePct, 'No Data')}
                        </strong>
                      </div>

                      <div
                        className="pr-segment-bar"
                        role="img"
                        aria-label={`Response distribution: ${independence.independentResponses} independent, ${independence.verbalPromptResponses + independence.visualPromptResponses} prompted, ${independence.gestureAssistanceResponses + independence.physicalAssistanceResponses + independence.guidedRetryResponses} guided, ${independence.missingAssistanceResponses} unrecorded`}
                      >
                        {indepW > 0 && (
                          <span
                            className="pr-segment-bar-slice pr-segment-bar-slice--indep"
                            style={{ width: `${indepW}%` }}
                          />
                        )}
                        {promptedW > 0 && (
                          <span
                            className="pr-segment-bar-slice pr-segment-bar-slice--prompted"
                            style={{ width: `${promptedW}%` }}
                          />
                        )}
                        {guidedW > 0 && (
                          <span
                            className="pr-segment-bar-slice pr-segment-bar-slice--guided"
                            style={{ width: `${guidedW}%` }}
                          />
                        )}
                        {unrecW > 0 && (
                          <span
                            className="pr-segment-bar-slice pr-segment-bar-slice--unrecorded"
                            style={{ width: `${unrecW}%` }}
                          />
                        )}
                      </div>

                      <div className="pr-segment-legend">
                        <span>
                          <i className="pr-legend-dot pr-legend-dot--indep" aria-hidden="true" />
                          Independent
                        </span>
                        <span>
                          <i className="pr-legend-dot pr-legend-dot--prompted" aria-hidden="true" />
                          Prompted
                        </span>
                        <span>
                          <i className="pr-legend-dot pr-legend-dot--guided" aria-hidden="true" />
                          Guided
                        </span>
                        <span>
                          <i
                            className="pr-legend-dot pr-legend-dot--unrecorded"
                            aria-hidden="true"
                          />
                          Unrecorded
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="pr-assist-breakdown">
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Independent responses</div>
                      <div className="pr-assist-meta">
                        {independence.knownAssistanceResponses > 0
                          ? `${formatPercentage(independence.independentRatePct, 'No Data')} of classified responses`
                          : 'No classified responses'}
                      </div>
                    </div>
                    <strong className="pr-assist-count">{independence.independentResponses}</strong>
                  </div>
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Verbal prompts</div>
                      <div className="pr-assist-meta">Spoken cues or reminders</div>
                    </div>
                    <strong className="pr-assist-count">
                      {independence.verbalPromptResponses}
                    </strong>
                  </div>
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Visual prompts</div>
                      <div className="pr-assist-meta">On-screen hints or visual cues</div>
                    </div>
                    <strong className="pr-assist-count">
                      {independence.visualPromptResponses}
                    </strong>
                  </div>
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Gesture or physical assistance</div>
                      <div className="pr-assist-meta">Pointing, modelling or hand guidance</div>
                    </div>
                    <strong className="pr-assist-count">
                      {independence.gestureAssistanceResponses +
                        independence.physicalAssistanceResponses}
                    </strong>
                  </div>
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Guided responses</div>
                      <div className="pr-assist-meta">Completed with educator guidance</div>
                    </div>
                    <strong className="pr-assist-count">{independence.guidedRetryResponses}</strong>
                  </div>
                  <div className="pr-assist-row">
                    <div>
                      <div className="pr-assist-name">Retries recorded</div>
                      <div className="pr-assist-meta">
                        {independence.retryResponses} responses with retry (
                        {formatPercentage(independence.retryRatePct, 'No Data')})
                      </div>
                    </div>
                    <strong className="pr-assist-count">{independence.totalRetries}</strong>
                  </div>
                  <div className="pr-assist-row pr-assist-row--muted">
                    <div>
                      <div className="pr-assist-name">Unrecorded assistance metadata</div>
                      <div className="pr-assist-meta">Excluded from independent response rate</div>
                    </div>
                    <strong className="pr-assist-count">
                      {independence.missingAssistanceResponses}
                    </strong>
                  </div>
                </div>

                {independence.missingAssistanceResponses > 0 && (
                  <div className="pr-info-panel" role="note">
                    {independence.missingAssistanceResponses} scored{' '}
                    {independence.missingAssistanceResponses === 1
                      ? 'response has'
                      : 'responses have'}{' '}
                    unrecorded assistance metadata and{' '}
                    {independence.missingAssistanceResponses === 1 ? 'is' : 'are'} excluded from the
                    independent response rate.
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Like-for-like Activity Comparison Table */}
          {historicalComparisons.length > 0 && (
            <section className="pr-surface pr-section" aria-labelledby="sec-comparison">
              <div className="pr-section-head">
                <div>
                  <h2 id="sec-comparison" className="pr-section-title">
                    Like-for-like activity comparison
                  </h2>
                  <p className="pr-meta">
                    Compares completed attempts only within the same activity and difficulty level.
                  </p>
                </div>
              </div>
              <div className="pr-table-wrap">
                <table className="pr-table">
                  <thead>
                    <tr>
                      <th scope="col">Activity</th>
                      <th scope="col">Difficulty</th>
                      <th scope="col">Completed</th>
                      <th scope="col">First to latest</th>
                      <th scope="col">Change</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historicalComparisons.map((group) => {
                      const canCompare = group.completedCount >= 2;
                      const trend = canCompare ? trendLabel(group.accuracyDeltaPts) : null;
                      return (
                        <tr key={`${group.activityId}-${group.difficulty}`}>
                          <td className="pr-activity-cell">
                            <span className="pr-strong">{group.activityTitle}</span>
                            <div className="pr-meta">
                              {group.activityCode} · {CATEGORY_LABELS[group.activityType]}
                            </div>
                          </td>
                          <td>{DIFFICULTY_LABELS[group.difficulty]}</td>
                          <td className="pr-tabular">{group.completedCount}</td>
                          <td className="pr-tabular">
                            {canCompare
                              ? `${Math.round(group.firstAccuracyPct)}% to ${Math.round(group.latestAccuracyPct)}%`
                              : `${Math.round(group.latestAccuracyPct)}%`}
                          </td>
                          <td>
                            {trend ? (
                              <span className={`pr-trend pr-trend--${trend.tone}`}>
                                {trend.symbol} {trend.text}
                              </span>
                            ) : (
                              <span className="pr-meta">Not enough attempts</span>
                            )}
                          </td>
                          <td>
                            {canCompare ? (
                              <button
                                type="button"
                                className="pr-btn pr-btn--subtle pr-btn--sm"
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
                            ) : (
                              <span className="pr-meta">Need 2 completed attempts to compare</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Learning History */}
          <section className="pr-surface pr-section" aria-labelledby="sec-history">
            <div className="pr-section-head">
              <h2 id="sec-history" className="pr-section-title">
                Learning history
              </h2>
            </div>

            <div className="pr-history-filters">
              <label className="pr-filter-field">
                <span className="pr-field-label">Skill category</span>
                <select
                  className="pr-select"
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
                <span className="pr-field-label">Activity</span>
                <select
                  className="pr-select"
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
                <span className="pr-field-label">From date</span>
                <input
                  type="date"
                  className="pr-input"
                  aria-label="History from date"
                  value={historyFrom}
                  onChange={(e) => setHistoryFrom(e.target.value)}
                />
              </label>

              <label className="pr-filter-field">
                <span className="pr-field-label">To date</span>
                <input
                  type="date"
                  className="pr-input"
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
                        <span className="pr-session-date">
                          {isOpen ? (
                            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                          )}
                          <span className="pr-strong">{formatDate(session.startedAt)}</span>
                          <span className="pr-meta pr-tabular">
                            {formatTime(session.startedAt)}
                          </span>
                        </span>
                        <span className="pr-meta pr-tabular">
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
                            const canCompareAttempt =
                              (comparableCountByKey.get(
                                `${attempt.activityId}:${attempt.difficulty}`,
                              ) ?? 0) >= 2;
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
                                    <span
                                      className={`pr-badge ${
                                        attempt.status === 'COMPLETED'
                                          ? 'pr-badge--green'
                                          : 'pr-badge--muted'
                                      }`}
                                    >
                                      {STATUS_LABELS[attempt.status]}
                                    </span>
                                  </div>
                                  <p className="pr-meta pr-tabular">
                                    {attempt.totalQuestions > 0
                                      ? `${scoreLabel(attempt.correctCount, attempt.totalQuestions)} (${Math.round(attempt.accuracy)}%)`
                                      : 'No scored questions'}{' '}
                                    · {attempt.retries}{' '}
                                    {attempt.retries === 1 ? 'retry' : 'retries'} ·{' '}
                                    {attempt.educatorNotes.length}{' '}
                                    {attempt.educatorNotes.length === 1
                                      ? 'observation'
                                      : 'observations'}{' '}
                                    · {formatTime(attempt.startedAt)}
                                  </p>
                                </div>

                                <div className="pr-attempt-actions">
                                  {canCompareAttempt && (
                                    <button
                                      type="button"
                                      className="pr-btn pr-btn--subtle pr-btn--sm"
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
                                  )}
                                  <button
                                    type="button"
                                    className="pr-btn pr-btn--subtle pr-btn--sm"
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

          {/* Teacher Observations and Comments */}
          <section className="pr-surface pr-section" aria-labelledby="sec-observations">
            <div className="pr-section-head">
              <h2 id="sec-observations" className="pr-section-title">
                Teacher observations and comments
              </h2>
            </div>

            {allNotes.length === 0 ? (
              <p className="pr-meta">
                No observations recorded yet. Expand a session above to add an observation.
              </p>
            ) : (
              <ul className="pr-note-list">
                {allNotes.map(({ note, attempt }) => {
                  const canManage = user.role === 'ADMIN' || note.educatorId === user.id;
                  const confirming = confirmDeleteNoteId === note.id;
                  return (
                    <li key={note.id} className="pr-note-row">
                      <div className="pr-note-head">
                        <div className="pr-note-tags">
                          <span className="pr-badge pr-badge--muted">
                            {ASSISTANCE_INFO[note.assistanceLevel]?.label ?? note.assistanceLevel}
                          </span>
                          {note.category && (
                            <span className="pr-badge pr-badge--blue">{note.category}</span>
                          )}
                          <span className="pr-meta">
                            {attempt.activityTitle} · {formatDate(note.createdAt)} ·{' '}
                            {note.educatorName ?? 'Educator'}
                          </span>
                        </div>

                        {canManage && (
                          <div className="pr-note-actions">
                            {confirming ? (
                              <>
                                <button
                                  type="button"
                                  className="pr-btn pr-btn--danger pr-btn--sm"
                                  disabled={deletingNoteId === note.id}
                                  onClick={() => void handleDeleteNote(note.id)}
                                >
                                  {deletingNoteId === note.id ? 'Removing...' : 'Confirm delete'}
                                </button>
                                <button
                                  type="button"
                                  className="pr-btn pr-btn--subtle pr-btn--sm"
                                  onClick={() => setConfirmDeleteNoteId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="pr-btn pr-btn--subtle pr-btn--sm"
                                  aria-label={`Edit observation for ${attempt.activityTitle}`}
                                  onClick={() => setNoting({ attempt, editingNote: note })}
                                >
                                  <Pencil size={13} strokeWidth={2} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="pr-btn pr-btn--subtle pr-btn--sm"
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
                    </li>
                  );
                })}
              </ul>
            )}

            <form className="pr-comments-form" onSubmit={handleSaveComments}>
              <div className="pr-comments-grid">
                <label className="pr-field">
                  <span className="pr-legend">Teacher comments</span>
                  <textarea
                    className="pr-input pr-textarea"
                    rows={4}
                    value={commentsDraft}
                    onChange={(e) => {
                      setCommentsDraft(e.target.value);
                      setCommentsSavedNotice(null);
                    }}
                    placeholder="Write classroom observations, support notes, and learning context."
                  />
                </label>

                <label className="pr-field">
                  <span className="pr-legend">Next teaching steps</span>
                  <textarea
                    className="pr-input pr-textarea"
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
                <button type="submit" className="pr-btn pr-btn--primary" disabled={commentsSaving}>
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
