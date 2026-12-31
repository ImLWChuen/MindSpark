import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_SENSORY_CONFIG, type Activity, type Student } from '../src/shared/models/index.js';
import { CalmModeProvider, useCalmMode } from '../src/ui/motion/CalmModeProvider.js';
import { resolveLearnerTheme } from '../src/ui/learning_player/learnerTheme.js';
import { LearningPlayer } from '../src/ui/learning_player/LearningPlayer.js';
import { LearnerHomeShell } from '../src/ui/learner_home/LearnerHomeShell.js';
import { learnerAuthService } from '../src/service/learner_auth/index.js';
import { feedbackService } from '../src/service/feedback_service/index.js';
import { ToastProvider } from '../src/ui/motion/index.js';

const MOCK_STUDENT: Student = {
  id: 'stu-calm-1',
  displayName: 'Aiman',
  ageGroup: '7-9',
  developmentalTier: 'PRIMARY',
  audioCuesRequired: false,
  avatarColor: '#2563EB',
  isActive: true,
  assignedEducators: ['edu-1'],
  preferences: {
    audioEnabled: true,
    animationEnabled: true,
    difficulty: 'EASY',
    rewardsEnabled: true,
    celebrationSoundEnabled: true,
    visualHighContrast: false,
    sensoryConfig: {
      ...DEFAULT_SENSORY_CONFIG,
      audio: {
        narrationVol: 85,
        sfxVol: 60,
        bgmVol: 40,
        toneProfile: 'gentle_chime',
      },
      visual: {
        theme: 'dark_slate',
        fontFamily: 'Atkinson',
        fontScale: 1.2,
        reduceMotion: false,
        focusMode: false,
      },
    },
  },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const MOCK_ACTIVITY: Activity = {
  id: 'act-calm-1',
  code: 'LIT-01',
  title: 'Letter & Picture Match',
  description: 'Match letters to pictures.',
  type: 'LITERACY',
  supportedDifficulties: ['EASY'],
  isActive: true,
  estimatedMinutes: 4,
  questionsByDifficulty: {
    EASY: [
      {
        id: 'q1',
        promptText: 'Which picture starts with A?',
        options: [
          { id: 'opt-apple', label: 'Apple' },
          { id: 'opt-ball', label: 'Ball' },
        ],
        correctOptionId: 'opt-apple',
        maxRetries: 2,
      },
      {
        id: 'q2',
        promptText: 'Which picture starts with B?',
        options: [
          { id: 'opt-ball', label: 'Ball' },
          { id: 'opt-cat', label: 'Cat' },
        ],
        correctOptionId: 'opt-ball',
        maxRetries: 2,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
};

function CalmProbe() {
  const { isCalmMode, toggleCalmMode } = useCalmMode();
  return (
    <button type="button" onClick={toggleCalmMode} aria-pressed={isCalmMode}>
      {isCalmMode ? 'Calm Active' : 'Calm Off'}
    </button>
  );
}

describe('Global Calm Mode & Personalised Sensory Adaptations', () => {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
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

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', mockStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    store.clear();
    delete document.documentElement.dataset.calmMode;
  });

  it('derives sensory-friendly visual and audio settings without overwriting saved theme or muting required TTS', () => {
    const normal = resolveLearnerTheme(MOCK_STUDENT, { calmMode: false });
    const calm = resolveLearnerTheme(MOCK_STUDENT, { calmMode: true });

    // Preserves learner's saved visual theme, font, and scale
    expect(calm.theme).toBe('dark_slate');
    expect(calm.dataAttributes['data-sensory-theme']).toBe('dark_slate');
    expect(calm.dataAttributes['data-sensory-font']).toBe('Atkinson');
    expect(calm.dataAttributes['data-calm-mode']).toBe('true');
    expect(calm.dataAttributes['data-focus-mode']).toBe('true');
    expect(calm.isReducedMotion).toBe(true);

    // Granular audio control: suppresses BGM, SFX, celebration sound, and unexpected autoplay
    expect(normal.effectiveAudio.sfxEnabled).toBe(true);
    expect(normal.effectiveAudio.bgmEnabled).toBe(true);
    expect(normal.effectiveAudio.celebrationSoundEnabled).toBe(true);
    expect(normal.effectiveAudio.autoPlayNarration).toBe(true);

    expect(calm.effectiveAudio.sfxEnabled).toBe(false);
    expect(calm.effectiveAudio.bgmEnabled).toBe(false);
    expect(calm.effectiveAudio.celebrationSoundEnabled).toBe(false);
    expect(calm.effectiveAudio.autoPlayNarration).toBe(false);
    // Educational TTS stays enabled on demand at saved volume
    expect(calm.effectiveAudio.narrationEnabled).toBe(true);
    expect(calm.effectiveAudio.narrationVol).toBe(85);

    // Audio-required learner keeps required spoken instructions active even in Calm Mode
    const audioReqStudent: Student = { ...MOCK_STUDENT, audioCuesRequired: true };
    const calmAudioReq = resolveLearnerTheme(audioReqStudent, { calmMode: true });
    expect(calmAudioReq.effectiveAudio.narrationEnabled).toBe(true);
    expect(calmAudioReq.effectiveAudio.autoPlayNarration).toBe(true);

    // Saved student preferences are never mutated
    expect(MOCK_STUDENT.preferences.animationEnabled).toBe(true);
    expect(MOCK_STUDENT.preferences.sensoryConfig?.visual.reduceMotion).toBe(false);
  });

  it('persists global Calm Mode state across remounts and sets document root attribute', () => {
    const first = render(
      <CalmModeProvider>
        <CalmProbe />
      </CalmModeProvider>,
    );

    const btn = first.getByRole('button', { name: 'Calm Off' });
    fireEvent.click(btn);
    expect(first.getByRole('button', { name: 'Calm Active' })).toBeTruthy();
    expect(document.documentElement.dataset.calmMode).toBe('true');
    first.unmount();

    // Re-mounting restores persisted Calm Mode state cleanly
    render(
      <CalmModeProvider>
        <CalmProbe />
      </CalmModeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Calm Active' })).toBeTruthy();
  });

  it('toggles Calm Mode mid-activity in LearningPlayer without resetting question progress or altering theme', () => {
    render(
      <CalmModeProvider>
        <LearningPlayer
          student={MOCK_STUDENT}
          activity={MOCK_ACTIVITY}
          difficulty="EASY"
          onExit={vi.fn()}
        />
      </CalmModeProvider>,
    );

    const player = screen.getByTestId('learning-player');
    expect(player.getAttribute('data-calm-mode')).toBe('false');
    expect(player.getAttribute('data-sensory-theme')).toBe('dark_slate');
    expect(screen.getByText('Which picture starts with A?')).toBeTruthy();

    // Answer Question 1 and advance to Question 2
    fireEvent.click(screen.getByRole('button', { name: /Apple/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Question/i }));
    expect(screen.getByText('Which picture starts with B?')).toBeTruthy();

    // Toggle Calm Mode mid-activity: must stay on Question 2 and keep dark_slate theme
    const calmBtn = screen.getByRole('button', { name: /^Calm Mode$/i });
    fireEvent.click(calmBtn);

    expect(player.getAttribute('data-calm-mode')).toBe('true');
    expect(player.getAttribute('data-sensory-theme')).toBe('dark_slate');
    expect(screen.getByText('Which picture starts with B?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Calm Mode: On$/i })).toBeTruthy();

    // Deactivating restores normal mode while still staying on Question 2
    fireEvent.click(screen.getByRole('button', { name: /^Calm Mode: On$/i }));
    expect(player.getAttribute('data-calm-mode')).toBe('false');
    expect(screen.getByText('Which picture starts with B?')).toBeTruthy();
  });

  it('saves student background on LearnerHomeShell, disables fancy background in Calm Mode, and preserves tutorial launch and Whiteboard', async () => {
    const updatePrefsSpy = vi
      .spyOn(learnerAuthService, 'updateMyPreferences')
      .mockImplementation(async (patch) => ({
        ...MOCK_STUDENT.preferences,
        ...patch,
      }));
    vi.spyOn(learnerAuthService, 'listMyAssignments').mockResolvedValue([
      {
        id: 'assign-1',
        studentId: MOCK_STUDENT.id,
        activityId: MOCK_ACTIVITY.id,
        assignedByEducatorId: 'edu-1',
        difficulty: 'EASY',
        status: 'PENDING',
        queueOrder: 0,
        showTutorial: true,
        assignedAt: '2026-12-30T00:00:00.000Z',
        activity: MOCK_ACTIVITY,
      },
    ]);
    vi.spyOn(learnerAuthService, 'listMyVisualSchedules').mockResolvedValue([]);
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: MOCK_STUDENT.id,
      totalStars: 12,
      totalPoints: 120,
      badges: [],
      hasProvisionalRewards: false,
    });
    vi.spyOn(feedbackService, 'fetchTokenBoardFromServer').mockResolvedValue({
      studentId: MOCK_STUDENT.id,
      tokensEarned: 3,
      targetTokens: 5,
      goalLabel: '5 minutes free play',
      goalsCompletedCount: 0,
      updatedAt: '2026-12-30T00:00:00.000Z',
    });
    vi.spyOn(feedbackService, 'fetchPraiseFromServer').mockResolvedValue(null);

    const onLaunchActivity = vi.fn();
    const { container } = render(
      <ToastProvider>
        <CalmModeProvider>
          <LearnerHomeShell
            student={MOCK_STUDENT}
            onStudentUpdated={vi.fn()}
            onLaunchActivity={onLaunchActivity}
            onLogout={vi.fn()}
          />
        </CalmModeProvider>
      </ToastProvider>,
    );

    expect(await screen.findByText('Letter & Picture Match')).toBeTruthy();

    // Open Background picker and select Race Track scene (Happy Farm removed)
    fireEvent.click(screen.getByRole('button', { name: /Background/i }));
    expect(screen.queryByRole('button', { name: /Happy Farm/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Race Track/i }));

    const homeRoot = container.querySelector('.ms-learner-home');
    expect(homeRoot?.getAttribute('data-home-bg')).toBe('scene_race_track');
    expect(container.querySelector('.ms-learner-scene-backdrop')).toBeTruthy();
    await waitFor(() => {
      expect(updatePrefsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          sensoryConfig: expect.objectContaining({
            visual: expect.objectContaining({
              homeBackground: 'scene_race_track',
            }),
          }),
        }),
      );
    });

    // Enable Calm Mode -> fancy scene background disabled immediately without losing saved preference
    fireEvent.click(screen.getByRole('button', { name: /^Calm Mode$/i }));
    expect(homeRoot?.getAttribute('data-calm-mode')).toBe('true');
    expect(homeRoot?.getAttribute('data-home-bg')).toBe('default');
    expect(container.querySelector('.ms-learner-scene-backdrop')).toBeNull();

    // Turn Calm Mode back off -> student's saved Race Track scene is restored
    fireEvent.click(screen.getByRole('button', { name: /^Calm Mode: On$/i }));
    expect(homeRoot?.getAttribute('data-home-bg')).toBe('scene_race_track');
    expect(container.querySelector('.ms-learner-scene-backdrop')).toBeTruthy();

    // Launching activity preserves showTutorial: true
    fireEvent.click(screen.getByRole('button', { name: /Start/i }));
    expect(onLaunchActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: MOCK_ACTIVITY,
        showTutorial: true,
        assignmentId: 'assign-1',
      }),
    );

    // Whiteboard button is available on LearnerHomeShell
    expect(screen.getByRole('button', { name: /Whiteboard/i })).toBeTruthy();
  });
});
