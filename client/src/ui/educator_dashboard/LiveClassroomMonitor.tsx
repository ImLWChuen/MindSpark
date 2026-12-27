import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Eye,
  Heart,
  HelpCircle,
  Lightbulb,
  Play,
  RefreshCw,
  Star,
  Unlock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { LiveLearnerMonitorItem, LiveLearnerStatus } from '@shared/models/index.js';
import { classroomService, type LiveMonitorResponse } from '@service/classroom_service/index.js';

const STATUS_BADGE: Record<
  LiveLearnerStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  ACTIVE: {
    label: 'Active',
    bg: '#ECFDF5',
    color: '#065F46',
    border: '#059669',
  },
  NEEDS_PROMPT: {
    label: 'Needs Prompt',
    bg: '#FEF3C7',
    color: '#92400E',
    border: '#D97706',
  },
  IN_CALM_CORNER: {
    label: 'In Calm Corner',
    bg: '#E8F9FF',
    color: '#075985',
    border: '#0066CC',
  },
  LESSON_COMPLETE: {
    label: 'Lesson Complete',
    bg: '#F3EAF7',
    color: '#4A154B',
    border: '#4A154B',
  },
};

function StatusIcon({ status }: { status: LiveLearnerStatus }) {
  if (status === 'ACTIVE')
    return <Circle size={11} strokeWidth={2.5} fill="currentColor" aria-hidden="true" />;
  if (status === 'NEEDS_PROMPT')
    return <AlertTriangle size={12} strokeWidth={2.2} aria-hidden="true" />;
  if (status === 'IN_CALM_CORNER') return <Heart size={12} strokeWidth={2.2} aria-hidden="true" />;
  return <Star size={12} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />;
}

