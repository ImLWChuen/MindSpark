import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { DifficultyLevel, SessionComparisonEntry } from '@shared/models/index.js';
import type { SessionComparisonReport } from '@shared/types/index.js';
import { progressService } from '@service/progress_service/index.js';
import { AccuracyChart } from './AccuracyChart.js';
import {
  ASSISTANCE_INFO,
  DIFFICULTY_LABELS,
  STATUS_LABELS,
  axisLabels,
  formatShortDate,
  formatTime,
  scoreLabel,
} from './labels.js';

interface ComparisonDialogProps {
  studentId: string;
  studentName: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  onClose: () => void;
}

/**
 * Sorts attempts chronologically in ascending order by completion timestamp,
 * using startedAt and attemptId as deterministic secondary keys when timestamps match.
 */
export function sortAttemptsChronologically(
  entries: readonly SessionComparisonEntry[],
): SessionComparisonEntry[] {
  return [...entries].sort((a, b) => {
    const tA = new Date(a.completedAt || a.startedAt).getTime();
    const tB = new Date(b.completedAt || b.startedAt).getTime();
    if (tA !== tB) return tA - tB;
    const sA = new Date(a.startedAt).getTime();
    const sB = new Date(b.startedAt).getTime();
    if (sA !== sB) return sA - sB;
    return a.attemptId.localeCompare(b.attemptId);
  });
}

function formatDeltaSummary(deltaPts: number): {
  label: string;
  tone: 'up' | 'down' | 'flat';
} {
  const rounded = Math.round(deltaPts);
  if (rounded > 0) {
    return {
      label: `Improvement: +${rounded} percentage ${rounded === 1 ? 'point' : 'points'}`,
      tone: 'up',
    };
  }
  if (rounded < 0) {
    return {
      label: `Change: ${rounded} percentage ${Math.abs(rounded) === 1 ? 'point' : 'points'}`,
      tone: 'down',
    };
  }
  return {
    label: 'No change: 0 percentage points',
    tone: 'flat',
  };
}

