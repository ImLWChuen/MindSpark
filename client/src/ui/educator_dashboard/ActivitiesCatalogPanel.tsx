import type { Activity } from '@shared/models/index.js';

interface ActivitiesCatalogPanelProps {
  activities: Activity[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onAssignActivity: (activityId: string) => void;
}

export function ActivitiesCatalogPanel({
  activities,
  isLoading,
  error,
  onRetry,
  onAssignActivity,
}: ActivitiesCatalogPanelProps) {
  if (isLoading && activities.length === 0) {
    return (
      <section className="ms-card" aria-busy="true">
        <p style={{ margin: 0, fontWeight: 600 }}>Loading activity catalog...</p>
      </section>
    );
  }

  if (error && activities.length === 0) {
    return (
      <section className="ms-card" role="alert">
        <p style={{ margin: '0 0 12px', color: 'var(--error-ink)' }}>{error}</p>
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          Retry
        </button>
      </section>
    );
  }

  return (
    <section className="ms-card" aria-label="Activity Catalog">
      <div className="ms-card-header">
        <h2 className="ms-card-title">Activities</h2>
        <span className="ms-card-meta">
          {activities.length} {activities.length === 1 ? 'activity' : 'activities'} available
        </span>
      </div>

      {activities.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--ink-muted)' }}>No active activities available.</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '16px',
          }}
        >
          {activities.map((activity) => (
            <article
              key={activity.id}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 'var(--radius-control)',
                padding: '16px',
                background: 'var(--canvas)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    marginBottom: '6px',
                  }}
                >
                  <span className="ms-status-badge ms-status-badge--pending">{activity.code}</span>
                  <span style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}>
                    {activity.estimatedMinutes} min · {activity.type.replace('_', ' ')}
                  </span>
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>{activity.title}</h3>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
                  {activity.description}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAssignActivity(activity.id)}
              >
                Assign activity
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
