import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { MASTERY_STATUS_META, type MasteryStatus } from '@shared/models/index.js';
import type { CurriculumAnalyticsResponse, ReportRange } from '@shared/types/index.js';
import { analyticsService } from '@service/analytics_service/index.js';
import './AppleWorkspace.css';

const CELL_COLORS: Record<MasteryStatus, { bg: string; color: string; border: string }> = {
  NOT_STARTED: { bg: '#f8fafc', color: '#64748b', border: '#e8eef6' },
  EMERGING: { bg: '#fffbeb', color: '#92400e', border: '#fde68a' },
  DEVELOPING: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  MASTERED: { bg: '#ecfdf5', color: '#065f46', border: '#bbf7d0' },
};

const TIER_DISPLAY: Record<string, string> = {
  KINDERGARTEN: 'Early Years',
  EARLY_YEARS: 'Early Years',
  PRIMARY: 'Primary',
  SECONDARY: 'Secondary',
};

export function CurriculumAnalyticsView() {
  const [range, setRange] = useState<ReportRange>('30d');
  const [data, setData] = useState<CurriculumAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    setData(null);
    analyticsService
      .getCurriculumAnalytics(range)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load curriculum analytics.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range]);

  return (
    <section aria-label="Curriculum and Progress Analytics" className="ap-stack">
      <div className="ap-surface">
        <div className="ap-header">
          <div className="ap-header-copy">
            <h2 className="ap-title">Curriculum Analytics</h2>
          </div>

          <div className="ap-segmented" role="group" aria-label="Curriculum analytics period">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`ap-segmented-btn ${range === r ? 'ap-segmented-btn--active' : ''}`}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <div className="ap-empty">Calculating curriculum mastery analytics…</div>
        ) : !data ? null : (
          <>
            {/* Pacing KPI Row */}
            <div className="ap-kpi-grid ap-kpi-grid--3">
              <div className="ap-kpi-tile">
                <span className="ap-kpi-label">Term Pacing</span>
                <strong className="ap-kpi-value">
                  {data.pacing.completedModules} / {data.pacing.plannedModules}
                </strong>
                <span className="ap-kpi-sub">
                  {data.pacing.completionRatePct}% completed ·{' '}
                  {data.pacing.onTrack ? 'On track' : 'Review pacing'}
                </span>
              </div>

              <div className="ap-kpi-tile">
                <span className="ap-kpi-label">Tracked Standards</span>
                <strong className="ap-kpi-value">{data.columns.length}</strong>
                <span className="ap-kpi-sub">Active curriculum domains</span>
              </div>

              <div className="ap-kpi-tile">
                <span className="ap-kpi-label">Flagged Bottlenecks</span>
                <strong className="ap-kpi-value">{data.topBottlenecks.length}</strong>
                <span className="ap-kpi-sub">
                  Above {data.thresholds?.bottleneckThresholdPct ?? 40}% hint or retry rate
                </span>
              </div>
            </div>

            {/* Skill Mastery Heatmap */}
            <div className="ap-group">
              <div className="ap-header">
                <h3 className="ap-section-title">Skill Mastery Heatmap</h3>
                <div className="ap-actions">
                  {(['NOT_STARTED', 'EMERGING', 'DEVELOPING', 'MASTERED'] as const).map((st) => {
                    const meta = MASTERY_STATUS_META[st];
                    const palette = CELL_COLORS[st];
                    return (
                      <span
                        key={st}
                        className="ap-pill"
                        style={{
                          background: palette.bg,
                          color: palette.color,
                          border: `1px solid ${palette.border}`,
                        }}
                      >
                        {meta.symbol} {meta.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="ap-table-card">
                <table className="ap-table">
                  <thead>
                    <tr>
                      <th className="ap-sticky-col">Learner</th>
                      {data.columns.map((col) => (
                        <th key={col.standardId}>
                          <div style={{ color: '#0f172a', fontWeight: 600 }}>{col.domain}</div>
                          <div
                            style={{
                              fontWeight: 400,
                              color: '#64748b',
                              fontSize: '0.74rem',
                              marginTop: '2px',
                            }}
                          >
                            {col.skill}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.heatmap.map((row) => (
                      <tr key={row.studentId}>
                        <td className="ap-sticky-col">
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{row.displayName}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                            {TIER_DISPLAY[row.developmentalTier] ?? row.developmentalTier}
                          </div>
                        </td>
                        {row.cells.map((cell) => {
                          const meta = MASTERY_STATUS_META[cell.status];
                          const palette = CELL_COLORS[cell.status];
                          return (
                            <td key={cell.standardId} style={{ padding: '7px' }}>
                              <div
                                className="ap-heat-cell"
                                style={{
                                  background: palette.bg,
                                  color: palette.color,
                                  border: `1px solid ${palette.border}`,
                                }}
                                aria-label={`${row.displayName} ${cell.skill}: ${meta.ariaLabel}`}
                              >
                                <span>
                                  {meta.symbol} {meta.label}
                                </span>
                                <div className="ap-heat-sub">
                                  {cell.independentRatePct === null
                                    ? 'No attempts'
                                    : `${cell.independentRatePct}% indep. · ${cell.sessionsAttempted} sess.`}
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top Bottlenecks */}
            <div className="ap-group">
              <div className="ap-group-divider">
                <span className="ap-group-label" style={{ display: 'inline-flex', gap: '6px' }}>
                  <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>Top Learning Bottlenecks</span>
                </span>
                <span className="ap-group-line" aria-hidden="true" />
                <span className="ap-group-count">{data.topBottlenecks.length} flagged</span>
              </div>

              {data.topBottlenecks.length === 0 ? (
                <div className="ap-empty">
                  No lesson cards exceeded the {data.thresholds?.bottleneckThresholdPct ?? 40}% hint
                  or retry threshold in this period.
                </div>
              ) : (
                <ul className="ap-inset-list">
                  {data.topBottlenecks.map((b) => (
                    <li key={`${b.activityId}-${b.cardId}`} className="ap-inset-row">
                      <div className="ap-row-body">
                        <span className="ap-row-title">
                          #{b.rank} {b.activityTitle}
                        </span>
                        <span className="ap-row-meta">
                          Card {b.cardId} · {b.domain} · {b.affectedLearnersCount}/
                          {b.totalLearnersAttempted} learners · avg {b.avgRetries} retries
                        </span>
                      </div>
                      <span className="ap-pill ap-pill--amber">
                        {b.affectedClassPct}% needed support
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
