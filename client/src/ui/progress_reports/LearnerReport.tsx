import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DifficultyLevel, SessionComparisonEntry, User } from '@shared/models/index.js';
import type { ReportRange, StudentProgressReport } from '@shared/types/index.js';
import { progressService, type DeviceSyncStatus } from '@service/progress_service/index.js';
import { AccuracyChart } from './AccuracyChart.js';
import { ComparisonDialog } from './ComparisonDialog.js';
import { DeviceSyncPanel } from './DeviceSyncPanel.js';
import { ObservationDialog } from './ObservationDialog.js';
import {
  ASSISTANCE_INFO,
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  RANGE_LABELS,
  STATUS_LABELS,
  formatDate,
  formatPercent,
  formatShortDate,
  formatTime,
  axisLabels,
  initials,
  scoreLabel,
  trendLabel,
} from './labels.js';

interface LearnerReportProps {
  user: User;
  studentId: string;
  range: ReportRange;
  onBack: () => void;
}

export function LearnerReport({ user, studentId, range, onBack }: LearnerReportProps) {
  const [report, setReport] = useState<StudentProgressReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deviceSync, setDeviceSync] = useState<DeviceSyncStatus>(() =>
    progressService.getDeviceSyncStatus(studentId),
  );
  const pending = deviceSync.notes;
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [noteTarget, setNoteTarget] = useState<SessionComparisonEntry | null>(null);
  const [compareTarget, setCompareTarget] = useState<{
    activityId: string;
    activityTitle: string;
    difficulty: DifficultyLevel;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const nextReport = await progressService.getStudentReport(studentId, range);
      if (requestId !== loadRequestIdRef.current) return;
      setReport(nextReport);
      setLoadedAt(new Date());
    } catch (err) {
      if (requestId !== loadRequestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load this progress report.');
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setIsLoading(false);
        setDeviceSync(progressService.getDeviceSyncStatus(studentId));
      }
    }
  }, [studentId, range]);

  /** Sends anything queued on this device, then refreshes the report if something synced. */
  const syncNow = useCallback(async () => {
    const result = await progressService.syncNow();
    setDeviceSync(progressService.getDeviceSyncStatus(studentId));
    const synced = result.syncedAttempts + result.syncedNotes;
    if (synced > 0) {
      // Shown by the report itself: the sync panel unmounts once nothing is waiting.
      setSyncMessage(
        result.remaining === 0
          ? `Synced ${synced} ${synced === 1 ? 'result' : 'results'} from this device.`
          : `Synced ${synced}; ${result.remaining} still waiting on this device.`,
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

  async function handleDeleteNote(noteId: string) {
    if (!window.confirm('Remove this observation? This cannot be undone.')) return;
    setDeletingId(noteId);
    try {
      await progressService.deleteNote(noteId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove the observation.');
    } finally {
      setDeletingId(null);
    }
  }

  if (isLoading && !report) {
    return (
      <section className="ms-card" aria-busy="true">
        <p className="pr-meta">Loading progress report…</p>
      </section>
    );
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
  const accuracyCounts =
    summary.totalQuestions > 0
      ? scoreLabel(summary.totalCorrect, summary.totalQuestions)
      : 'No completed activities';

  return (
    <div className="pr-stack pr-report">
      <div className="pr-learner-head">
        <button type="button" className="ms-link-btn pr-back" onClick={onBack}>
          <span aria-hidden="true">←</span> All learners
        </button>
        <div className="pr-learner-id">
          <span
            className="ms-avatar-card"
            style={{ background: student.avatarColor }}
            aria-hidden="true"
          >
            {initials(student.displayName)}
          </span>
          <div>
            <h2 className="pr-learner-name">{student.displayName}</h2>
            <p className="pr-meta">
              {student.ageGroup ? `Age ${student.ageGroup} · ` : ''}
              {RANGE_LABELS[range]}
              {summary.lastSessionAt ? ` · Last activity ${formatDate(summary.lastSessionAt)}` : ''}
            </p>
          </div>
          <div className="pr-refresh">
            <button
              type="button"
              className="btn pr-small-btn"
              onClick={() => void load()}
              disabled={isLoading}
              aria-busy={isLoading}
            >
              {isLoading ? 'Refreshing…' : 'Refresh'}
            </button>
            {loadedAt && (
              <span className="pr-meta" aria-live="polite">
                Updated {formatTime(loadedAt.toISOString())}
              </span>
            )}
          </div>
        </div>
      </div>

      <DeviceSyncPanel
        status={deviceSync}
        activityTitle={(id) => report.activities.find((a) => a.activityId === id)?.activityTitle}
        onSyncNow={syncNow}
      />

      {error && (
        <div role="alert" className="ms-alert-error">
          {error}
        </div>
      )}
      <p className="pr-sr-only" aria-live="polite">
        {syncMessage ?? ''}
      </p>
      {syncMessage && (
        <p className="pr-sync pr-sync--done">
          <span aria-hidden="true">✓</span> {syncMessage}
        </p>
      )}

      <section aria-label="Summary" className="pr-tiles">
        <div className="pr-tile">
          <span className="pr-tile-label">Activities completed</span>
          <span className="pr-tile-value">{summary.completedAttempts}</span>
          <span className="pr-meta">
            of {summary.totalAttempts} {summary.totalAttempts === 1 ? 'attempt' : 'attempts'}
            {summary.incompleteAttempts > 0 ? ` · ${summary.incompleteAttempts} stopped early` : ''}
          </span>
        </div>
        <div className="pr-tile">
          <span className="pr-tile-label">Average accuracy</span>
          <span className="pr-tile-value">
            {summary.completedAttempts > 0 ? formatPercent(summary.averageAccuracy) : '—'}
          </span>
          <span className="pr-meta">{accuracyCounts}</span>
        </div>
        <div className="pr-tile">
          <span className="pr-tile-label">Sessions</span>
          <span className="pr-tile-value">{summary.sessionsCount}</span>
          <span className="pr-meta">
            {summary.totalRetries} {summary.totalRetries === 1 ? 'retry' : 'retries'} in total
          </span>
        </div>
        <div className="pr-tile">
          <span className="pr-tile-label">Observations</span>
          <span className="pr-tile-value">{summary.notesCount}</span>
          <span className="pr-meta">
            {pending.length > 0 ? `${pending.length} waiting to sync` : 'Educator notes'}
          </span>
        </div>
        <div className="pr-tile pr-tile--reward">
          <span className="pr-tile-label">Rewards earned</span>
          <span className="pr-tile-value">
            <span aria-hidden="true">★ </span>
            {rewards.totalStars}
            <span className="pr-sr-only"> stars</span>
          </span>
          <span className="pr-meta">
            {rewards.totalPoints} {rewards.totalPoints === 1 ? 'point' : 'points'} ·{' '}
            {rewards.badges.length} {rewards.badges.length === 1 ? 'badge' : 'badges'}
          </span>
          <span className="pr-meta">
            {rewards.hasProvisionalRewards
              ? 'Some rewards are provisional until the device syncs'
              : 'Private to this learner'}
          </span>
        </div>
      </section>

      {summary.totalAttempts === 0 ? (
        <section className="ms-card">
          <p className="pr-meta">
            No activities recorded in the last {RANGE_LABELS[range].toLowerCase()}. Results appear
            here automatically after the learner finishes an activity.
          </p>
        </section>
      ) : (
        <>
          <section className="ms-card" aria-labelledby="pr-trend-title">
            <div className="ms-card-header">
              <h3 id="pr-trend-title" className="ms-card-title">
                Accuracy across sessions
              </h3>
              <span className="ms-card-meta">Average of completed activities in each session</span>
            </div>
            {sessionsChronological.length === 0 ? (
              <p className="pr-meta">No completed activities to chart yet.</p>
            ) : (
              <AccuracyChart
                ariaLabel={`Average accuracy for ${student.displayName} across ${sessionsChronological.length} sessions. Session details are listed under Session history.`}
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
            )}
            <p className="pr-meta pr-chart-note">
              Different activities and difficulties are mixed here. Use <strong>Compare</strong>{' '}
              below for a like-for-like view.
            </p>
          </section>

          <section className="ms-card" aria-labelledby="pr-activity-title">
            <div className="ms-card-header">
              <h3 id="pr-activity-title" className="ms-card-title">
                Performance by activity
              </h3>
              <span className="ms-card-meta">Grouped by activity and difficulty</span>
            </div>
            <div className="pr-table-wrap" role="region" aria-label="Scrollable table" tabIndex={0}>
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
                    <th scope="col">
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
                        <td>{a.completedCount > 0 ? formatPercent(a.bestAccuracy) : '—'}</td>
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
                            : '—'}
                        </td>
                        <td>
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
          </section>

          <section className="ms-card" aria-labelledby="pr-history-title">
            <div className="ms-card-header">
              <h3 id="pr-history-title" className="ms-card-title">
                Session history
              </h3>
              <span className="ms-card-meta">
                Newest first · add notes about assistance or circumstances
              </span>
            </div>
            <ol className="pr-session-list">
              {report.sessions.map((session) => (
                <li key={session.key} className="pr-session">
                  <div className="pr-session-head">
                    <h4 className="pr-session-title">{formatDate(session.startedAt)}</h4>
                    <span className="pr-meta">
                      {session.sessionId
                        ? `Session started ${formatTime(session.startedAt)}`
                        : 'Recorded without a session'}{' '}
                      · {session.completedCount} of {session.attemptsCount} completed
                      {session.totalQuestions > 0
                        ? ` · ${scoreLabel(session.correctCount, session.totalQuestions)}`
                        : ''}
                    </span>
                  </div>
                  <ul className="pr-attempt-list">
                    {session.attemptIds.map((id) => {
                      const attempt = attemptsById.get(id);
                      if (!attempt) return null;
                      const pendingForAttempt = pending.filter((p) => p.attemptId === id);
                      return (
                        <li key={id} className="pr-attempt">
                          <div className="pr-attempt-main">
                            <div>
                              <div className="pr-strong">{attempt.activityTitle}</div>
                              <div className="pr-meta">
                                {DIFFICULTY_LABELS[attempt.difficulty]} ·{' '}
                                {formatTime(attempt.completedAt)} · {attempt.retries}{' '}
                                {attempt.retries === 1 ? 'retry' : 'retries'}
                              </div>
                            </div>
                            <div className="pr-attempt-score">
                              <span className="pr-strong">
                                {scoreLabel(attempt.correctCount, attempt.totalQuestions)}
                              </span>
                              <span
                                className={`ms-status-badge ${
                                  attempt.status === 'COMPLETED'
                                    ? 'ms-status-badge--completed'
                                    : 'ms-status-badge--incomplete'
                                }`}
                              >
                                <span aria-hidden="true">
                                  {attempt.status === 'COMPLETED' ? '✓' : '◐'}
                                </span>
                                {STATUS_LABELS[attempt.status]}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn pr-small-btn"
                              onClick={() => setNoteTarget(attempt)}
                              aria-label={`Add observation for ${attempt.activityTitle} at ${formatTime(attempt.completedAt)}`}
                            >
                              Add observation
                            </button>
                          </div>

                          {(attempt.educatorNotes.length > 0 || pendingForAttempt.length > 0) && (
                            <ul className="pr-note-list">
                              {attempt.educatorNotes.map((n) => (
                                <li key={n.id} className="pr-note">
                                  <div className="pr-note-head">
                                    <span className="pr-assist-label">
                                      {ASSISTANCE_INFO[n.assistanceLevel].label}
                                    </span>
                                    <span className="pr-meta">
                                      {n.educatorName ?? 'Educator'} ·{' '}
                                      {formatShortDate(n.createdAt)} ·{' '}
                                      <span aria-hidden="true">✓</span> Synced
                                    </span>
                                    {(user.role === 'ADMIN' || n.educatorId === user.id) && (
                                      <button
                                        type="button"
                                        className="ms-link-btn pr-note-remove"
                                        onClick={() => void handleDeleteNote(n.id)}
                                        disabled={deletingId === n.id}
                                      >
                                        {deletingId === n.id ? 'Removing…' : 'Remove'}
                                      </button>
                                    )}
                                  </div>
                                  {n.text && <p className="pr-note-text">{n.text}</p>}
                                </li>
                              ))}
                              {pendingForAttempt.map((p) => (
                                <li key={p.localId} className="pr-note pr-note--pending">
                                  <div className="pr-note-head">
                                    <span className="pr-assist-label">
                                      {ASSISTANCE_INFO[p.assistanceLevel].label}
                                    </span>
                                    <span className="pr-sync">
                                      <span aria-hidden="true">⟳</span> Saved on this device ·
                                      Waiting to sync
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
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      {noteTarget && (
        <ObservationDialog
          studentId={student.id}
          studentName={student.displayName}
          attempt={noteTarget}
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
    </div>
  );
}
