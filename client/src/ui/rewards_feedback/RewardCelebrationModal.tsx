import { useEffect } from 'react';
import type { Student } from '@shared/models/student.model.js';
import {
    getNextStickerTarget,
    STICKER_CATALOG,
    STARS_PER_STICKER,
} from '@shared/models/stickerCatalog.js';
import type { InstantCelebrationData } from '@service/feedback_service/index.js';
import { speakPrompt, stopSpeech } from '@ui/learning_player/audioPrompt.js';

export interface RewardCelebrationModalProps {
    student: Student;
    celebration: InstantCelebrationData;
    onOpenStickerBook: () => void;
    onClose: () => void;
}

export function RewardCelebrationModal({
    student,
    celebration,
    onOpenStickerBook,
    onClose,
}: RewardCelebrationModalProps) {
    const { preferences } = student;
    const isCalmMode = !preferences.animationEnabled;
    const { nextSticker, starsNeeded, progressInCurrentCycle } = getNextStickerTarget(
        celebration.summary.totalStars,
    );

    const unlockedObjects = STICKER_CATALOG.filter((s) =>
        celebration.newlyUnlockedStickers.includes(s.code),
    );

    useEffect(() => {
        if (!preferences.rewardsEnabled) return;

        // Speak praise only when the teacher has enabled both audio prompts and celebration sounds, strictly preventing sensory overload
        if (preferences.audioEnabled && preferences.celebrationSoundEnabled) {
            const praise =
                unlockedObjects.length > 0
                    ? `Amazing job ${student.displayName}! You earned ${celebration.starsEarned} stars and unlocked a new ${unlockedObjects[0].name} sticker!`
                    : `Great job ${student.displayName}! You earned ${celebration.starsEarned} star!`;
            speakPrompt(praise, true, true);
        }

        return () => stopSpeech();
    }, [
        preferences.rewardsEnabled,
        preferences.audioEnabled,
        preferences.celebrationSoundEnabled,
        student.displayName,
        celebration.starsEarned,
        unlockedObjects,
    ]);

    if (!preferences.rewardsEnabled) {
        return null;
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Activity Reward Celebration"
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                zIndex: 1000,
            }}
        >
            <div
                style={{
                    backgroundColor: '#FFFFFF',
                    border: preferences.visualHighContrast ? '4px solid #1E3A8A' : '2px solid #CBD5E1',
                    borderRadius: '24px',
                    maxWidth: '540px',
                    width: '100%',
                    padding: '32px 28px',
                    textAlign: 'center',
                    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
                    transition: isCalmMode ? 'none' : 'transform 0.25s ease-out',
                }}
            >
                <div
                    style={{
                        display: 'inline-block',
                        padding: '6px 14px',
                        borderRadius: '999px',
                        backgroundColor: isCalmMode ? '#F1F5F9' : '#FEF3C7',
                        color: isCalmMode ? '#334155' : '#92400E',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        marginBottom: '12px',
                    }}
                >
                    {isCalmMode ? 'Calm Mode • Personal Progress' : '✨ Personal Achievement'}
                </div>

                <h2 style={{ fontSize: '1.85rem', margin: '0 0 8px', color: '#0F172A' }}>
                    Well Done, {student.displayName}!
                </h2>

                {/* Earned stars display */}
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: '12px',
                        margin: '18px 0',
                        fontSize: '3.25rem',
                    }}
                    aria-label={`Earned ${celebration.starsEarned} stars`}
                >
                    {Array.from({ length: celebration.starsEarned }).map((_, idx) => (
                        <span key={idx} role="img" aria-hidden="true">
                            ⭐
                        </span>
                    ))}
                </div>

                <p style={{ fontSize: '1.2rem', fontWeight: 700, color: '#1E3A8A', margin: '0 0 16px' }}>
                    +{celebration.starsEarned} {celebration.starsEarned === 1 ? 'Star' : 'Stars'} Earned!
                    (Total: {celebration.summary.totalStars} ⭐)
                </p>

                {/* Newly unlocked sticker highlight */}
                {unlockedObjects.length > 0 && (
                    <div
                        style={{
                            backgroundColor: '#ECFDF5',
                            border: '3px solid #059669',
                            borderRadius: '18px',
                            padding: '16px',
                            marginBottom: '18px',
                        }}
                    >
                        <div style={{ fontWeight: 800, color: '#065F46', fontSize: '1.1rem' }}>
                            🎉 New Sticker Unlocked!
                        </div>
                        {unlockedObjects.map((sticker) => (
                            <div key={sticker.code} style={{ marginTop: '8px' }}>
                                <span style={{ fontSize: '3rem', display: 'block' }}>{sticker.emoji}</span>
                                <strong style={{ fontSize: '1.2rem', color: '#0F172A' }}>{sticker.name}</strong>
                            </div>
                        ))}
                    </div>
                )}

                {/* Progress bar toward the next sticker (3 stars = 1 sticker) */}
                {nextSticker && (
                    <div
                        style={{
                            backgroundColor: '#F8FAFC',
                            border: '2px solid #E2E8F0',
                            borderRadius: '16px',
                            padding: '14px 16px',
                            marginBottom: '22px',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontWeight: 700,
                                fontSize: '0.98rem',
                                color: '#334155',
                                marginBottom: '8px',
                            }}
                        >
                            <span>
                                Next Sticker: {nextSticker.emoji} {nextSticker.name}
                            </span>
                            <span>
                                {starsNeeded} {starsNeeded === 1 ? 'star' : 'stars'} to go!
                            </span>
                        </div>
                        <div
                            style={{
                                height: '14px',
                                backgroundColor: '#E2E8F0',
                                borderRadius: '999px',
                                overflow: 'hidden',
                            }}
                        >
                            <div
                                style={{
                                    height: '100%',
                                    width: `${Math.round((progressInCurrentCycle / STARS_PER_STICKER) * 100)}%`,
                                    backgroundColor: '#F59E0B',
                                    transition: isCalmMode ? 'none' : 'width 0.3s ease',
                                }}
                            />
                        </div>
                    </div>
                )}

                {celebration.isProvisional && (
                    <p style={{ fontSize: '0.88rem', color: '#64748B', marginBottom: '16px' }}>
                        Saved offline — will sync automatically when connected.
                    </p>
                )}

                {/* Extra-large touch buttons (>= 64px) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <button
                        type="button"
                        onClick={onOpenStickerBook}
                        style={{
                            minHeight: '68px',
                            borderRadius: '14px',
                            border: '3px solid #1E3A8A',
                            backgroundColor: '#EFF6FF',
                            color: '#1E3A8A',
                            fontSize: '1.05rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                        }}
                    >
                        📘 My Sticker Book
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            minHeight: '68px',
                            borderRadius: '14px',
                            border: 'none',
                            backgroundColor: '#1E3A8A',
                            color: '#FFFFFF',
                            fontSize: '1.05rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                        }}
                    >
                        Continue Learning →
                    </button>
                </div>
            </div>
        </div>
    );
}