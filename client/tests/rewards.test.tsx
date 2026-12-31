import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Student } from '@shared/models/student.model.js';
import type { SubmitAttemptInput } from '@shared/models/attempt.model.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { profileService } from '@service/profile_service/index.js';
import {
  DecoratedLearnerAvatar,
  RewardCelebrationModal,
  StickerBookModal,
} from '@ui/rewards_feedback/index.js';
import { STICKER_TIERS } from '@shared/models/stickerCatalog.js';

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

  it('unlocks Silver tier after Bronze (21 stars), keeps Top 25 hidden, and sets Favorite Learning Buddy', async () => {
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: baseStudent.id,
      totalStars: 21,
      totalPoints: 210,
      badges: [
        'DINO_BUDDY',
        'HAPPY_LION',
        'FIRE_TRUCK',
        'SPACE_ROCKET',
        'RAINBOW_STAR',
        'OCEAN_DOLPHIN',
      ],
      hasProvisionalRewards: false,
    });

    render(<StickerBookModal student={baseStudent} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Silver \(1\/6\)/i)).toBeTruthy();
    });

    // All 8 prestige tiers are present in the tier ribbon
    for (const tier of STICKER_TIERS) {
      expect(screen.getByRole('tab', { name: new RegExp(tier.shortLabel, 'i') })).toBeTruthy();
    }

    // Top 25 leaderboard tab is strictly hidden before completing Radiant (144 stars)
    expect(screen.queryByRole('tab', { name: /Top 25/i })).toBeNull();

    // Tap first unlocked sticker and set as favorite learning buddy
    fireEvent.click(screen.getByRole('button', { name: /Friendly Dino/i }));
    fireEvent.click(screen.getByRole('button', { name: /Set as My Buddy/i }));

    expect(feedbackService.getFavoriteBuddy(baseStudent.id)).toBe('DINO_BUDDY');
    expect(screen.getByText(/My Learning Buddy/i)).toBeTruthy();
  });

  it('unlocks Profile Frame decoration and equips Golden Crown frame at 45 stars', async () => {
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: baseStudent.id,
      totalStars: 45,
      totalPoints: 450,
      badges: ['DINO_BUDDY', 'GOLD_DINO'],
      hasProvisionalRewards: false,
    });

    const onProfileFrameChange = vi.fn();
    render(
      <StickerBookModal
        student={baseStudent}
        onProfileFrameChange={onProfileFrameChange}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Gold \(3\/6\)/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Profile Frame/i }));
    const goldFrameBtn = screen.getByRole('button', { name: /Golden Crown/i });
    fireEvent.click(goldFrameBtn);

    expect(feedbackService.getProfileFrame(baseStudent.id)).toBe('gold');
    expect(onProfileFrameChange).toHaveBeenCalledWith('gold');
  });

  it('unlocks Top 25 points leaderboard only after finishing Radiant (144+ stars) and renders Top 25 medal & decked buddy', async () => {
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: baseStudent.id,
      totalStars: 148,
      totalPoints: 1850,
      badges: ['DINO_BUDDY', 'RADIANT_DOLPHIN'],
      hasProvisionalRewards: false,
    });
    vi.spyOn(feedbackService, 'fetchRadiantLeaderboard').mockResolvedValue({
      unlocked: true,
      radiantRequiredStars: 144,
      currentLearnerStars: 148,
      currentLearnerPoints: 1850,
      currentLearnerRank: 2,
      entries: [
        {
          rank: 1,
          studentId: 'stu-top-1',
          displayName: 'Zara',
          avatarColor: '#F59E0B',
          totalStars: 162,
          totalPoints: 2140,
          isCurrentLearner: false,
        },
        {
          rank: 2,
          studentId: baseStudent.id,
          displayName: 'Aina',
          avatarColor: baseStudent.avatarColor,
          totalStars: 148,
          totalPoints: 1850,
          isCurrentLearner: true,
        },
      ],
    });

    render(<StickerBookModal student={baseStudent} onClose={vi.fn()} />);

    const top25Tab = await screen.findByRole('tab', { name: /Top 25/i });
    fireEvent.click(top25Tab);

    await waitFor(() => {
      expect(screen.getByTestId('radiant-top25-leaderboard')).toBeTruthy();
      expect(screen.getByText('Zara')).toBeTruthy();
      expect(screen.getByText('2140')).toBeTruthy();
      expect(screen.getByText('#2')).toBeTruthy();
    });

    const { container } = render(
      <DecoratedLearnerAvatar
        studentId={baseStudent.id}
        displayName={baseStudent.displayName}
        frameId="gold"
        favoriteBuddyCode="RADIANT_DINO"
        top25Rank={2}
      />,
    );

    expect(container.querySelector('[data-profile-frame="gold"]')).toBeTruthy();
    expect(screen.getByTestId('top25-medal-badge').textContent).toContain('#2');
    expect(screen.getByTestId('decked-buddy-badge').getAttribute('data-buddy-tier')).toBe(
      'radiant',
    );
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
