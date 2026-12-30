import { useEffect, useState } from 'react';
import type { BehavioralTelemetryResponse, ReportRange } from '@shared/types/index.js';
import { analyticsService } from '@service/analytics_service/index.js';
import './AppleWorkspace.css';

function cleanDashCopy(text: string): string {
  return text.replace(/\s*[—–]\s*/g, '. ');
}

function cleanTimeLabel(label: string): string {
  return label.replace(/[—–]/g, ' to ');
}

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

  const observationNotice = cleanDashCopy(
    data?.observationNotice ?? 'System interaction observations only. Not a clinical diagnosis.',
  );

  return (
    <section aria-label="Behavioral and Sensory Telemetry" className="ap-stack">
      <div className="ap-surface">
        <div className="ap-header">
          <div className="ap-header-copy">
            <h2 className="ap-title">Behavioral &amp; Sensory Telemetry</h2>
            <p className="ap-subtitle">{observationNotice}</p>
          </div>

          <div className="ap-segmented" role="group" aria-label="Telemetry period">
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
          <div className="ap-empty">Loading telemetry summary…</div>
        ) : !data ? null : (
          <>
            <div className="ap-kpi-grid ap-kpi-grid--4">
              {[
                { label: 'Independent Correct', value: data.totals.independentCorrect },
                { label: 'Hint-Assisted', value: data.totals.hintAssistedCorrect },
                { label: 'Guided Retries', value: data.totals.guidedRetries },
                { label: 'Prompt Dependency', value: `${data.totals.promptDependencyRatioPct}%` },
                { label: 'Rapid-Tap Events', value: data.totals.rapidTapEvents },
                { label: 'Stalled Sessions', value: data.totals.stalledSessions },
                {
                  label: 'Calm Corner Breaks',
                  value: data.totals.calmCornerBreaks,
                  sub: `Avg ${data.totals.avgCalmCornerSeconds}s per break`,
                },
              ].map((kpi) => (
                <div key={kpi.label} className="ap-kpi-tile">
                  <span className="ap-kpi-label">{kpi.label}</span>
                  <strong className="ap-kpi-value">{kpi.value}</strong>
                  {kpi.sub && <span className="ap-kpi-sub">{kpi.sub}</span>}
                </div>
              ))}
            </div>

            {/* Time-of-day Analysis */}
            <div className="ap-group">
              <div className="ap-group-divider">
                <span className="ap-group-label">Time-of-Day Patterns</span>
                <span className="ap-group-line" aria-hidden="true" />
                <span className="ap-group-count">{data.timeZone}</span>
              </div>

              <div className="ap-kpi-grid ap-kpi-grid--3">
                {data.timeOfDay.map((slot) => (
                  <div key={slot.slot} className="ap-kpi-tile">
                    <span className="ap-kpi-label">{cleanTimeLabel(slot.label)}</span>
                    <strong className="ap-kpi-value" style={{ fontSize: '1.3rem' }}>
                      {slot.independentRatePct === null ? 'No data' : `${slot.independentRatePct}%`}
                    </strong>
                    <span className="ap-kpi-sub">
                      {slot.independentRatePct === null
                        ? 'Insufficient data'
                        : `${slot.independentCorrect} of ${slot.totalResponses} independent`}
                    </span>
                    <span className="ap-kpi-sub">
                      Rapid-taps: {slot.rapidTapCount} · Calm Corner: {slot.calmCornerCount}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Active Sensory Snapshot Context */}
            <div className="ap-group">
              <div className="ap-group-divider">
                <span className="ap-group-label">Sensory Contexts</span>
                <span className="ap-group-line" aria-hidden="true" />
                <span className="ap-group-count">{data.sensoryContexts.length} profiles</span>
              </div>

              {data.sensoryContexts.length === 0 ? (
                <div className="ap-empty">
                  No sensory-tagged learning events recorded in this period yet.
                </div>
              ) : (
                <div className="ap-table-card">
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th>Theme &amp; Typography</th>
                        <th>Motion / Focus</th>
                        <th>Events</th>
                        <th>Independent %</th>
                        <th>Calm Corner</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sensoryContexts.map((ctx, idx) => (
                        <tr key={`${ctx.theme}-${ctx.fontFamily}-${idx}`}>
                          <td style={{ fontWeight: 600, color: '#0f172a' }}>
                            {ctx.theme} / {ctx.fontFamily}
                          </td>
                          <td>
                            Reduce Motion: {ctx.reduceMotion ? 'On' : 'Off'} · Focus:{' '}
                            {ctx.focusMode ? 'On' : 'Off'}
                          </td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{ctx.eventsCount}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {ctx.independentRatePct === null
                              ? 'No data'
                              : `${ctx.independentRatePct}%`}
                          </td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {ctx.calmCornerEntries}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
