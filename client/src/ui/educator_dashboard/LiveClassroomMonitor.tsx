import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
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
  X,
} from 'lucide-react';
import type { LiveLearnerMonitorItem, LiveLearnerStatus } from '@shared/models/index.js';
import { classroomService, type LiveMonitorResponse } from '@service/classroom_service/index.js';
import './AppleWorkspace.css';

const STATUS_META: Record<LiveLearnerStatus, { label: string; pillClass: string }> = {
  ACTIVE: {
    label: 'Active',
    pillClass: 'ap-pill ap-pill--green',
  },
  IDLE: {
    label: 'Idle',
    pillClass: 'ap-pill ap-pill--slate',
  },
  NEEDS_PROMPT: {
    label: 'Needs Prompt',
    pillClass: 'ap-pill ap-pill--amber',
  },
  IN_CALM_CORNER: {
    label: 'In Calm Corner',
    pillClass: 'ap-pill ap-pill--blue',
  },
  LESSON_COMPLETE: {
    label: 'Lesson Complete',
    pillClass: 'ap-pill ap-pill--purple',
  },
};

const TIER_DISPLAY: Record<string, string> = {
  KINDERGARTEN: 'Early Years',
  EARLY_YEARS: 'Early Years',
  PRIMARY: 'Primary',
  SECONDARY: 'Secondary',
};

function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  if (mins < 60) {
    const remSec = safe % 60;
    return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hours < 24) return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHr = hours % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
}

function formatStatusNote(reason: string): string {
  const idleMatch = reason.match(/Idle for (\d+)s/i);
  if (idleMatch) {
    const secs = Number(idleMatch[1]);
    return `Idle for ${formatDurationSeconds(secs)}`;
  }
  return reason.replace(/\s*[—–]\s*/g, '. ');
}

