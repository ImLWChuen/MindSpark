import { useEffect, useRef, useState } from 'react';
import type { RewardSummary } from '@shared/models/reward.model.js';
import type { Student } from '@shared/models/student.model.js';
import { getUnlockedStickers, STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  feedbackService,
  PRESET_EDUCATOR_PRAISES,
  type EducatorPraiseNote,
} from '@service/feedback_service/index.js';

export interface StickerBookModalProps {
  student: Student;
  initialSummary?: RewardSummary;
  canEditPraise?: boolean;
  onClose: () => void;
}

function getRequiredStars(sticker: Record<string, unknown>): number {
  if (typeof sticker.requiredStars === 'number') return sticker.requiredStars;
  if (typeof sticker.starsRequired === 'number') return sticker.starsRequired;
  if (typeof sticker.threshold === 'number') return sticker.threshold;
  return 3;
}

export function StickerBookModal({
  student,
  initialSummary,
  canEditPraise = false,
  onClose,
}: StickerBookModalProps) {
  const [summary, setSummary] = useState<RewardSummary>(
    () => initialSummary ?? feedbackService.getCachedSummary(student.id),
  );
  const [praiseNote, setPraiseNote] = useState<EducatorPraiseNote | null>(() =>
    feedbackService.getEducatorPraise(student.id),
  );
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    void feedbackService.fetchStudentSummary(student.id).then((fresh) => {
      if (active) setSummary(fresh);
    });
    return () => {
      active = false;
    };
  }, [student.id]);

  function handleSelectPraise(text: string) {
    const saved = feedbackService.saveEducatorPraise(student.id, text);
    if (saved) setPraiseNote(saved);
  }

  const unlockedByStars = new Set(getUnlockedStickers(summary.totalStars).map((s) => s.code));

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${student.displayName}'s Sticker Book`}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1100,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '92vh',
          overflowY: 'auto',
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          border: '3px solid #0F172A',
          padding: '1.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '0.9rem',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.5rem', color: '#0F172A' }}>
              📘 {student.displayName}&apos;s Sticker Book
            </h2>
            <p style={{ margin: '0.2rem 0 0', color: '#475569', fontSize: '0.92rem' }}>
              Personal Stars: <strong>{summary.totalStars} ⭐</strong> • Every 3 stars unlocks a new
              sticker!
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            style={{
              minWidth: '64px',
              minHeight: '52px',
              padding: '0 1rem',
              borderRadius: '14px',
              border: '2px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              color: '#0F172A',
              fontWeight: 800,
              fontSize: '0.95rem',
              cursor: 'pointer',
            }}
          >
            Close ✕
          </button>
        </div>

        {/* Educator Encouragement Card */}
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '2px solid #FDE68A',
            borderRadius: '16px',
            padding: '0.85rem 1rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ fontWeight: 800, color: '#92400E', fontSize: '0.88rem' }}>
            💌 Message from Your Educator
          </div>
          <p
            style={{
              margin: '0.3rem 0 0',
              fontSize: '1.05rem',
              fontWeight: 700,
              color: '#78350F',
            }}
          >
            {praiseNote
              ? praiseNote.message
              : '🌟 Keep going at your own pace — you are doing great!'}
          </p>

          {canEditPraise && (
            <div
              style={{
                marginTop: '0.75rem',
                paddingTop: '0.65rem',
                borderTop: '1px dashed #FCD34D',
              }}
            >
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#92400E',
                  marginBottom: '0.4rem',
                }}
              >
                Tap a note to update for {student.displayName}:
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: '0.4rem',
                }}
              >
                {PRESET_EDUCATOR_PRAISES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPraise(preset)}
                    style={{
                      minHeight: '38px',
                      padding: '0.3rem 0.65rem',
                      borderRadius: '10px',
                      border: '1px solid #F59E0B',
                      backgroundColor: praiseNote?.message === preset ? '#FDE68A' : '#FFFFFF',
                      color: '#78350F',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '0.75rem',
          }}
        >
          {STICKER_CATALOG.map((sticker) => {
            const required = getRequiredStars(sticker as unknown as Record<string, unknown>);
            const unlocked =
              summary.badges.includes(sticker.code) || unlockedByStars.has(sticker.code);
            const starsLeft = Math.max(0, required - summary.totalStars);

            return (
              <div
                key={sticker.code}
                style={{
                  borderRadius: '16px',
                  border: unlocked ? '2px solid #10B981' : '2px dashed #CBD5E1',
                  backgroundColor: unlocked ? '#ECFDF5' : '#F8FAFC',
                  padding: '0.8rem 0.65rem',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '2.35rem',
                    filter: unlocked ? 'none' : 'grayscale(100%) opacity(0.35)',
                    marginBottom: '0.25rem',
                  }}
                  aria-hidden="true"
                >
                  {sticker.emoji}
                </div>
                <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '0.95rem' }}>
                  {sticker.name}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '0.15rem' }}>
                  {sticker.description}
                </div>
                <div
                  style={{
                    marginTop: '0.45rem',
                    display: 'inline-block',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    backgroundColor: unlocked ? '#D1FAE5' : '#E2E8F0',
                    color: unlocked ? '#065F46' : '#334155',
                  }}
                >
                  {unlocked ? '✓ Unlocked' : `${starsLeft} more ⭐`}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
