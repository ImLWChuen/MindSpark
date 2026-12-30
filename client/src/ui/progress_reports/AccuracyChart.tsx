import { useEffect, useMemo, useRef, useState } from 'react';

export interface AccuracyPoint {
  id: string;
  /** Short x-axis label, e.g. "5 Dec" or "5 Dec, 14:10". */
  label: string;
  /** Accuracy percentage in [0, 100]. */
  value: number;
  /** Primary tooltip title, e.g. "Attempt 1 - 5 Dec, 14:10". */
  title: string;
  /** Supporting tooltip metadata lines (score, retries, assistance). */
  details: string[];
}

interface AccuracyChartProps {
  points: AccuracyPoint[];
  /** Accessible description of what the chart shows. */
  ariaLabel: string;
  height?: number;
}

const PAD = { top: 24, right: 28, bottom: 38, left: 48 };
const Y_TICKS = [0, 50, 100] as const;

/**
 * Picks between 2 and 5 evenly distributed tick indices (always including first and last)
 * so date labels stay readable and never overlap regardless of container width.
 */
function pickVisibleTickIndices(
  count: number,
  plotWidth: number,
  maxLabelChars: number,
): Set<number> {
  if (count <= 0) return new Set();
  if (count === 1) return new Set([0]);
  if (count === 2) return new Set([0, 1]);

  const approxLabelPx = Math.max(54, maxLabelChars * 6.8 + 18);
  const maxByWidth = Math.max(2, Math.floor(plotWidth / approxLabelPx) + 1);
  const targetTicks = Math.min(5, count, maxByWidth);

  if (targetTicks >= count) {
    return new Set(Array.from({ length: count }, (_, i) => i));
  }

  const chosen = new Set<number>([0, count - 1]);
  const interiorSlots = targetTicks - 2;
  for (let s = 1; s <= interiorSlots; s += 1) {
    const idx = Math.round((s / (interiorSlots + 1)) * (count - 1));
    chosen.add(idx);
  }
  return chosen;
}

/**
 * Simple chronological Cartesian line chart (0% to 100% correctness).
 * Uses straight line segments (no curved smoothing, no area fill, no closed polygons),
 * subtle horizontal gridlines at 0%, 50%, and 100%, circular data markers, and
 * accessible hover/focus/tap tooltips.
 */
export function AccuracyChart({ points, ariaLabel, height = 240 }: AccuracyChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const chartWidth = Math.max(280, width);
  const plotW = Math.max(160, chartWidth - PAD.left - PAD.right);
  const plotH = Math.max(120, height - PAD.top - PAD.bottom);

  const coords = useMemo(() => {
    const xFor = (i: number) =>
      PAD.left + (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
    const yFor = (v: number) => PAD.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
    return points.map((p, i) => ({
      ...p,
      clampedValue: Math.max(0, Math.min(100, p.value)),
      x: xFor(i),
      y: yFor(p.value),
    }));
  }, [points, plotW, plotH]);

  if (points.length < 2) {
    return (
      <div className="pr-chart-empty" role="status">
        <p className="pr-meta">
          At least two completed attempts are needed to display a progress line chart.
        </p>
      </div>
    );
  }

  const yFor = (v: number) => PAD.top + plotH - (v / 100) * plotH;
  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const maxLabelChars = Math.max(...points.map((p) => p.label.length), 6);
  const visibleTicks = pickVisibleTickIndices(points.length, plotW, maxLabelChars);
  const active = coords.find((c) => c.id === activeId) ?? null;

  return (
    <div className="pr-chart" ref={wrapRef}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${chartWidth} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="pr-chart-svg"
        onPointerLeave={() => setActiveId(null)}
      >
        {/* Horizontal gridlines & Y-axis labels (0%, 50%, 100%) */}
        {Y_TICKS.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={PAD.left + plotW}
                y1={y}
                y2={y}
                fill="none"
                stroke={tick === 0 ? '#D1D1D6' : '#E5E5EA'}
                strokeWidth={1}
                className={tick === 0 ? 'pr-chart-baseline' : 'pr-chart-grid'}
              />
              <text
                x={PAD.left - 10}
                y={y}
                fill="#6E6E73"
                fontSize={12}
                textAnchor="end"
                dominantBaseline="middle"
                className="pr-chart-axis"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {/* X-axis chronological labels (3 to 5 non-overlapping labels) */}
        {coords.map((c, i) =>
          visibleTicks.has(i) ? (
            <text
              key={`x-${c.id}`}
              x={c.x}
              y={height - 10}
              fill="#6E6E73"
              fontSize={11.5}
              textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
              className="pr-chart-axis"
            >
              {c.label}
            </text>
          ) : null,
        )}

        {/* Active vertical guide */}
        {active && (
          <line
            x1={active.x}
            x2={active.x}
            y1={PAD.top}
            y2={PAD.top + plotH}
            fill="none"
            stroke="#C7C7CC"
            strokeWidth={1}
            strokeDasharray="3 3"
            className="pr-chart-crosshair"
          />
        )}

        {/* Open straight-segment blue line (strictly fill="none", never a closed polygon) */}
        <path
          d={linePath}
          fill="none"
          stroke="#007AFF"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pr-chart-line"
        />

        {/* Circular data-point markers + accessible transparent hit targets */}
        {coords.map((c) => {
          const isFocused = active?.id === c.id;
          return (
            <g key={c.id}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isFocused ? 6.5 : 5}
                fill="#007AFF"
                stroke="#FFFFFF"
                strokeWidth={2.5}
                className="pr-chart-dot"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={18}
                fill="transparent"
                stroke="none"
                className="pr-chart-hit"
                tabIndex={0}
                role="button"
                aria-label={`${c.title}: ${Math.round(c.clampedValue)}%. ${c.details.join('. ')}`}
                onPointerEnter={() => setActiveId(c.id)}
                onClick={() => setActiveId((cur) => (cur === c.id ? null : c.id))}
                onFocus={() => setActiveId(c.id)}
                onBlur={() => setActiveId((cur) => (cur === c.id ? null : cur))}
              />
            </g>
          );
        })}
      </svg>

      {active && (
        <div
          className={`pr-chart-tooltip ${active.y < 110 ? 'pr-chart-tooltip--below' : ''}`}
          role="status"
          style={{
            left: `${Math.min(Math.max(active.x, 104), chartWidth - 104)}px`,
            top: `${active.y < 110 ? active.y + 16 : active.y - 14}px`,
          }}
        >
          <strong className="pr-chart-tooltip-title">{active.title}</strong>
          <span className="pr-chart-tooltip-value">{Math.round(active.clampedValue)}%</span>
          {active.details.map((line) => (
            <span key={line} className="pr-chart-tooltip-meta">
              {line}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
