import { useRef } from 'react';
import { ArrowRight, Clock, Eye, Monitor, PenTool, Play, Volume2, Wind, X } from 'lucide-react';
import type { Student } from '@shared/models/index.js';
import type { DashboardAssignmentItem } from '@shared/types/dashboard.types.js';
import { useDialogFocus } from '@ui/motion/index.js';
import { LearnerAvatar } from './LearnerAvatar.js';

interface BoardViewOverlayProps {
  selectedLearner: Student | null;
  queue: DashboardAssignmentItem[];
  studentsById: Map<string, Student>;
  classroomCalmMode: boolean;
  onStartSession?: (item: DashboardAssignmentItem) => void;
  onOpenWhiteboard?: () => void;
  onClose: () => void;
}

export function BoardViewOverlay({
  selectedLearner,
  queue,
  studentsById,
  classroomCalmMode,
  onStartSession,
  onOpenWhiteboard,
  onClose,
}: BoardViewOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ containerRef: overlayRef, onClose });

  const nowItem = queue[0] ?? null;
  const nextItems = queue.slice(1, 4);

  return (
    <div
      className="ms-board-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Classroom Now and Next Board View"
      data-testid="board-view-overlay"
    >
      <div className="ms-board-shell" ref={overlayRef} tabIndex={-1}>
        <header className="ms-board-header">
          <div className="ms-board-heading">
            <span className="ms-board-pill">
              <Monitor size={18} strokeWidth={2} aria-hidden="true" />
              <span>Classroom Board View</span>
            </span>
            <h2>
              {selectedLearner ? `${selectedLearner.displayName} · Now → Next` : 'Class Now → Next'}
            </h2>
          </div>

          <div className="ms-board-header-actions">
            {classroomCalmMode && (
              <span className="ms-board-calm-chip">
                <Wind size={16} strokeWidth={2} aria-hidden="true" />
                <span>Calm Mode Active</span>
              </span>
            )}
            {onOpenWhiteboard && (
              <button
                type="button"
                className="btn ms-board-exit-btn"
                onClick={() => {
                  onClose();
                  onOpenWhiteboard();
                }}
              >
                <PenTool size={18} strokeWidth={2} aria-hidden="true" />
                <span>Whiteboard</span>
              </button>
            )}
            <button type="button" className="btn ms-board-exit-btn" onClick={onClose}>
              <X size={20} strokeWidth={2.2} aria-hidden="true" />
              <span>Exit Board View</span>
            </button>
          </div>
        </header>

        {!nowItem ? (
          <div className="ms-board-empty">
            <h3>All scheduled activities are complete</h3>
            <p>Assign a new activity from the educator dashboard to display it on the board.</p>
          </div>
        ) : (
          <div className="ms-board-grid">
            <section className="ms-board-now-card" aria-label="Current activity">
              <div className="ms-board-seq-row">
                <span className="ms-board-seq-badge ms-board-seq-badge--now">NOW</span>
                <span className="ms-board-code-pill">{nowItem.activityCode}</span>
                <span className="ms-board-meta-chip">
                  <Clock size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{nowItem.estimatedMinutes} min</span>
                </span>
              </div>

              <h3 className="ms-board-now-title">{nowItem.activityTitle}</h3>

              <div className="ms-board-learner-row">
                <LearnerAvatar
                  studentId={nowItem.studentId}
                  displayName={nowItem.studentName}
                  avatarColor={nowItem.studentAvatarColor || '#2563EB'}
                  avatarPreset={
                    nowItem.studentAvatarEmoji ?? studentsById.get(nowItem.studentId)?.avatarEmoji
                  }
                  size={52}
                  shape="circle"
                />
                <div>
                  <div className="ms-board-learner-name">{nowItem.studentName}</div>
                  <div className="ms-board-learner-sub">
                    {studentsById.get(nowItem.studentId)?.preferences.audioEnabled ? (
                      <span className="ms-icon-inline">
                        <Volume2 size={15} strokeWidth={2} aria-hidden="true" /> Audio prompts ready
                      </span>
                    ) : (
                      <span className="ms-icon-inline">
                        <Eye size={15} strokeWidth={2} aria-hidden="true" /> Visual-only focus
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {onStartSession && (
                <button
                  type="button"
                  className="btn btn-primary ms-board-launch-btn"
                  onClick={() => {
                    onClose();
                    onStartSession(nowItem);
                  }}
                >
                  <Play size={22} strokeWidth={2.2} aria-hidden="true" />
                  <span>Launch Now</span>
                </button>
              )}
            </section>

            <section className="ms-board-next-col" aria-label="Up next activities">
              <div className="ms-board-next-head">
                <ArrowRight size={20} strokeWidth={2.2} aria-hidden="true" />
                <span>UP NEXT</span>
              </div>
              {nextItems.length === 0 ? (
                <div className="ms-board-next-empty">
                  You&apos;re on the final activity in the queue.
                </div>
              ) : (
                <div className="ms-board-next-list">
                  {nextItems.map((item, idx) => (
                    <article key={item.id} className="ms-board-next-card">
                      <div className="ms-board-next-top">
                        <span className="ms-board-seq-badge ms-board-seq-badge--next">
                          NEXT {idx + 1}
                        </span>
                        <span className="ms-board-code-pill">{item.activityCode}</span>
                      </div>
                      <h4 className="ms-board-next-title">{item.activityTitle}</h4>
                      <div className="ms-board-next-meta">
                        <span>{item.studentName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.estimatedMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.difficulty}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
