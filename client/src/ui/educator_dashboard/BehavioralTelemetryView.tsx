import { useEffect, useState } from 'react';
import type { BehavioralTelemetryResponse, ReportRange } from '@shared/types/index.js';
import { analyticsService } from '@service/analytics_service/index.js';

export function BehavioralTelemetryView() {
  const [range, setRange] = useState<ReportRange>('30d');
  const [data, setData] = useState<BehavioralTelemetryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    setData(null);
    analyticsService
      .getBehavioralTelemetry(range)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load behavioral telemetry.');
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
    <section aria-label="Behavioral and Sensory Telemetry" className="ms-mgmt-stack">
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
              View C — Behavioral &amp; Sensory Telemetry
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
              {data?.observationNotice ??
                'System interaction observations only — never a clinical diagnosis.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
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
          </div>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <p style={{ color: 'var(--ink-muted)' }}>Loading telemetry summary…</p>
        ) : !data ? null : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
                gap: '12px',
              }}
            >
              {[
                { label: 'Independent Correct', value: data.totals.independentCorrect },
                { label: 'Hint-Assisted Correct', value: data.totals.hintAssistedCorrect },
                { label: 'Guided Retries', value: data.totals.guidedRetries },
                { label: 'Prompt Dependency', value: `${data.totals.promptDependencyRatioPct}%` },
                { label: 'Rapid-Tap (>4/2s)', value: data.totals.rapidTapEvents },
                { label: 'Stalled / Drop-offs', value: data.totals.stalledSessions },
                {
                  label: 'Calm Corner Breaks',
                  value: `${data.totals.calmCornerBreaks} (avg ${data.totals.avgCalmCornerSeconds}s)`,
                },
              ].map((kpi) => (
                <div key={kpi.label} className="ms-card" style={{ padding: '12px' }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{kpi.label}</div>
                  <div
                    style={{
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      marginTop: '4px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Time-of-day Analysis */}
            <div>
              <h3 style={{ margin: '4px 0 8px', fontSize: '1rem' }}>
                Time-of-Day Interaction Patterns ({data.timeZone})
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '10px',
                }}
              >
                {data.timeOfDay.map((slot) => (
                  <div
                    key={slot.slot}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: '12px',
                      padding: '12px',
                      background: 'var(--surface)',
                    }}
                  >
                    <strong>{slot.label}</strong>
                    <div
                      style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: '4px' }}
                    >
                      Independent:{' '}
                      {slot.independentRatePct === null
                        ? 'Insufficient data'
                        : `${slot.independentRatePct}% (${slot.independentCorrect}/${slot.totalResponses})`}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                      Rapid-taps: {slot.rapidTapCount} · Calm Corner: {slot.calmCornerCount}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Active Sensory Snapshot Context */}
            <div>
              <h3 style={{ margin: '4px 0 8px', fontSize: '1rem' }}>
                Observed Sensory Configuration Contexts
              </h3>
              {data.sensoryContexts.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
                  No sensory-tagged learning events recorded in this period yet.
                </p>
              ) : (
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
                        Theme &amp; Typography
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '8px',
                          borderBottom: '2px solid #cbd5e1',
                        }}
                      >
                        Motion / Focus
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '8px',
                          borderBottom: '2px solid #cbd5e1',
                        }}
                      >
                        Events
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '8px',
                          borderBottom: '2px solid #cbd5e1',
                        }}
                      >
                        Independent %
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '8px',
                          borderBottom: '2px solid #cbd5e1',
                        }}
                      >
                        Calm Corner
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sensoryContexts.map((ctx, idx) => (
                      <tr key={`${ctx.theme}-${ctx.fontFamily}-${idx}`}>
                        <td style={{ padding: '8px', borderBottom: '1px solid #e2e8f0' }}>
                          {ctx.theme} / {ctx.fontFamily}
                        </td>
                        <td style={{ padding: '8px', borderBottom: '1px solid #e2e8f0' }}>
                          ReduceMotion: {ctx.reduceMotion ? 'On' : 'Off'} · Focus:{' '}
                          {ctx.focusMode ? 'On' : 'Off'}
                        </td>
                        <td style={{ padding: '8px', borderBottom: '1px solid #e2e8f0' }}>
                          {ctx.eventsCount}
                        </td>
                        <td style={{ padding: '8px', borderBottom: '1px solid #e2e8f0' }}>
                          {ctx.independentRatePct === null ? '—' : `${ctx.independentRatePct}%`}
                        </td>
                        <td style={{ padding: '8px', borderBottom: '1px solid #e2e8f0' }}>
                          {ctx.calmCornerEntries}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
