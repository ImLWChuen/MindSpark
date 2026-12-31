import { Crown, Award } from 'lucide-react';
import {
  getStickerByCode,
  type ProfileFrameId,
  type StickerTierId,
} from '@shared/models/stickerCatalog.js';
import { LearnerAvatar } from '@ui/educator_dashboard/LearnerAvatar.js';
import { StickerArtwork } from '@ui/learning_player/artwork/RewardArtwork.js';
import './ProfileFrameAvatar.css';

export interface DecoratedLearnerAvatarProps {
  studentId: string;
  displayName: string;
  avatarPreset?: string | null;
  avatarColor?: string | null;
  size?: number;
  frameId?: ProfileFrameId;
  favoriteBuddyCode?: string | null;
  top25Rank?: number | null;
}

/**
 * Renders a learner's profile avatar decorated with their chosen achievement frame
 * (Bronze -> Silver -> Gold Crown -> Platinum -> Diamond -> Crimson -> Ascendant -> Radiant -> Top 25),
 * their decked-out Sticker Buddy in its tier medallion, and a gleaming Top 25 medal + #rank badge.
 */
export function DecoratedLearnerAvatar({
  studentId,
  displayName,
  avatarPreset,
  avatarColor,
  size = 76,
  frameId = 'classic',
  favoriteBuddyCode = null,
  top25Rank = null,
}: DecoratedLearnerAvatarProps) {
  const buddy = getStickerByCode(favoriteBuddyCode);
  const buddyTier: StickerTierId = buddy?.tier ?? 'bronze';
  const showTopCrown =
    frameId === 'gold' ||
    frameId === 'crimson' ||
    frameId === 'iridescent' ||
    frameId === 'ascendant' ||
    frameId === 'radiant' ||
    frameId === 'top25';
  const hasTop25Medal = Boolean(top25Rank && top25Rank >= 1 && top25Rank <= 25);
  const buddyBadgePx = Math.max(28, Math.round(size * 0.46));
  const buddyArtPx = Math.max(24, Math.round(buddyBadgePx * 0.88));

  return (
    <div
      className={`ms-framed-avatar ms-framed-avatar--${frameId}`}
      data-profile-frame={frameId}
      style={{ width: size, height: size }}
    >
      {showTopCrown && (
        <span className={`ms-frame-crown ms-frame-crown--${frameId}`} aria-hidden="true">
          <Crown
            size={Math.max(13, Math.round(size * 0.24))}
            strokeWidth={2.4}
            fill="currentColor"
          />
        </span>
      )}

      <div className={`ms-frame-ring ms-frame-ring--${frameId}`}>
        <div className="ms-frame-ring-inner">
          <LearnerAvatar
            studentId={studentId}
            displayName={displayName}
            avatarPreset={avatarPreset ?? undefined}
            avatarColor={avatarColor ?? undefined}
            size={Math.max(32, size - 8)}
          />
        </div>
      </div>

      {hasTop25Medal && (
        <span
          className="ms-top25-medal"
          title={`Top 25 Hall of Stars · Rank #${top25Rank}`}
          aria-label={`Top 25 Champion Medal, Rank ${top25Rank}`}
          data-testid="top25-medal-badge"
        >
          <Award size={12} strokeWidth={2.5} aria-hidden="true" />
          <span>#{top25Rank}</span>
        </span>
      )}

      {buddy && (
        <span
          className={`ms-decked-buddy ms-decked-buddy--${buddyTier}`}
          style={{ width: buddyBadgePx, height: buddyBadgePx }}
          title={`Buddy: ${buddy.name}`}
          aria-label={`Learning buddy: ${buddy.name}`}
          data-testid="decked-buddy-badge"
          data-buddy-tier={buddyTier}
        >
          <StickerArtwork code={buddy.code} tier={buddyTier} size={buddyArtPx} />
        </span>
      )}
    </div>
  );
}
