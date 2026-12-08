import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  feedbackService,
  PRESET_EDUCATOR_PRAISES,
  type CompletedAttemptPayload,
} from '@service/feedback_service/index.js';
import { RewardCelebrationModal, StickerBookModal } from '@ui/rewards_feedback/index.js';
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

function makePayload(accuracy: number, index: number, retries = 0): CompletedAttemptPayload {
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
      retries,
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

  it('generates tailored completion feedback, awards stars, and unlocks DINO_BUDDY at 3 stars', () => {
    // 1st attempt: 80% accuracy with 2 retries -> Persistence feedback + 1 star
    const first = feedbackService.processCompletionOptimistically(
      baseStudent.id,
      makePayload(80, 1, 2),
    );
    expect(first).not.toBeNull();
    expect(first!.starsEarned).toBe(1);
    expect(first!.feedback.title).toBe('Great Persistence!');
    expect(first!.newlyUnlockedStickers).toEqual([]);

    // 2nd attempt: 100% accuracy on first try -> Super Focus feedback + 2 stars -> unlocks DINO_BUDDY
    const second = feedbackService.processCompletionOptimistically(
      baseStudent.id,
      makePayload(100, 2, 0),
    );
    expect(second).not.toBeNull();
    expect(second!.starsEarned).toBe(2);
    expect(second!.summary.totalStars).toBe(3);
    expect(second!.feedback.title).toBe('Super Focus!');
    expect(second!.newlyUnlockedStickers).toContain('DINO_BUDDY');
  });

  it('renders Calm Mode and effort badges when animationEnabled is false', () => {
    const celebration = feedbackService.processCompletionOptimistically(
      baseStudent.id,
      makePayload(100, 1, 0),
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
    expect(screen.getByText(/Super Focus!/i)).toBeTruthy();
    expect(screen.getByText(/First-Try Ace/i)).toBeTruthy();
  });

  it('allows educators to send encouragement notes in StickerBookModal and keeps learner view read-only', () => {
    const { unmount } = render(
      <StickerBookModal student={baseStudent} canEditPraise onClose={vi.fn()} />,
    );

    const presetBtn = screen.getByRole('button', { name: PRESET_EDUCATOR_PRAISES[1] });
    fireEvent.click(presetBtn);

    expect(feedbackService.getEducatorPraise(baseStudent.id)?.message).toBe(
      PRESET_EDUCATOR_PRAISES[1],
    );
    unmount();

    // Learner view should display the note without edit buttons
    render(<StickerBookModal student={baseStudent} onClose={vi.fn()} />);
    expect(screen.getByText(PRESET_EDUCATOR_PRAISES[1])).toBeTruthy();
    expect(screen.queryByRole('button', { name: PRESET_EDUCATOR_PRAISES[0] })).toBeNull();
  });

  it('hides celebration modal when rewardsEnabled is false', () => {
    const celebration = feedbackService.processCompletionOptimistically(
      baseStudent.id,
      makePayload(100, 1, 0),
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
