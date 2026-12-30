import { Star } from 'lucide-react';

export interface TokenBoardTrackProps {
  tokensEarned: number;
  targetTokens?: number;
  goalLabel?: string;
  size?: 'sm' | 'lg';
}

/**
 * Shared 5-star Token Board track reused across LearnerHomeShell,
 * StickerBookModal, and educator review views so visual tokens stay consistent.
 */
export function TokenBoardTrack({
  tokensEarned,
  targetTokens = 5,
  goalLabel,
  size = 'lg',
}: TokenBoardTrackProps) {
  const slots = Math.max(1, targetTokens);
  const clamped = Math.min(slots, Math.max(0, tokensEarned));
  const isFull = clamped >= slots;
  const iconSize = size === 'lg' ? 24 : 18;
  const slotDim = size === 'lg' ? 48 : 36;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        role="img"
        aria-label={`${clamped} of ${slots} tokens earned`}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
      >
        {Array.from({ length: slots }).map((_, idx) => {
          const filled = idx < clamped;
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                width: slotDim,
                height: slotDim,
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: filled
                  ? '2px solid var(--lp-accent, #2563eb)'
                  : '2px dashed var(--lp-border-strong, #c2cff0)',
                background: filled
                  ? 'var(--lp-accent-soft, #dbeafe)'
                  : 'var(--lp-surface-2, #f4f7ff)',
                color: filled
                  ? 'var(--lp-accent-soft-ink, #1d4ed8)'
                  : 'var(--lp-muted, #4b5873)',
              }}
            >
              <Star size={iconSize} fill={filled ? 'currentColor' : 'none'} />
            </span>
          );
        })}
      </div>
      {goalLabel && (
        <p
          style={{
            margin: 0,
            fontSize: '0.84rem',
            color: 'var(--lp-muted, #4b5873)',
            fontWeight: isFull ? 700 : 500,
          }}
        >
          {isFull ? `Ready: ${goalLabel}!` : goalLabel}
        </p>
      )}
    </div>
  );
}
