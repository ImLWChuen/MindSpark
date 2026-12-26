import { useEffect, useState, type ReactNode } from 'react';

interface SkeletonBlockProps {
  width?: string | number;
  height?: string | number;
  variant?: 'rect' | 'circle' | 'pill';
  className?: string;
}

export function SkeletonBlock({
  width = '100%',
  height = 16,
  variant = 'rect',
  className = '',
}: SkeletonBlockProps) {
  const variantClass =
    variant === 'circle' ? 'ms-skeleton-circle' : variant === 'pill' ? 'ms-skeleton-pill' : '';
  return (
    <span
      aria-hidden="true"
      className={`ms-skeleton-block ${variantClass} ${className}`.trim()}
      style={{
        display: 'block',
        width: typeof width === 'number' ? `${width}px` : width,
        height: typeof height === 'number' ? `${height}px` : height,
        flexShrink: 0,
      }}
    />
  );
}

export function SkeletonRowList({
  rows = 4,
  label = 'Loading items',
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div className="ms-skeleton-stack" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="ms-skeleton-row">
          <SkeletonBlock width={38} height={38} variant="circle" />
          <div style={{ flex: 1, display: 'grid', gap: '8px' }}>
            <SkeletonBlock width={`${62 - (idx % 3) * 10}%`} height={14} />
            <SkeletonBlock width={`${42 + (idx % 2) * 14}%`} height={11} />
          </div>
          <SkeletonBlock width={68} height={26} variant="pill" />
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div
      className="ms-bento-shell"
      role="status"
      aria-busy="true"
      aria-label="Loading educator dashboard"
    >
      <div className="ms-bento-hero-row">
        <section className="ms-hero-banner" style={{ minHeight: '192px' }}>
          <div style={{ flex: 1, display: 'grid', gap: '10px' }}>
            <SkeletonBlock width="28%" height={12} />
            <SkeletonBlock width="68%" height={24} />
            <SkeletonBlock width="52%" height={14} />
            <SkeletonBlock width={140} height={42} variant="pill" />
          </div>
          <SkeletonBlock width={148} height={148} />
        </section>
        <section className="ms-card" style={{ minHeight: '192px', display: 'grid', gap: '12px' }}>
          <SkeletonBlock width="42%" height={14} />
          <SkeletonBlock width="64%" height={20} />
          <SkeletonBlock width="84%" height={14} />
        </section>
      </div>

      <div className="ms-bento-kpi-row">
        {[0, 1, 2].map((idx) => (
          <section key={idx} className="ms-card ms-kpi-tile" style={{ minHeight: '112px' }}>
            <SkeletonBlock width="52%" height={14} />
            <SkeletonBlock width="34%" height={28} />
            <SkeletonBlock width="70%" height={12} />
          </section>
        ))}
      </div>

      <div className="ms-bento-main-row">
        <section className="ms-card" style={{ minHeight: '280px', display: 'grid', gap: '12px' }}>
          <SkeletonBlock width="36%" height={18} />
          <SkeletonRowList rows={3} label="Loading assigned activities" />
        </section>
        <section className="ms-card" style={{ minHeight: '280px', display: 'grid', gap: '12px' }}>
          <SkeletonBlock width="44%" height={18} />
          <SkeletonRowList rows={3} label="Loading learner pulse" />
        </section>
      </div>
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div className="pr-stack" role="status" aria-busy="true" aria-label="Loading progress report">
      <div className="ms-card" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <SkeletonBlock width={52} height={52} />
        <div style={{ flex: 1, display: 'grid', gap: '8px' }}>
          <SkeletonBlock width="38%" height={22} />
          <SkeletonBlock width="52%" height={13} />
        </div>
        <SkeletonBlock width={118} height={38} variant="pill" />
        <SkeletonBlock width={156} height={38} variant="pill" />
      </div>
      <div className="pr-tiles">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="pr-tile" style={{ display: 'grid', gap: '10px' }}>
            <SkeletonBlock width="60%" height={12} />
            <SkeletonBlock width="45%" height={24} />
            <SkeletonBlock width="80%" height={11} />
          </div>
        ))}
      </div>
      <div className="ms-card" style={{ display: 'grid', gap: '14px' }}>
        <SkeletonBlock width="32%" height={18} />
        <SkeletonRowList rows={3} label="Loading report sections" />
      </div>
    </div>
  );
}

interface SkeletonHandoffProps {
  isLoading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  /** Optional delay in ms before showing skeleton to avoid flicker on fast cached loads. */
  delayMs?: number;
}

export function SkeletonHandoff({
  isLoading,
  skeleton,
  children,
  delayMs = 0,
}: SkeletonHandoffProps) {
  const [showSkeleton, setShowSkeleton] = useState(isLoading && delayMs === 0);

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false);
      return;
    }
    if (delayMs <= 0) {
      setShowSkeleton(true);
      return;
    }
    const timer = window.setTimeout(() => setShowSkeleton(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [isLoading, delayMs]);

  if (isLoading) {
    return showSkeleton ? <>{skeleton}</> : null;
  }

  return <div className="ms-handoff-reveal">{children}</div>;
}
