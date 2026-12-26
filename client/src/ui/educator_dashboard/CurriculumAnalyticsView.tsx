import { useEffect, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { MASTERY_STATUS_META, type MasteryStatus } from '@shared/models/index.js';
import type { CurriculumAnalyticsResponse, ReportRange } from '@shared/types/index.js';
import { analyticsService } from '@service/analytics_service/index.js';

const CELL_COLORS: Record<MasteryStatus, { bg: string; color: string }> = {
  NOT_STARTED: { bg: '#F1F5F9', color: '#475569' },
  EMERGING: { bg: '#FEF3C7', color: '#92400E' },
  DEVELOPING: { bg: '#E8F9FF', color: '#075985' },
  MASTERED: { bg: '#ECFDF5', color: '#065F46' },
};

export function CurriculumAnalyticsView() {
  const [range, setRange] = useState<ReportRange>('30d');
  const [data, setData] = useState<CurriculumAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);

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

  async function handleDownloadCohortPdf() {
    setDownloading(true);
    try {
      await analyticsService.downloadCohortTeachingPdf({ range });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download cohort PDF.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section aria-label="Curriculum and Progress Analytics" className="ms-mgmt-stack">
      <div className="ms-card" style={{ display: 'grid', gap: '16px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div>
            <h2 className="ms-card-title" style={{ margin: 0 }}>
              View B — Curriculum &amp; Progress Analytics
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
              Mastered requires ≥{data?.thresholds?.masteredMinPct ?? 80}% independent accuracy
              across ≥{data?.thresholds?.masteredMinSessions ?? 2} separate sessions. Bottlenecks
              flag cards where &gt;{data?.thresholds?.bottleneckThresholdPct ?? 40}% of attempted
              learners required hints or retries.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`btn ${range === r ? 'btn-primary' : ''}`}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {r.toUpperCase()}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-primary"
              disabled={downloading}
              onClick={() => void handleDownloadCohortPdf()}
            >
              <Download size={15} aria-hidden="true" />
              <span>{downloading ? 'Generating PDF…' : 'Cohort Teaching PDF'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <p style={{ color: 'var(--ink-muted)' }}>Calculating curriculum mastery analytics…</p>
        ) : !data ? null : (
          <>
            {/* Pacing KPI Row */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
              }}
            >
              <div className="ms-card" style={{ padding: '14px' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>Term Pacing</div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {data.pacing.completedModules} / {data.pacing.plannedModules}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  {data.pacing.completionRatePct}% completed (
                  {data.pacing.onTrack ? 'On track' : 'Needs pacing review'})
                </div>
              </div>
              <div className="ms-card" style={{ padding: '14px' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Tracked Standards
                </div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {data.columns.length}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Database-backed curriculum mapping
                </div>
              </div>
              <div className="ms-card" style={{ padding: '14px' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Flagged Bottlenecks
                </div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {data.topBottlenecks.length}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  &gt;{data.thresholds?.bottleneckThresholdPct ?? 40}% class hints/retries threshold
                </div>
              </div>
            </div>

            {/* Skill Mastery Heatmap (Non-color-only: Symbol + Label + Color) */}
            <div style={{ overflowX: 'auto' }}>
              <h3 style={{ margin: '4px 0 8px', fontSize: '1rem' }}>Skill Mastery Heatmap</h3>
              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginBottom: '10px',
                  fontSize: '0.8rem',
                }}
              >
                {(['NOT_STARTED', 'EMERGING', 'DEVELOPING', 'MASTERED'] as const).map((st) => {
                  const meta = MASTERY_STATUS_META[st];
                  const palette = CELL_COLORS[st];
                  return (
                    <span
                      key={st}
                      style={{
                        background: palette.bg,
                        color: palette.color,
                        padding: '3px 8px',
                        borderRadius: '8px',
                        fontWeight: 600,
                      }}
                    >
                      {meta.symbol} {meta.label}
                    </span>
                  );
                })}
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr>
                    <th
                      style={{
                        textAlign: 'left',
                        padding: '8px',
                        borderBottom: '2px solid #cbd5e1',
                      }}
                    >
                      Learner
                    </th>
                    {data.columns.map((col) => (
                      <th
                        key={col.standardId}
                        style={{
                          textAlign: 'left',
                          padding: '8px',
                          borderBottom: '2px solid #cbd5e1',
                        }}
                      >
                        <div>{col.domain}</div>
                        <div
                          style={{
                            fontWeight: 400,
                            color: 'var(--ink-muted)',
                            fontSize: '0.76rem',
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
                      <td
                        style={{
                          padding: '8px',
                          borderBottom: '1px solid #e2e8f0',
                          fontWeight: 600,
                        }}
                      >
                        {row.displayName}{' '}
                        <span
                          style={{
                            fontWeight: 400,
                            color: 'var(--ink-muted)',
                            fontSize: '0.76rem',
                          }}
                        >
                          ({row.developmentalTier})
                        </span>
                      </td>
                      {row.cells.map((cell) => {
                        const meta = MASTERY_STATUS_META[cell.status];
                        const palette = CELL_COLORS[cell.status];
                        return (
                          <td
                            key={cell.standardId}
                            style={{ padding: '6px', borderBottom: '1px solid #e2e8f0' }}
                          >
                            <div
                              style={{
                                background: palette.bg,
                                color: palette.color,
                                borderRadius: '8px',
                                padding: '6px 8px',
                                fontWeight: 600,
                              }}
                              aria-label={`${row.displayName} ${cell.skill}: ${meta.ariaLabel}`}
                            >
                              <span>
                                {meta.symbol} {meta.label}
                              </span>
                              <div style={{ fontSize: '0.74rem', fontWeight: 500 }}>
                                {cell.independentRatePct === null
                                  ? 'No attempts'
                                  : `${cell.independentRatePct}% indep. (${cell.sessionsAttempted} sess.)`}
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

            {/* Top 3 Bottlenecks */}
            <div>
              <h3 style={{ margin: '4px 0 8px', fontSize: '1rem' }}>
                <AlertTriangle size={15} aria-hidden="true" /> Top 3 Learning Bottlenecks
              </h3>
              {data.topBottlenecks.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
                  No lesson cards exceeded the {data.thresholds?.bottleneckThresholdPct ?? 40}%
                  class hint/retry bottleneck threshold in this period.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: '8px' }}>
                  {data.topBottlenecks.map((b) => (
                    <div
                      key={`${b.activityId}-${b.cardId}`}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: '#FEF3C7',
                        color: '#78350F',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        <strong>
                          #{b.rank} {b.activityTitle}
                        </strong>{' '}
                        (Card {b.cardId} · {b.domain})
                      </span>
                      <span>
                        <strong>{b.affectedClassPct}%</strong> needed hints/retries (
                        {b.affectedLearnersCount}/{b.totalLearnersAttempted} learners, avg{' '}
                        {b.avgRetries} retries)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
