import { useEffect, useState } from 'react';
import type { Student } from '@shared/models/student.model.js';
import type { RewardSummary } from '@shared/models/reward.model.js';
import { getNextStickerTarget, STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import { feedbackService } from '@service/feedback_service/index.js';

export interface StickerBookModalProps {
    student: Student;
    initialSummary?: RewardSummary;
    onClose: () => void;
}

export function StickerBookModal({
    student,
    initialSummary,
    onClose,
}: StickerBookModalProps) {
    const [summary, setSummary] = useState<RewardSummary>(
        () => initialSummary ?? feedbackService.getCachedSummary(student.id),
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

    const { nextSticker, starsNeeded } = getNextStickerTarget(summary.totalStars);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`${student.displayName}'s Sticker Book`}
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                zIndex: 1050,
            }}
        >
            <div
                style={{
                    backgroundColor: '#FFFFFF',
                    border: '3px solid #1E3A8A',
                    borderRadius: '24px',
                    maxWidth: '680px',
                    width: '100%',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    padding: '28px',
                }}
            >
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        marginBottom: '16px',
                    }}
                >
                    <div>
                        <h2 style={{ margin: 0, fontSize: '1.6rem', color: '#0F172A' }}>
                            📘 {student.displayName}&apos;s Sticker Book
                        </h2>
                        <p style={{ margin: '4px 0 0', color: '#475569', fontWeight: 600 }}>
                            Total Stars: {summary.totalStars} ⭐ • Stickers Collected: {summary.badges.length} /{' '}
                            {STICKER_CATALOG.length}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            minHeight: '64px',
                            minWidth: '100px',
                            borderRadius: '14px',
                            border: '2px solid #0F172A',
                            backgroundColor: '#F8FAFC',
                            color: '#0F172A',
                            fontWeight: 800,
                            fontSize: '1rem',
                            cursor: 'pointer',
                        }}
                    >
                        Close
                    </button>
                </div>

                {nextSticker ? (
                    <div
                        style={{
                            backgroundColor: '#EFF6FF',
                            border: '2px solid #93C5FD',
                            borderRadius: '14px',
                            padding: '12px 16px',
                            marginBottom: '20px',
                            fontWeight: 700,
                            color: '#1E3A8A',
                        }}
                    >
                        🎯 Keep going! Complete {starsNeeded} more {starsNeeded === 1 ? 'star' : 'stars'} to
                        unlock <strong>{nextSticker.name}</strong>!
                    </div>
                ) : (
                    <div
                        style={{
                            backgroundColor: '#ECFDF5',
                            border: '2px solid #6EE7B7',
                            borderRadius: '14px',
                            padding: '12px 16px',
                            marginBottom: '20px',
                            fontWeight: 700,
                            color: '#065F46',
                        }}
                    >
                        🏆 Wonderful! You collected every sticker in this book!
                    </div>
                )}

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                        gap: '16px',
                    }}
                >
                    {STICKER_CATALOG.map((sticker) => {
                        const unlocked =
                            summary.badges.includes(sticker.code) || summary.totalStars >= sticker.requiredStars;
                        return (
                            <div
                                key={sticker.code}
                                style={{
                                    border: unlocked ? `3px solid ${sticker.color}` : '2px dashed #CBD5E1',
                                    backgroundColor: unlocked ? '#FFFFFF' : '#F8FAFC',
                                    borderRadius: '18px',
                                    padding: '18px 14px',
                                    textAlign: 'center',
                                }}
                            >
                                <div
                                    style={{
                                        fontSize: '3.2rem',
                                        filter: unlocked ? 'none' : 'grayscale(100%) opacity(0.3)',
                                        marginBottom: '8px',
                                    }}
                                >
                                    {sticker.emoji}
                                </div>
                                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#0F172A' }}>
                                    {sticker.name}
                                </div>
                                <div
                                    style={{
                                        marginTop: '6px',
                                        fontSize: '0.88rem',
                                        fontWeight: 700,
                                        color: unlocked ? '#059669' : '#64748B',
                                    }}
                                >
                                    {unlocked ? '✓ Unlocked' : `🔒 ${sticker.requiredStars} ⭐ needed`}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}