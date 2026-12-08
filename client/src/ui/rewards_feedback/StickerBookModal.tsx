import { useEffect, useState } from 'react';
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
  onClose: () => void;
}

function getRequiredStars(sticker: Record<string, unknown>): number {
  if (typeof sticker.requiredStars === 'number') return sticker.requiredStars;
  if (typeof sticker.starsRequired === 'number') return sticker.starsRequired;
  if (typeof sticker.threshold === 'number') return sticker.threshold;
  return 3;
}

export function StickerBookModal({ student, initialSummary, onClose }: StickerBookModalProps) {
  const [summary, setSummary] = useState<RewardSummary>(
    () => initialSummary ?? feedbackService.getCachedSummary(student.id),
  );
  const [praiseNote, setPraiseNote] = useState<EducatorPraiseNote | null>(() =>
    feedbackService.getEducatorPraise(student.id),
  );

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
        padding: '1.25rem',
        zIndex: 1100,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '660px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          border: '3px solid #0F172A',
          padding: '1.75rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.55rem', color: '#0F172A' }}>
              📘 {student.displayName}&apos;s Sticker Book
            </h2>
            <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.95rem' }}>
              Personal Stars: <strong>{summary.totalStars} ⭐</strong> • Every 3 stars unlocks a new
              sticker!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              minWidth: '64px',
              minHeight: '64px',
              borderRadius: '16px',
              border: '2px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              color: '#0F172A',
              fontWeight: 800,
              fontSize: '1rem',
              cursor: 'pointer',
            }}
          >
            Close ✕
          </button>
        </div>

        {/* Educator Encouragement Card & Quick Praise Picker */}
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '2px solid #FDE68A',
            borderRadius: '18px',
            padding: '1rem',
            marginBottom: '1.15rem',
          }}
        >
          <div style={{ fontWeight: 800, color: '#92400E', fontSize: '0.95rem' }}>
            💌 Educator Encouragement Note
          </div>
          <p
            style={{
              margin: '0.35rem 0 0.7rem',
              fontSize: '1.05rem',
              fontWeight: 700,
              color: '#78350F',
            }}
          >
            {praiseNote
              ? praiseNote.message
              : '🌟 Keep going at your own pace — you are doing great!'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {PRESET_EDUCATOR_PRAISES.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleSelectPraise(preset)}
                style={{
                  minHeight: '40px',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '999px',
                  border: '1px solid #F59E0B',
                  backgroundColor: praiseNote?.message === preset ? '#FEF3C7' : '#FFFFFF',
                  color: '#92400E',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
            gap: '1rem',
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
                  borderRadius: '18px',
                  border: unlocked ? '2px solid #10B981' : '2px dashed #CBD5E1',
                  backgroundColor: unlocked ? '#ECFDF5' : '#F8FAFC',
                  padding: '1rem',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '2.75rem',
                    filter: unlocked ? 'none' : 'grayscale(100%) opacity(0.35)',
                    marginBottom: '0.35rem',
                  }}
                  aria-hidden="true"
                >
                  {sticker.emoji}
                </div>
                <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '1rem' }}>
                  {sticker.name}
                </div>
                <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.2rem' }}>
                  {sticker.description}
                </div>
                <div
                  style={{
                    marginTop: '0.6rem',
                    display: 'inline-block',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.78rem',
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