export function ComparisonDialog({
  studentId,
  studentName,
  activityId,
  activityTitle,
  difficulty,
  onClose,
}: ComparisonDialogProps) {
  const [report, setReport] = useState<SessionComparisonReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    progressService
      .compareSessions(studentId, activityId, difficulty)
      .then((r) => {
        if (!cancelled) setReport(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load comparison.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, activityId, difficulty]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sortedAll = useMemo(
    () => (report ? sortAttemptsChronologically(report.sessions) : []),
    [report],
  );

  const completedAttempts = useMemo(
    () => sortedAll.filter((s) => s.status === 'COMPLETED' && s.totalQuestions > 0),
    [sortedAll],
  );

  const firstCompleted = completedAttempts[0] ?? null;
  const latestCompleted =
    completedAttempts.length > 0 ? completedAttempts[completedAttempts.length - 1] : null;
  const deltaPts =
    firstCompleted && latestCompleted
      ? Math.round(latestCompleted.accuracy) - Math.round(firstCompleted.accuracy)
      : (report?.accuracyTrendDelta ?? 0);
  const deltaSummary = formatDeltaSummary(deltaPts);

  const chartPoints = useMemo(() => {
    if (completedAttempts.length === 0) return [];
    const timestamps = completedAttempts.map((s) => s.completedAt || s.startedAt);
    const labels = axisLabels(timestamps);
    return completedAttempts.map((s, idx) => {
      const ts = s.completedAt || s.startedAt;
      const lastNote = s.educatorNotes[s.educatorNotes.length - 1];
      const assistLabel = lastNote
        ? (ASSISTANCE_INFO[lastNote.assistanceLevel]?.label ?? lastNote.assistanceLevel)
        : 'Assistance not recorded';
      return {
        id: s.attemptId,
        label: labels[idx],
        value: s.accuracy,
        title: `Attempt ${idx + 1} (${formatShortDate(ts)}, ${formatTime(ts)})`,
        details: [
          scoreLabel(s.correctCount, s.totalQuestions),
          `${s.retries} ${s.retries === 1 ? 'retry' : 'retries'}`,
          assistLabel,
        ],
      };
    });
  }, [completedAttempts]);

  return (
    <div
      className="ms-legal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pr-compare-title"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="ms-legal-modal pr-dialog pr-dialog--wide">
        <div className="pr-dialog-head">
          <div className="pr-dialog-head-copy">
            <h2 id="pr-compare-title" className="pr-dialog-title">
              {activityTitle}
            </h2>
            <p className="pr-meta">
              {studentName} · {DIFFICULTY_LABELS[difficulty]} difficulty
            </p>
          </div>
          <button
            type="button"
            className="pr-btn pr-btn--subtle pr-btn--icon"
            onClick={onClose}
            aria-label="Close comparison"
            autoFocus
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <p className="pr-meta">
          Like-for-like comparison includes only completed attempts for this exact activity and
          difficulty level, ordered chronologically from earliest to latest.
        </p>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}
        {!report && !error && <p className="pr-meta">Loading attempt history...</p>}

        {report && (
          <div className="pr-stack">
            {firstCompleted && latestCompleted && completedAttempts.length >= 2 ? (
              <div className="pr-compare-summary">
                <div className="pr-compare-stat">
                  <span className="pr-compare-stat-label">First attempt</span>
                  <strong className="pr-compare-stat-value">
                    {Math.round(firstCompleted.accuracy)}%
                  </strong>
                  <span className="pr-meta">
                    {formatShortDate(firstCompleted.completedAt || firstCompleted.startedAt)},{' '}
                    {formatTime(firstCompleted.completedAt || firstCompleted.startedAt)}
                  </span>
                </div>

                <div className="pr-compare-stat">
                  <span className="pr-compare-stat-label">Latest attempt</span>
                  <strong className="pr-compare-stat-value">
                    {Math.round(latestCompleted.accuracy)}%
                  </strong>
                  <span className="pr-meta">
                    {formatShortDate(latestCompleted.completedAt || latestCompleted.startedAt)},{' '}
                    {formatTime(latestCompleted.completedAt || latestCompleted.startedAt)}
                  </span>
                </div>

                <div className="pr-compare-stat">
                  <span className="pr-compare-stat-label">Change across completed attempts</span>
                  <strong className={`pr-compare-delta pr-trend--${deltaSummary.tone}`}>
                    {deltaSummary.label}
                  </strong>
                  <span className="pr-meta">{completedAttempts.length} completed attempts</span>
                </div>
              </div>
            ) : (
              <div className="pr-info-panel" role="status">
                Fewer than two completed attempts exist for {activityTitle} at{' '}
                {DIFFICULTY_LABELS[difficulty]} difficulty. Complete another attempt to view
                progress over time.
              </div>
            )}

            <div className="pr-chart-frame">
              <AccuracyChart
                ariaLabel={`Correctness percentage for ${activityTitle} at ${DIFFICULTY_LABELS[difficulty]} difficulty across ${chartPoints.length} completed attempts`}
                points={chartPoints}
              />
            </div>

            <div className="pr-table-wrap" role="region" aria-label="Attempt history" tabIndex={0}>
              <table className="pr-table">
                <caption className="pr-sr-only">Attempt history, earliest first</caption>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Date and time</th>
                    <th scope="col">Score</th>
                    <th scope="col">Retries</th>
                    <th scope="col">Assistance</th>
                    <th scope="col">Teacher observation</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAll.map((s, i) => {
                    const lastNote = s.educatorNotes[s.educatorNotes.length - 1];
                    const ts = s.completedAt || s.startedAt;
                    return (
                      <tr key={s.attemptId}>
                        <td className="pr-tabular">{i + 1}</td>
                        <td className="pr-nowrap pr-tabular">
                          {formatShortDate(ts)}, {formatTime(ts)}
                        </td>
                        <td>
                          <span className="pr-strong">
                            {s.totalQuestions > 0
                              ? `${Math.round(s.accuracy)}% (${scoreLabel(s.correctCount, s.totalQuestions)})`
                              : 'No score'}
                          </span>
                          {s.status !== 'COMPLETED' && (
                            <span
                              className="pr-badge pr-badge--muted"
                              style={{ marginLeft: '6px' }}
                            >
                              {STATUS_LABELS[s.status]}
                            </span>
                          )}
                        </td>
                        <td className="pr-tabular">{s.retries}</td>
                        <td>
                          {lastNote
                            ? (ASSISTANCE_INFO[lastNote.assistanceLevel]?.label ??
                              lastNote.assistanceLevel)
                            : 'Not recorded'}
                        </td>
                        <td className="pr-note-cell">{lastNote?.text || 'No observation'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
