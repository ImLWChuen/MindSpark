import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SENSORY_CONFIG,
  type Activity,
  type SensoryVisualTheme,
  type Student,
  type SubmitAttemptInput,
} from '@shared/models/index.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { LearningPlayer } from '@ui/learning_player/index.js';
import { RewardCelebrationModal, StickerBookModal } from '@ui/rewards_feedback/index.js';

const ALL_VISUAL_THEMES: SensoryVisualTheme[] = [
  'soft_cream',
  'dark_slate',
  'high_contrast',
  'protanopia',
  'deuteranopia',
  'tritanopia',
];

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

function makeStudent(theme: SensoryVisualTheme, overrides: Partial<Student> = {}): Student {
  const now = new Date().toISOString();
  return {
    id: `stu-theme-${theme}`,
    displayName: 'Danial',
    avatarColor: '#2563EB',
    ageGroup: '7-12',
    developmentalTier: 'PRIMARY',
    isActive: true,
    assignedEducators: ['edu-1'],
    preferences: {
      audioEnabled: true,
      animationEnabled: true,
      celebrationSoundEnabled: true,
      rewardsEnabled: true,
      difficulty: 'EASY',
      // Deliberately set legacy visualHighContrast true to prove saved sensoryConfig.visual.theme wins
      visualHighContrast: true,
      sensoryConfig: {
        ...DEFAULT_SENSORY_CONFIG,
        visual: {
          ...DEFAULT_SENSORY_CONFIG.visual,
          theme,
        },
      },
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const sampleActivity: Activity = {
  id: 'act-theme-1',
  code: 'LIT-01',
  title: 'Letter & Picture Match',
  description: 'Match everyday objects and animals to their starting letter.',
  type: 'LITERACY',
  supportedDifficulties: ['EASY'],
  estimatedMinutes: 5,
  isActive: true,
  questionsByDifficulty: {
    EASY: [
      {
        id: 'q-1',
        promptText: 'Which picture starts with the letter A?',
        promptVisual: 'A',
        options: [
          { id: 'opt-apple', label: 'Apple', visualSymbol: '🍎' },
          { id: 'opt-ball', label: 'Ball', visualSymbol: '⚽' },
        ],
        correctOptionId: 'opt-apple',
        hintText: 'A is for Apple.',
        maxRetries: 2,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
};

function makeAttemptInput(studentId: string, clientId: string): SubmitAttemptInput {
  const now = new Date().toISOString();
  return {
    studentId,
    activityId: sampleActivity.id,
    clientId,
    difficulty: 'EASY',
    status: 'COMPLETED',
    startedAt: now,
    completedAt: now,
    responses: [],
  };
}

describe('Learner Game Experience & Automatic Visual Themes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
    feedbackService.clearOfflineRewards();
  });

  it.each(ALL_VISUAL_THEMES)(
    'automatically applies %s visual theme across LearningPlayer, RewardCelebrationModal, and StickerBookModal',
    (theme) => {
      const student = makeStudent(theme);

      const { unmount: unmountPlayer } = render(
        <LearningPlayer
          student={student}
          activity={sampleActivity}
          difficulty="EASY"
          onComplete={vi.fn()}
          onExit={vi.fn()}
        />,
      );

      const playerRoot = screen.getByTestId('learning-player');
      expect(playerRoot.getAttribute('data-sensory-theme')).toBe(theme);
      // Must not attach the legacy .lp-high-contrast override class that caused thick black outlines
      expect(playerRoot.className).not.toContain('lp-high-contrast');

      // Cohesive SVG option artwork renders instead of raw emojis
      expect(playerRoot.querySelector('[data-artwork="option-apple"]')).not.toBeNull();
      expect(playerRoot.querySelector('[data-artwork="option-ball"]')).not.toBeNull();
      unmountPlayer();

      const celebration = feedbackService.processCompletionOptimistically(student.id, {
        attemptInput: makeAttemptInput(student.id, `client-${theme}`),
        summary: { accuracy: 100, retries: 0 },
        queuedOffline: true,
      })!;

      const { unmount: unmountReward } = render(
        <RewardCelebrationModal
          student={student}
          celebration={celebration}
          onOpenStickerBook={vi.fn()}
          onClose={vi.fn()}
        />,
      );

      const rewardRoot = screen.getByTestId('reward-celebration-modal');
      expect(rewardRoot.getAttribute('data-sensory-theme')).toBe(theme);
      expect(
        rewardRoot.querySelector('[data-artwork="celebration-spark-companion"]'),
      ).not.toBeNull();

      // Advance to Step 2 and verify all 5 illustrated EmotionArtwork characters
      fireEvent.click(screen.getByRole('button', { name: /Next: Check-In/i }));
      expect(rewardRoot.querySelector('[data-artwork="emotion-happy"]')).not.toBeNull();
      expect(rewardRoot.querySelector('[data-artwork="emotion-calm"]')).not.toBeNull();
      expect(rewardRoot.querySelector('[data-artwork="emotion-tired"]')).not.toBeNull();
      expect(rewardRoot.querySelector('[data-artwork="emotion-frustrated"]')).not.toBeNull();
      expect(rewardRoot.querySelector('[data-artwork="emotion-need_a_break"]')).not.toBeNull();
      unmountReward();

      const { unmount: unmountStickerBook } = render(
        <StickerBookModal
          student={student}
          initialSummary={celebration.summary}
          onClose={vi.fn()}
        />,
      );

      const stickerBookRoot = screen.getByTestId('sticker-book-modal');
      expect(stickerBookRoot.getAttribute('data-sensory-theme')).toBe(theme);
      expect(stickerBookRoot.querySelector('[data-artwork="sticker-dino"]')).not.toBeNull();
      expect(stickerBookRoot.querySelector('[data-artwork="sticker-lion"]')).not.toBeNull();
      unmountStickerBook();
    },
  );

  it('uses an age-appropriate geometric achievement crest for Secondary/Teen learners', () => {
    const teenStudent = makeStudent('dark_slate', {
      ageGroup: '13-17',
      developmentalTier: 'TEEN',
    });

    const celebration = feedbackService.processCompletionOptimistically(teenStudent.id, {
      attemptInput: makeAttemptInput(teenStudent.id, 'client-teen-1'),
      summary: { accuracy: 100, retries: 0 },
      queuedOffline: true,
    })!;

    render(
      <RewardCelebrationModal
        student={teenStudent}
        celebration={celebration}
        onOpenStickerBook={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const rewardRoot = screen.getByTestId('reward-celebration-modal');
    expect(rewardRoot.getAttribute('data-dev-tier')).toBe('TEEN');
    expect(rewardRoot.querySelector('[data-artwork="celebration-crest-teen"]')).not.toBeNull();
  });

  it('provides non-color-only Tried and Correct labels on answer cards', () => {
    const student = makeStudent('deuteranopia');

    render(
      <LearningPlayer
        student={student}
        activity={sampleActivity}
        difficulty="EASY"
        onComplete={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    // Wrong option gets explicit "Tried" badge (not color alone)
    fireEvent.click(screen.getByRole('button', { name: /Ball/i }));
    expect(screen.getByText('Tried')).toBeTruthy();

    // Correct option gets explicit "Correct" badge
    fireEvent.click(screen.getByRole('button', { name: /Apple/i }));
    expect(screen.getByText('Correct')).toBeTruthy();
  });
});