function StatusIcon({ status }: { status: LiveLearnerStatus }) {
  if (status === 'ACTIVE')
    return <Circle size={9} strokeWidth={2.5} fill="currentColor" aria-hidden="true" />;
  if (status === 'IDLE') return <Clock size={12} strokeWidth={2.2} aria-hidden="true" />;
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
        setError(err instanceof Error ? err.message : 'Unable to load Live Classroom.');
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
          ? { message: 'Eyes on Teacher. Pause and listen for instructions.' }
          : { message: 'You may resume your learning activity now.' },
      });
      setCommandFeedback(
        pause
          ? `Classroom paused (${res.command.id.slice(0, 8)}). Eyes on Teacher is active.`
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
          ? `Hint sent to ${student.displayName} (${res.command.id.slice(0, 8)}).`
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
    <section aria-label="Live Classroom Monitor" className="ap-stack">
      <div className="ap-surface">
        <div className="ap-header">
          <div className="ap-header-copy">
            <div className="ap-title-row">
              <h2 className="ap-title">Live Classroom</h2>
              <span
                className={`ap-pill ${isReconnecting ? 'ap-pill--amber' : 'ap-pill--slate'}`}
                role="status"
              >
                {isReconnecting ? (
                  <>
                    <WifiOff size={12} aria-hidden="true" />
                    <span>Reconnecting</span>
                  </>
                ) : (
                  <>
                    <Wifi size={12} aria-hidden="true" />
                    <span>
                      {monitor?.realtimeTransport === 'supabase_broadcast'
                        ? 'Live Broadcast'
                        : 'Live Sync'}
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="ap-actions">
            <button
              type="button"
              className="ap-btn ap-btn--primary"
              disabled={busyCommand !== null}
              onClick={() => void handleGlobalPause(true)}
            >
              <Eye size={15} strokeWidth={2} aria-hidden="true" />
              <span>{busyCommand === 'pause' ? 'Pausing…' : 'Eyes on Teacher'}</span>
            </button>

            <button
              type="button"
              className="ap-btn"
              disabled={busyCommand !== null}
              onClick={() => void handleGlobalPause(false)}
            >
              <Play size={14} strokeWidth={2} aria-hidden="true" />
              <span>Resume All</span>
            </button>

            <button
              type="button"
              className="ap-btn ap-btn--icon"
              onClick={() => void loadMonitor(false)}
              aria-label="Refresh classroom monitor"
            >
              <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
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
          <div className="ap-empty">Loading live classroom sessions…</div>
        ) : !monitor || monitor.learners.length === 0 ? (
          <div className="ap-empty">
            No active learners assigned yet. Assign learners in Student Profiles to monitor
            sessions.
          </div>
        ) : (
          <div className="ap-live-grid">
            {monitor.learners.map((learner) => {
              const statusMeta = STATUS_META[learner.status];
              const isOnline = learner.connectivity === 'ONLINE';
              const tierLabel =
                TIER_DISPLAY[learner.developmentalTier] ?? learner.developmentalTier;

              return (
                <article key={learner.studentId} className="ap-live-card">
                  <div className="ap-live-card-head">
                    <div>
                      <div className="ap-live-name">{learner.displayName}</div>
                      <div className="ap-live-tier">
                        {tierLabel}
                        {learner.classroomGroup ? ` · ${learner.classroomGroup}` : ''}
                      </div>
                    </div>
                    <span className={statusMeta.pillClass}>
                      <StatusIcon status={learner.status} />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  <div className="ap-live-details">
                    <div className="ap-live-detail-row">
                      <span className="ap-live-detail-key">Activity</span>
                      <span className="ap-live-detail-val">
                        {learner.currentActivityTitle ?? 'None active'}
                      </span>
                    </div>
                    <div className="ap-live-detail-row">
                      <span className="ap-live-detail-key">Card</span>
                      <span className="ap-live-detail-val">
                        {learner.currentCardId ?? 'None'} · {learner.currentCardRetries}{' '}
                        {learner.currentCardRetries === 1 ? 'retry' : 'retries'}
                      </span>
                    </div>
                    <div className="ap-live-detail-row">
                      <span className="ap-live-detail-key">Status</span>
                      <span
                        className="ap-live-detail-val"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <span
                          className={`ap-dot ${isOnline ? 'ap-dot--green' : 'ap-dot--slate'}`}
                          aria-hidden="true"
                        />
                        <span>{isOnline ? 'Online' : 'Offline'}</span>
                      </span>
                    </div>
                    {learner.inCalmCorner && (
                      <div className="ap-live-detail-row">
                        <span className="ap-live-detail-key">Calm Corner</span>
                        <span className="ap-live-detail-val" style={{ color: '#0369a1' }}>
                          {formatDurationSeconds(learner.calmCornerDurationSeconds)}
                        </span>
                      </div>
                    )}
                    <div className="ap-live-note">{formatStatusNote(learner.statusReason)}</div>
                  </div>

                  <div className="ap-live-card-foot">
                    <button
                      type="button"
                      className="ap-btn ap-btn--sm"
                      disabled={busyCommand !== null}
                      onClick={() => void handleLearnerAction(learner, 'SEND_HINT')}
                    >
                      <Lightbulb size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Send Hint</span>
                    </button>
                    <button
                      type="button"
                      className="ap-btn ap-btn--sm"
                      disabled={busyCommand !== null}
                      onClick={() => void handleLearnerAction(learner, 'UNLOCK_MODULE')}
                    >
                      <Unlock size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Unlock Next</span>
                    </button>
                    <button
                      type="button"
                      className="ap-btn ap-btn--sm"
                      onClick={() => setInspectedLearnerId(learner.studentId)}
                    >
                      <HelpCircle size={13} strokeWidth={2} aria-hidden="true" />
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
        <div className="ap-surface" role="region" aria-label="Current learner card details">
          <div className="ap-header">
            <h3 className="ap-section-title">
              <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
              <span>Current Card · {inspectedLearner.displayName}</span>
            </h3>
            <button
              type="button"
              className="ap-btn ap-btn--sm"
              onClick={() => setInspectedLearnerId(null)}
            >
              <X size={14} strokeWidth={2} aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
          <div className="ap-live-details">
            <div className="ap-live-detail-row">
              <span className="ap-live-detail-key">Module</span>
              <span className="ap-live-detail-val">
                {inspectedLearner.currentActivityTitle ?? 'None active'}
              </span>
            </div>
            <div className="ap-live-detail-row">
              <span className="ap-live-detail-key">Card ID</span>
              <span className="ap-live-detail-val">
                {inspectedLearner.currentCardId ?? 'None'} · {inspectedLearner.currentCardRetries}{' '}
                {inspectedLearner.currentCardRetries === 1 ? 'retry' : 'retries'}
              </span>
            </div>
            <div className="ap-live-detail-row">
              <span className="ap-live-detail-key">Sensory Profile</span>
              <span className="ap-live-detail-val">
                {inspectedLearner.activeSensoryConfig.visual.theme} ·{' '}
                {inspectedLearner.activeSensoryConfig.visual.fontFamily} (
                {inspectedLearner.activeSensoryConfig.visual.fontScale}x) ·{' '}
                {inspectedLearner.activeSensoryConfig.motor.inputMode}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
