import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Student } from '@shared/models/student.model.js';
import type { SubmitAttemptInput } from '@shared/models/attempt.model.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import { RewardCelebrationModal, StickerBookModal } from '@ui/rewards_feedback/index.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const baseStudent: Student = {
  id: 'stu-reward-1',
  displayName: 'Aina',
  avatarColor: '#4F46E5',
  isActive: true,
  assignedEducators: ['edu-1'],
  preferences: {
    audioEnabled: true,
    animationEnabled: true,
    celebrationSoundEnabled: true,
    rewardsEnabled: true,
    difficulty: 'EASY',
    visualHighContrast: false,
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function makeAttemptInput(studentId: string, clientId: string): SubmitAttemptInput {
  const now = new Date().toISOString();
  return {
    studentId,
    activityId: 'act-1',
    clientId,
    difficulty: 'EASY',
    status: 'COMPLETED',
    startedAt: now,
    completedAt: now,
    responses: [],
  };
}

describe('Module 4 — Rewards & Feedback Service + UI Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
    feedbackService.clearOfflineRewards();
  });

  it('awards optimistic stars and unlocks DINO_BUDDY once 3 stars are reached', () => {
    const first = feedbackService.processCompletionOptimistically(baseStudent.id, {
      attemptInput: makeAttemptInput(baseStudent.id, 'client-attempt-101'),
      summary: { accuracy: 95, retries: 0 },
      queuedOffline: true,
    });

    expect(first).not.toBeNull();
    expect(first!.starsEarned).toBeGreaterThanOrEqual(1);
    expect(first!.isProvisional).toBe(true);

    // Complete a second session to cross the 3-star threshold for Friendly Dino (DINO_BUDDY)
    const second = feedbackService.processCompletionOptimistically(baseStudent.id, {
      attemptInput: makeAttemptInput(baseStudent.id, 'client-attempt-101b'),
      summary: { accuracy: 100, retries: 0 },
      queuedOffline: true,
    });

    expect(second).not.toBeNull();
    expect(second!.summary.totalStars).toBeGreaterThanOrEqual(3);
    expect(second!.newlyUnlockedStickers).toContain('DINO_BUDDY');
  });

  it('requires mood selection in Step 2 before closing RewardCelebrationModal', () => {
    const onClose = vi.fn();
    const celebration = feedbackService.processCompletionOptimistically(baseStudent.id, {
      attemptInput: makeAttemptInput(baseStudent.id, 'client-attempt-102'),
      summary: { accuracy: 90, retries: 0 },
      queuedOffline: true,
    })!;

    render(
      <RewardCelebrationModal
        student={baseStudent}
        celebration={celebration}
        onOpenStickerBook={vi.fn()}
        onClose={onClose}
      />,
    );

    // Step 1 shows celebration and navigates to Step 2
    expect(screen.getByText(/Well Done, Aina!/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Next: Check-In/i }));

    // Step 2 soft validation blocks premature continue until a mood is picked
    expect(screen.getByText(/How Do You Feel, Aina\?/i)).toBeTruthy();
    expect(screen.queryByText(/Tap how you feel or skip when ready/i)).toBeNull();
    expect(screen.queryByText(/What's Next on Your Journey/i)).toBeNull();
    expect(screen.queryByText(/First-Then:/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tap How You Feel Above to Continue/i }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toMatch(/Please tap Happy, Calm, or Tired/i);

    // Selecting a mood records check-in without verbose response banner and unlocks Continue
    fireEvent.click(screen.getByRole('button', { name: /Happy/i }));
    expect(screen.queryByText(/Great to hear!/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Continue ✓/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(feedbackService.getLatestMood(baseStudent.id)?.mood).toBe('HAPPY');
  });

  it('completes the 5/5 token board redemption loop and increments goalsCompletedCount', () => {
    for (let i = 0; i < 5; i += 1) {
      feedbackService.advanceTokenBoard(baseStudent.id);
    }
    expect(feedbackService.getTokenBoard(baseStudent.id).tokensEarned).toBe(5);

    render(<StickerBookModal student={baseStudent} canEditPraise onClose={vi.fn()} />);

    const claimButton = screen.getByRole('button', { name: /Claim Reward/i });
    fireEvent.click(claimButton);

    const updatedBoard = feedbackService.getTokenBoard(baseStudent.id);
    expect(updatedBoard.tokensEarned).toBe(0);
    expect(updatedBoard.goalsCompletedCount).toBe(1);
    expect(screen.getByText(/1 Claimed/i)).toBeTruthy();
  });

  it('tracks mood fatigue alerts and lets educators turn on Calm Mode in one click', async () => {
    feedbackService.recordLearnerMood(baseStudent.id, 'TIRED');
    feedbackService.recordLearnerMood(baseStudent.id, 'TIRED');

    const insights = feedbackService.getMoodInsights(baseStudent.id);
    expect(insights.recentFatigueAlert).toBe(true);
    expect(insights.tiredCount).toBe(2);

    const calmPrefs = {
      ...baseStudent.preferences,
      animationEnabled: false,
      celebrationSoundEnabled: false,
    };

    const updateSpy = vi
      .spyOn(profileService, 'updateStudentPreferences')
      .mockResolvedValue(calmPrefs);
    const onStudentUpdated = vi.fn();

    render(
      <StickerBookModal
        student={baseStudent}
        canEditPraise
        onStudentUpdated={onStudentUpdated}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Mood & Insights/i }));
    expect(screen.getByText(/Well-being Tip:/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Turn On Calm Mode/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(baseStudent.id, calmPrefs);
      expect(onStudentUpdated).toHaveBeenCalledWith({
        ...baseStudent,
        preferences: calmPrefs,
      });
    });
  });

  it('unlocks Golden Sparkle tier after 18 stars and sets Favorite Learning Buddy', async () => {
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: baseStudent.id,
      totalStars: 21,
      totalPoints: 210,
      badges: [
        'DINO_BUDDY',
        'BRAVE_LION',
        'FIRE_TRUCK',
        'SPACE_ROCKET',
        'RAINBOW_STAR',
        'OCEAN_DOLPHIN',
      ],
      hasProvisionalRewards: false,
    });

    render(<StickerBookModal student={baseStudent} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Golden Tier \(1\/6\)/i)).toBeTruthy();
    });

    // Tap first unlocked sticker and set as favorite learning buddy
    fireEvent.click(screen.getByRole('button', { name: /Friendly Dino/i }));
    fireEvent.click(screen.getByRole('button', { name: /Set as My Buddy/i }));

    expect(feedbackService.getFavoriteBuddy(baseStudent.id)).toBe('DINO_BUDDY');
    expect(screen.getByText(/My Learning Buddy/i)).toBeTruthy();
  });

  it('suppresses RewardCelebrationModal completely when student disables rewards', () => {
    const quietStudent: Student = {
      ...baseStudent,
      preferences: {
        ...baseStudent.preferences,
        rewardsEnabled: false,
      },
    };

    const celebration = feedbackService.processCompletionOptimistically(quietStudent.id, {
      attemptInput: makeAttemptInput(quietStudent.id, 'client-attempt-103'),
      summary: { accuracy: 90, retries: 0 },
      queuedOffline: true,
    })!;

    const { container } = render(
      <RewardCelebrationModal
        student={quietStudent}
        celebration={celebration}
        onOpenStickerBook={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('preserves offline pending stars when server fetch returns stale pre-sync summary', async () => {
    const optimistic = feedbackService.processCompletionOptimistically(baseStudent.id, {
      attemptInput: makeAttemptInput(baseStudent.id, 'client-attempt-104'),
      summary: { accuracy: 100, retries: 0 },
      queuedOffline: true,
    })!;

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          summary: {
            studentId: baseStudent.id,
            totalStars: 0,
            totalPoints: 0,
            badges: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const reconciled = await feedbackService.fetchStudentSummary(baseStudent.id);
    expect(reconciled.totalStars).toBe(optimistic.starsEarned);
    expect(reconciled.hasProvisionalRewards).toBe(true);
  });
});
