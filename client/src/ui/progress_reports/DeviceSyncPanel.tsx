import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import type { DeviceSyncStatus, SyncNowResult } from '@service/progress_service/index.js';
import { formatShortDate, formatTime } from './labels.js';

interface DeviceSyncPanelProps {
  status: DeviceSyncStatus;
  /** Looks up an activity title for a queued attempt (falls back to "Activity"). */
  activityTitle?: (activityId: string) => string | undefined;
  /** When set (multi-learner view), each queued activity is labelled with the learner. */
  learnerName?: (studentId: string) => string;
  onSyncNow: () => Promise<SyncNowResult>;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Shows results saved on this device that the server has not received yet, with a manual
 * "Sync now" retry (Architecture report §7.3). Sync also happens automatically when the
 * connection returns.
 */
export function DeviceSyncPanel({
  status,
  activityTitle,
  learnerName,
  onSyncNow,
}: DeviceSyncPanelProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const total = status.attempts.length + status.notes.length;
  if (total === 0 && !message) return null;

  async function handleSync() {
    if (isSyncing) return;
    setIsSyncing(true);
    setMessage(null);
    try {
      const result = await onSyncNow();
      const synced = result.syncedAttempts + result.syncedNotes;
      const rejected = result.rejectedNotes ?? 0;
      setMessage(
        rejected > 0
          ? `${plural(rejected, 'observation', 'observations')} could not be saved and ${rejected === 1 ? 'was' : 'were'} removed.`
          : result.remaining === 0
            ? 'Synced. Everything on this device is saved to the server.'
            : synced > 0
              ? `Synced ${synced}. ${result.remaining} still waiting; it will retry automatically.`
              : 'Still offline. Results stay on this device and will sync automatically.',
      );
    } finally {
      setIsSyncing(false);
    }
  }

  if (total === 0 && message) {
    return (
      <p className="pr-sync pr-sync--done ms-icon-inline" role="status">
        <Check size={15} strokeWidth={2.4} aria-hidden="true" />
        <span>{message}</span>
      </p>
    );
  }

  const parts = [
    status.attempts.length > 0 ? plural(status.attempts.length, 'activity', 'activities') : '',
    status.notes.length > 0 ? plural(status.notes.length, 'observation', 'observations') : '',
  ].filter(Boolean);

  return (
    <section className="pr-device-sync" aria-labelledby="pr-device-sync-title">
      <div className="pr-device-sync-head">
        <div>
          <h3 id="pr-device-sync-title" className="pr-device-sync-title ms-icon-inline">
            <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
            <span>{parts.join(' and ')} saved on this device · Waiting to sync</span>
          </h3>
          <p className="pr-meta">
            These are not in the report yet. They sync automatically when the connection returns.
          </p>
        </div>
        <button
          type="button"
          className="btn pr-sync-btn"
          onClick={() => void handleSync()}
          disabled={isSyncing}
          aria-busy={isSyncing}
        >
          {isSyncing ? 'Syncing…' : 'Sync now'}
        </button>
      </div>

      {status.attempts.length > 0 && (
        <ul className="pr-device-sync-list">
          {status.attempts.map((a) => (
            <li key={a.clientId}>
              <span className="pr-strong">
                {learnerName ? `${learnerName(a.studentId)} · ` : ''}
                {activityTitle?.(a.activityId) ?? 'Activity'}
              </span>
              <span className="pr-meta">
                {formatShortDate(a.completedAt)}, {formatTime(a.completedAt)} ·{' '}
                {a.status === 'COMPLETED' ? 'Completed' : 'Stopped early'} · {a.correctCount} of{' '}
                {a.answeredCount} answered correctly (provisional)
              </span>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p className="pr-meta" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
