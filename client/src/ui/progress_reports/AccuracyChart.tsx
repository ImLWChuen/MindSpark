import { useEffect, useRef, useState } from 'react';

export interface AccuracyPoint {
  id: string;
  /** Short x-axis label, e.g. "5 Dec". */
  label: string;
  /** Accuracy 0–100. */
  value: number;
  /** Hollow marker = attempt stopped early / no completed attempts. */
  hollow?: boolean;
  title: string;
  details: string[];
}

interface AccuracyChartProps {
  points: AccuracyPoint[];
  /** Accessible description of what the chart shows. */
  ariaLabel: string;
  height?: number;
  /** Optional baseline percentage reference line (0-100). */
  baselinePct?: number | null;
  /** Optional teacher-defined target goal percentage line (0-100). */
  targetPct?: number | null;
}

const PAD = { top: 18, right: 44, bottom: 30, left: 44 };
const GRID = [0, 50, 100];

/**
 * Single-series accuracy line (0–100%) across sessions or attempts. One axis, thin 2px line,
 * 10px markers with a surface ring, a direct label on the latest point only, and a
 * hover/focus tooltip. The data is also listed in a table elsewhere on the page.
 */
export function AccuracyChart({
  points,
  ariaLabel,
  height = 220,
  baselinePct,
  targetPct,
}: AccuracyChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 640);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const plotW = Math.max(120, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const xFor = (i: number) =>
    PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const yFor = (v: number) => PAD.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;

  const coords = points.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.value) }));
  const path = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  // Only draw axis labels that fit: all of them when spaced widely enough, otherwise the
  // first and last (or just the last on very narrow charts). The tooltip carries the rest.
  const longestLabel = Math.max(...points.map((p) => p.label.length), 1);
  const labelWidth = longestLabel * 6.5 + 12;
  const step = points.length > 1 ? plotW / (points.length - 1) : plotW;
  // Edge labels are anchored start/end, so neighbours need 1.5 label widths of spacing.
  const showEveryLabel = step >= labelWidth * 1.5;
  const showFirstLabel = showEveryLabel || plotW >= labelWidth * 2;
  const latest = coords[coords.length - 1];
  const active = coords.find((c) => c.id === activeId) ?? null;

  return (
    <div className="pr-chart" ref={wrapRef}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        className="pr-chart-svg"
        onPointerLeave={() => setActiveId(null)}
      >
        {GRID.map((g) => (
          <g key={g}>
            <line
              x1={PAD.left}
              x2={PAD.left + plotW}
              y1={yFor(g)}
              y2={yFor(g)}
              className={g === 0 ? 'pr-chart-baseline' : 'pr-chart-grid'}
            />
            <text
              x={PAD.left - 8}
              y={yFor(g)}
              className="pr-chart-axis"
              textAnchor="end"
              dominantBaseline="middle"
            >
              {g}%
            </text>
          </g>
        ))}

        {coords.map((c, i) =>
          showEveryLabel || (i === 0 && showFirstLabel) || i === coords.length - 1 ? (
            <text
              key={`x-${c.id}`}
              x={c.x}
              y={height - 8}
              className="pr-chart-axis"
              textAnchor={
                points.length === 1
                  ? 'middle'
                  : i === 0
                    ? 'start'
                    : i === coords.length - 1
                      ? 'end'
                      : 'middle'
              }
            >
              {c.label}
            </text>
          ) : null,
        )}

        {coords.length > 1 && <path d={path} className="pr-chart-line" />}

        {typeof baselinePct === 'number' && Number.isFinite(baselinePct) && (
          <g>
            <line
              x1={PAD.left}
              x2={PAD.left + plotW}
              y1={yFor(baselinePct)}
              y2={yFor(baselinePct)}
              className="pr-chart-ref-baseline"
            />
            <text x={PAD.left + 4} y={yFor(baselinePct) - 5} className="pr-chart-ref-label">
              Baseline {Math.round(baselinePct)}%
            </text>
          </g>
        )}

        {typeof targetPct === 'number' && Number.isFinite(targetPct) && (
          <g>
            <line
              x1={PAD.left}
              x2={PAD.left + plotW}
              y1={yFor(targetPct)}
              y2={yFor(targetPct)}
              className="pr-chart-ref-target"
            />
            <text
              x={PAD.left + plotW - 4}
              y={yFor(targetPct) - 5}
              textAnchor="end"
              className="pr-chart-ref-label pr-chart-ref-label--target"
            >
              Target {Math.round(targetPct)}%
            </text>
          </g>
        )}

        {active && (
          <line
            x1={active.x}
            x2={active.x}
            y1={PAD.top}
            y2={PAD.top + plotH}
            className="pr-chart-crosshair"
          />
        )}

        {coords.map((c) => (
          <g key={c.id}>
            <circle
              cx={c.x}
              cy={c.y}
              r={5}
              className={c.hollow ? 'pr-chart-dot pr-chart-dot--hollow' : 'pr-chart-dot'}
            />
            {/* Larger invisible hit target for touch, pointer and keyboard focus */}
            <circle
              cx={c.x}
              cy={c.y}
              r={16}
              className="pr-chart-hit"
              tabIndex={0}
              role="button"
              aria-label={`${c.title}: ${Math.round(c.value)}%. ${c.details.join('. ')}`}
              onPointerEnter={() => setActiveId(c.id)}
              onFocus={() => setActiveId(c.id)}
              onBlur={() => setActiveId((cur) => (cur === c.id ? null : cur))}
            />
          </g>
        ))}

        {latest && (
          <text
            x={Math.min(latest.x + 10, PAD.left + plotW + PAD.right - 4)}
            y={latest.y - 10}
            className="pr-chart-direct"
            textAnchor={points.length === 1 ? 'start' : 'end'}
          >
            {Math.round(latest.value)}%
          </text>
        )}
      </svg>

      {active && (
        <div
          className={`pr-chart-tooltip ${active.y < 110 ? 'pr-chart-tooltip--below' : ''}`}
          role="status"
          style={{
            left: Math.min(Math.max(active.x, 90), width - 90),
            top: active.y < 110 ? active.y + 14 : active.y - 12,
          }}
        >
          <strong>{active.title}</strong>
          <span className="pr-chart-tooltip-value">{Math.round(active.value)}%</span>
          {active.details.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
      )}
    </div>
  );
}