export function LiveClassroomMonitor() {
  const [monitor, setMonitor] = useState<LiveMonitorResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [busyCommand, setBusyCommand] = useState<string | null>(null);
  const [inspectedLearnerId, setInspectedLearnerId] = useState<string | null>(null);
  const inspectedLearner =
    monitor?.learners.find((l) => l.studentId === inspectedLearnerId) ?? null;

  const loadMonitor = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const next = await classroomService.getLiveMonitor();
      setMonitor(next);
      setError(null);
      setIsReconnecting(false);
    } catch (err) {
      setIsReconnecting(true);
      if (!monitor) {
        setError(err instanceof Error ? err.message : 'Unable to load Live Classroom Monitor.');
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonitor(false);
    const interval = window.setInterval(() => {
      void loadMonitor(true);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [loadMonitor]);

  async function handleGlobalPause(pause: boolean) {
    setBusyCommand(pause ? 'pause' : 'resume');
    setCommandFeedback(null);
    try {
      const res = await classroomService.issueCommand({
        commandType: pause ? 'GLOBAL_PAUSE' : 'RESUME',
        targetScope: 'ALL_ASSIGNED',
        payload: pause
          ? { message: 'Eyes on Teacher — pause and listen for instructions.' }
          : { message: 'You may resume your learning activity now.' },
      });
      setCommandFeedback(
        pause
          ? `Global pause persisted (${res.command.id.slice(0, 8)}) — "Eyes on Teacher" active.`
          : `Classroom resumed (${res.command.id.slice(0, 8)}).`,
      );
      await loadMonitor(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch classroom command.');
    } finally {
      setBusyCommand(null);
    }
  }

  async function handleLearnerAction(
    student: LiveLearnerMonitorItem,
    commandType: 'SEND_HINT' | 'UNLOCK_MODULE',
  ) {
    setBusyCommand(`${commandType}:${student.studentId}`);
    setCommandFeedback(null);
    try {
      const res = await classroomService.issueCommand({
        commandType,
        targetScope: 'STUDENT',
        targetStudentId: student.studentId,
        payload:
          commandType === 'SEND_HINT'
            ? { hintText: 'Look closely at the visual clue and take your time.' }
            : { unlockNext: true },
      });
      setCommandFeedback(
        commandType === 'SEND_HINT'
          ? `Hint sent to ${student.displayName} (cmd ${res.command.id.slice(0, 8)}).`
          : `Unlocked next module for ${student.displayName}.`,
      );
      await loadMonitor(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyCommand(null);
    }
  }

  return (
    <section aria-label="Live Classroom Monitor" className="ms-mgmt-stack">
      <div className="ms-card" style={{ display: 'grid', gap: '14px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 className="ms-card-title" style={{ margin: 0 }}>
              View A — Live Classroom Monitor
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
              Real-time session status computed from persisted learner events. Needs Prompt triggers
              after &gt;45s idle or ≥3 retries on the same card.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              className="ms-mgmt-pill ms-mgmt-pill--muted"
              role="status"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {isReconnecting ? (
                <>
                  <WifiOff size={14} aria-hidden="true" /> Reconnecting (showing last confirmed
                  state)
                </>
              ) : (
                <>
                  <Wifi size={14} aria-hidden="true" />{' '}
                  {monitor?.realtimeTransport === 'supabase_broadcast'
                    ? 'Realtime Broadcast'
                    : 'Resilient Polling Active'}
                </>
              )}
            </span>

            <button
              type="button"
              className="btn btn-primary"
              disabled={busyCommand !== null}
              onClick={() => void handleGlobalPause(true)}
            >
              <Eye size={16} aria-hidden="true" />
              <span>{busyCommand === 'pause' ? 'Pausing…' : 'Eyes on Teacher (Pause All)'}</span>
            </button>

            <button
              type="button"
              className="btn"
              disabled={busyCommand !== null}
              onClick={() => void handleGlobalPause(false)}
            >
              <Play size={16} aria-hidden="true" />
              <span>Resume All</span>
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => void loadMonitor(false)}
              aria-label="Refresh classroom monitor"
            >
              <RefreshCw size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}
        {commandFeedback && (
          <div role="status" className="ms-alert-success">
            {commandFeedback}
          </div>
        )}

        {isLoading && !monitor ? (
          <p style={{ color: 'var(--ink-muted)' }}>Loading live classroom telemetry…</p>
        ) : !monitor || monitor.learners.length === 0 ? (
          <p style={{ color: 'var(--ink-muted)' }}>
            No active learners assigned yet. Assign learners in Student Profiles to monitor
            sessions.
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
              gap: '14px',
            }}
          >
            {monitor.learners.map((learner) => {
              const badge = STATUS_BADGE[learner.status];
              return (
                <article
                  key={learner.studentId}
                  style={{
                    border: `1.5px solid ${badge.border}`,
                    borderRadius: '16px',
                    padding: '16px',
                    background: 'var(--surface)',
                    display: 'grid',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <div>
                      <strong style={{ fontSize: '1.05rem' }}>{learner.displayName}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                        {learner.developmentalTier}
                        {learner.classroomGroup ? ` · ${learner.classroomGroup}` : ''}
                      </div>
                    </div>
                    <span
                      className="ms-icon-inline"
                      style={{
                        background: badge.bg,
                        color: badge.color,
                        border: `1px solid ${badge.border}`,
                        borderRadius: '999px',
                        padding: '4px 10px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        alignSelf: 'start',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <StatusIcon status={learner.status} />
                      <span>{badge.label}</span>
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: '0.85rem',
                      color: 'var(--ink-muted)',
                      display: 'grid',
                      gap: '4px',
                    }}
                  >
                    <div>
                      <strong>Activity:</strong>{' '}
                      {learner.currentActivityTitle ?? 'No active module'}
                    </div>
                    <div>
                      <strong>Card:</strong> {learner.currentCardId ?? '—'} (Retries:{' '}
                      {learner.currentCardRetries})
                    </div>
                    <div>
                      <strong>Status note:</strong> {learner.statusReason}
                    </div>
                    {learner.inCalmCorner && (
                      <div style={{ color: '#075985', fontWeight: 600 }}>
                        <Heart size={13} aria-hidden="true" /> Calm Corner duration:{' '}
                        {learner.calmCornerDurationSeconds}s
                      </div>
                    )}
                    <div>
                      <strong>Connectivity:</strong> {learner.connectivity}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: '44px', fontSize: '0.82rem' }}
                      disabled={busyCommand !== null}
                      onClick={() => void handleLearnerAction(learner, 'SEND_HINT')}
                    >
                      <Lightbulb size={14} aria-hidden="true" />
                      <span>Send Hint</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: '44px', fontSize: '0.82rem' }}
                      disabled={busyCommand !== null}
                      onClick={() => void handleLearnerAction(learner, 'UNLOCK_MODULE')}
                    >
                      <Unlock size={14} aria-hidden="true" />
                      <span>Unlock Next</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: '44px', fontSize: '0.82rem' }}
                      onClick={() => setInspectedLearnerId(learner.studentId)}
                    >
                      <HelpCircle size={14} aria-hidden="true" />
                      <span>View Card</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {inspectedLearner && (
        <div className="ms-card" role="region" aria-label="Current learner card details">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              <CheckCircle2 size={16} aria-hidden="true" /> Current Card —{' '}
              {inspectedLearner.displayName}
            </h3>
            <button type="button" className="btn" onClick={() => setInspectedLearnerId(null)}>
              Close
            </button>
          </div>
          <p style={{ margin: '8px 0 4px' }}>
            <strong>Module:</strong> {inspectedLearner.currentActivityTitle ?? 'None active'} |{' '}
            <strong>Card ID:</strong> {inspectedLearner.currentCardId ?? '—'} |{' '}
            <strong>Retries:</strong> {inspectedLearner.currentCardRetries}
          </p>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
            Active sensory profile: Theme={inspectedLearner.activeSensoryConfig.visual.theme}, Font=
            {inspectedLearner.activeSensoryConfig.visual.fontFamily} (
            {inspectedLearner.activeSensoryConfig.visual.fontScale}x), Motor=
            {inspectedLearner.activeSensoryConfig.motor.inputMode} (
            {inspectedLearner.activeSensoryConfig.motor.tapDebounceMs}ms debounce).
          </p>
        </div>
      )}
    </section>
  );
}
