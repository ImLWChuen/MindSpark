import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  feedbackService,
  PRESET_EDUCATOR_PRAISES,
  type CompletedAttemptPayload,
} from '@service/feedback_service/index.js';
import { RewardCelebrationModal, StickerBookModal } from '@ui/rewards_feedback/index.js';
import type { Student } from '@shared/models/student.model.js';
import { speakPrompt } from '@ui/learning_player/audioPrompt.js';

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

  it('keeps Calm Mode silent even when celebrationSoundEnabled is true', () => {
    vi.mocked(speakPrompt).mockClear();

    const calmStudent: Student = {
      ...baseStudent,
      preferences: {
        ...baseStudent.preferences,
        rewardsEnabled: true,
        animationEnabled: false,
        celebrationSoundEnabled: true,
      },
    };

    const celebration = feedbackService.processCompletionOptimistically(
      calmStudent.id,
      makePayload(100, 1, 0),
    )!;

    render(
      <RewardCelebrationModal
        student={calmStudent}
        celebration={celebration}
        onOpenStickerBook={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(speakPrompt).not.toHaveBeenCalled();
  });

  it('queues online awards before syncing and preserves awards added mid-flush', async () => {
    const studentId = `stu-queue-${Date.now()}`;
    let resolveFirst!: (res: Response) => void;
    let callCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            summary: {
              studentId,
              totalStars: 3,
              totalPoints: 30,
              badges: ['STAR_EXPLORER'],
              hasProvisionalRewards: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    // Queue A offline
    const payloadA = { ...makePayload(80, 101, 0), queuedOffline: true };
    feedbackService.processCompletionOptimistically(studentId, payloadA);

    // Start flushing A
    const flushPromise = feedbackService.flushOfflineRewards();

    // While A is in-flight, enqueue B offline with distinct clientId
    const payloadB = { ...makePayload(100, 102, 0), queuedOffline: true };
    feedbackService.processCompletionOptimistically(studentId, payloadB);

    // Resolve A with server total 1 star (B is still pending!)
    resolveFirst(
      new Response(
        JSON.stringify({
          summary: {
            studentId,
            totalStars: 1,
            totalPoints: 16,
            badges: [],
            hasProvisionalRewards: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await flushPromise;

    // B must still be preserved in the queue and reflected in the reconciled summary (1 + 2 = 3 stars)
    const afterFirstFlush = feedbackService.getCachedSummary(studentId);
    expect(afterFirstFlush.totalStars).toBe(3);
    expect(afterFirstFlush.hasProvisionalRewards).toBe(true);

    // A second flush confirms B
    await feedbackService.flushOfflineRewards();
    const afterSecondFlush = feedbackService.getCachedSummary(studentId);
    expect(afterSecondFlush.totalStars).toBe(3);
    expect(afterSecondFlush.hasProvisionalRewards).toBe(false);
  });
});
