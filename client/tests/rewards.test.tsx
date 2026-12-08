import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { feedbackService, type CompletedAttemptPayload } from '@service/feedback_service/index.js';
import { RewardCelebrationModal } from '@ui/rewards_feedback/index.js';
import type { Student } from '@shared/models/student.model.js';

vi.mock('@ui/learning_player/audioPrompt.js', () => ({
    speakPrompt: vi.fn(),
    stopSpeech: vi.fn(),
}));

const baseStudent: Student = {
    id: 'stu-test-1',
    displayName: 'Aiman',
    ageGroup: '7-9',
    avatarColor: '#2563EB',
    isActive: true,
    preferences: {
        audioEnabled: true,
        animationEnabled: true,
        difficulty: 'EASY',
        rewardsEnabled: true,
        celebrationSoundEnabled: true,
        visualHighContrast: true,
    },
    assignedEducators: ['edu-1'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
};

function makePayload(accuracy: number, index: number): CompletedAttemptPayload {
    return {
        attemptInput: {
            clientId: `client-attempt-${index}`,
            studentId: baseStudent.id,
            activityId: 'act-1',
            difficulty: 'EASY',
            status: 'COMPLETED',
            responses: [],
            startedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
        },
        summary: {
            accuracy,
        },
        queuedOffline: true,
    };
}

describe('Module 4: Rewards and Feedback', () => {
    beforeEach(() => {
        const store = new Map<string, string>();
        Object.defineProperty(globalThis, 'localStorage', {
            value: {
                getItem: (key: string) => store.get(key) ?? null,
                setItem: (key: string, value: string) => {
                    store.set(key, String(value));
                },
                removeItem: (key: string) => {
                    store.delete(key);
                },
                clear: () => {
                    store.clear();
                },
            },
            configurable: true,
        });
    });

    it('awards 1 star for completion, 2 stars for 100% accuracy, and unlocks DINO_BUDDY at 3 stars', () => {
        const first = feedbackService.processCompletionOptimistically(
            baseStudent.id,
            makePayload(50, 1),
        );
        expect(first).not.toBeNull();
        expect(first!.starsEarned).toBe(1);
        expect(first!.summary.totalStars).toBe(1);
        expect(first!.newlyUnlockedStickers).toEqual([]);

        const second = feedbackService.processCompletionOptimistically(
            baseStudent.id,
            makePayload(100, 2),
        );
        expect(second).not.toBeNull();
        expect(second!.starsEarned).toBe(2);
        expect(second!.summary.totalStars).toBe(3);
        expect(second!.newlyUnlockedStickers).toContain('DINO_BUDDY');
    });

    it('renders Calm Mode when animationEnabled is false', () => {
        const celebration = feedbackService.processCompletionOptimistically(
            baseStudent.id,
            makePayload(100, 1),
        )!;

        const calmStudent: Student = {
            ...baseStudent,
            preferences: { ...baseStudent.preferences, animationEnabled: false },
        };

        render(
            <RewardCelebrationModal
                student={calmStudent}
                celebration={celebration}
                onOpenStickerBook={vi.fn()}
                onClose={vi.fn()}
            />,
        );

        expect(screen.getByText(/Calm Mode/i)).toBeTruthy();
        expect(screen.getByText(/Well Done, Aiman!/i)).toBeTruthy();
    });

    it('hides celebration modal when rewardsEnabled is false', () => {
        const celebration = feedbackService.processCompletionOptimistically(
            baseStudent.id,
            makePayload(100, 1),
        )!;

        const noRewardsStudent: Student = {
            ...baseStudent,
            preferences: { ...baseStudent.preferences, rewardsEnabled: false },
        };

        const { container } = render(
            <RewardCelebrationModal
                student={noRewardsStudent}
                celebration={celebration}
                onOpenStickerBook={vi.fn()}
                onClose={vi.fn()}
            />,
        );

        expect(container.firstChild).toBeNull();
    });
});