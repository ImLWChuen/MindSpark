import { useEffect, useState } from 'react';
import type { DifficultyLevel } from '@shared/models/index.js';
import type { SessionComparisonReport } from '@shared/types/index.js';
import { progressService } from '@service/progress_service/index.js';
import { AccuracyChart } from './AccuracyChart.js';
import {
  ASSISTANCE_INFO,
  DIFFICULTY_LABELS,
  STATUS_LABELS,
  formatShortDate,
  formatTime,
  axisLabels,
  scoreLabel,
  trendLabel,
} from './labels.js';

interface ComparisonDialogProps {
  studentId: string;
  studentName: string;
  activityId: string;
  activityTitle: string;
  difficulty: DifficultyLevel;
  onClose: () => void;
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
      .then((r) => !cancelled && setReport(r))
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load comparison.');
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

  const trend = report ? trendLabel(report.accuracyTrendDelta) : null;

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
          <div>
            <h2 id="pr-compare-title" className="pr-dialog-title">
              Compare attempts
            </h2>
            <p className="pr-meta">
              {studentName} · {activityTitle} · {DIFFICULTY_LABELS[difficulty]}
            </p>
          </div>
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Close
          </button>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}
        {!report && !error && <p className="pr-meta">Loading attempts…</p>}

        {report && trend && (
          <div className="pr-stack">
            <p className="pr-info-panel">
              Only attempts at the same activity and difficulty are compared, so the change shown is
              like for like.{' '}
              <strong className={`pr-trend pr-trend--${trend.tone}`}>
                <span aria-hidden="true">{trend.symbol}</span> {trend.text}
              </strong>{' '}
              from the first to the latest completed attempt.
            </p>

            <AccuracyChart
              ariaLabel={`Accuracy for ${activityTitle} at ${DIFFICULTY_LABELS[difficulty]} difficulty across ${report.sessions.length} attempts`}
              points={report.sessions.map((s, i, all) => ({
                id: s.attemptId,
                label: axisLabels(all.map((x) => x.completedAt))[i],
                value: s.accuracy,
                hollow: s.status !== 'COMPLETED',
                title: `Attempt ${i + 1} · ${formatShortDate(s.completedAt)}`,
                details: [
                  scoreLabel(s.correctCount, s.totalQuestions),
                  STATUS_LABELS[s.status],
                  s.educatorNotes.length > 0
                    ? ASSISTANCE_INFO[s.educatorNotes[s.educatorNotes.length - 1].assistanceLevel]
                        .label
                    : 'No observation',
                ],
              }))}
            />

            <div className="pr-table-wrap" role="region" aria-label="Scrollable table" tabIndex={0}>
              <table className="pr-table">
                <caption className="pr-sr-only">Attempts, oldest first</caption>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Date</th>
                    <th scope="col">Score</th>
                    <th scope="col">Retries</th>
                    <th scope="col">Assistance</th>
                    <th scope="col">Observation</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sessions.map((s, i) => {
                    const lastNote = s.educatorNotes[s.educatorNotes.length - 1];
                    return (
                      <tr key={s.attemptId}>
                        <td>{i + 1}</td>
                        <td className="pr-nowrap">
                          {formatShortDate(s.completedAt)}, {formatTime(s.completedAt)}
                        </td>
                        <td>
                          <strong>{scoreLabel(s.correctCount, s.totalQuestions)}</strong>
                          {s.status !== 'COMPLETED' && (
                            <span className="ms-status-badge ms-status-badge--incomplete pr-inline-badge">
                              {STATUS_LABELS[s.status]}
                            </span>
                          )}
                        </td>
                        <td>{s.retries}</td>
                        <td>{lastNote ? ASSISTANCE_INFO[lastNote.assistanceLevel].label : '—'}</td>
                        <td className="pr-note-cell">{lastNote?.text || '—'}</td>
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
