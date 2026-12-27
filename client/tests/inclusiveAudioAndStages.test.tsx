import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LEARNER_ACCOMMODATIONS,
  DEFAULT_PREFERENCES,
  type Activity,
  type Student,
} from '@shared/models/index.js';
import { feedbackService } from '@service/feedback_service/index.js';
import { LearningPlayer } from '@ui/learning_player/index.js';
import { RewardCelebrationModal } from '@ui/rewards_feedback/index.js';
import { StudentManagementPanel } from '@ui/profile_management/index.js';

const AUDIO_REQUIRED_STUDENT: Student = {
  id: 'stu-audio-req',
  displayName: 'Haris',
  ageGroup: '5-6',
  developmentalTier: 'KINDERGARTEN',
  schoolLevel: 'Preschool',
  audioCuesRequired: true,
  accommodations: {
    ...DEFAULT_LEARNER_ACCOMMODATIONS,
    spokenInstructions: true,
    visualPrompts: true,
    repeatInstructions: true,
    reducedAnswerChoices: true,
    simplifiedWording: true,
    additionalResponseTimeMs: 5000,
    tapOnlyInteraction: true,
    optionalDragInteraction: false,
  },
  avatarColor: '#2563EB',
  isActive: true,
  preferences: { ...DEFAULT_PREFERENCES, audioEnabled: true },
  assignedEducators: ['edu-1'],
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:00:00.000Z',
};

const MULTI_CHOICE_ACTIVITY: Activity = {
  id: 'act-inc-1',
  code: 'EY-LIT-01',
  title: 'Letter and Sound Discovery',
  description: 'Match sounds to familiar objects.',
  type: 'LITERACY',
  learningStage: 'EARLY_YEARS',
  ageRange: '3-6',
  subject: 'Literacy',
  skillCategory: 'Phonics and Letter Sounds',
  supportedDifficulties: ['EASY'],
  estimatedMinutes: 3,
  progressionLevels: ['STARTING', 'DEVELOPING', 'APPLYING', 'EXTENDING'],
  questionsByDifficulty: {
    EASY: [
      {
        id: 'q-inc-1',
        promptText: 'Full prompt: Which picture starts with the M sound?',
        simplifiedPromptText: 'Tap M picture.',
        promptAudioText: 'Which picture starts with the M sound?',
        promptVisual: 'M',
        options: [
          { id: 'opt-moon', label: 'Moon', visualSymbol: '🌙', audioText: 'Moon' },
          { id: 'opt-sun', label: 'Sun', visualSymbol: '☀️', audioText: 'Sun' },
          { id: 'opt-car', label: 'Car', visualSymbol: '🚗', audioText: 'Car' },
        ],
        correctOptionId: 'opt-moon',
        hintText: 'Moon starts with M.',
        maxRetries: 2,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
  isActive: true,
};

describe('Audio-Required Learner Profiles, Accommodations, and 5-Option Check-In', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        get length() {
          return store.size;
        },
        clear() {
          store.clear();
        },
        getItem(k: string) {
          return store.has(k) ? store.get(k)! : null;
        },
        setItem(k: string, v: string) {
          store.set(k, String(v));
        },
        removeItem(k: string) {
          store.delete(k);
        },
        key(i: number) {
          return Array.from(store.keys())[i] ?? null;
        },
      },
    });
  });

  it('gates session behind Test Audio & confirmation when audioCuesRequired is true, without fake confirmation on failure', () => {
    const speakMock = vi.fn((utterance: SpeechSynthesisUtterance) => {
      // Simulate successful speech playback ending
      utterance.onend?.(new Event('end') as SpeechSynthesisEvent);
    });
    const cancelMock = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: speakMock,
        cancel: cancelMock,
        getVoices: () => [],
      },
    });
    (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance =
      class MockUtterance {
        text: string;
        rate = 1;
        pitch = 1;
        volume = 1;
        lang = '';
        voice = null;
        onend: ((ev: SpeechSynthesisEvent) => void) | null = null;
        onerror: ((ev: SpeechSynthesisErrorEvent) => void) | null = null;
        onboundary: ((ev: SpeechSynthesisEvent) => void) | null = null;
        constructor(t: string) {
          this.text = t;
        }
      };

    render(
      <LearningPlayer
        student={AUDIO_REQUIRED_STUDENT}
        activity={MULTI_CHOICE_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    // Pre-session gate must appear with exact required audio copy
    expect(screen.getByTestId('audio-readiness-gate')).toBeTruthy();
    expect(screen.getByText('Audio is required for this learner.')).toBeTruthy();
    expect(
      screen.getByText(/Check the iPad volume and audio output before starting/i),
    ).toBeTruthy();

    // Audio toggle button must remain locked on
    const audioLockBtn = screen.getByRole('button', {
      name: /Audio: Required/i,
    }) as HTMLButtonElement;
    expect(audioLockBtn.disabled).toBe(true);

    // Confirm button is disabled until Test Audio plays successfully
    const confirmBtn = screen.getByRole('button', {
      name: /Confirm Audio Heard and Start/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Trigger user-initiated Test Audio
    fireEvent.click(screen.getByRole('button', { name: /Test Audio/i }));
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(confirmBtn.disabled).toBe(false);

    // Proceed into card with simplified wording and reduced answer choices (3 -> 2)
    fireEvent.click(confirmBtn);
    expect(screen.getByText('Tap M picture.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Moon/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Sun/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Car/i })).toBeNull();
  });

  it('shows warning and keeps Confirm disabled when TTS playback fails', () => {
    const speakFailMock = vi.fn((utterance: SpeechSynthesisUtterance) => {
      utterance.onerror?.({ error: 'audio-busy' } as SpeechSynthesisErrorEvent);
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { speak: speakFailMock, cancel: vi.fn(), getVoices: () => [] },
    });

    render(
      <LearningPlayer
        student={AUDIO_REQUIRED_STUDENT}
        activity={MULTI_CHOICE_ACTIVITY}
        difficulty="EASY"
        onExit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Test Audio/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Audio playback could not finish/i);
    const confirmBtn = screen.getByRole('button', {
      name: /Confirm Audio Heard and Start/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Start with Visual Text Fallback/i })).toBeTruthy();
  });

  it('renders all 5 mood options plus Skip in RewardCelebrationModal', () => {
    const onClose = vi.fn();
    const celebration = feedbackService.processCompletionOptimistically(AUDIO_REQUIRED_STUDENT.id, {
      attemptInput: {
        clientId: 'client-5mood-1',
        studentId: AUDIO_REQUIRED_STUDENT.id,
        activityId: MULTI_CHOICE_ACTIVITY.id,
        difficulty: 'EASY',
        status: 'COMPLETED',
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        responses: [],
      },
      summary: { accuracy: 100, retries: 0 },
      queuedOffline: true,
    })!;

    render(
      <RewardCelebrationModal
        student={AUDIO_REQUIRED_STUDENT}
        celebration={celebration}
        onOpenStickerBook={vi.fn()}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Next: Check-In/i }));
    expect(screen.getByRole('button', { name: /Happy/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Calm/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tired/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Frustrated/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Need a break/i })).toBeTruthy();

    // Skipping closes without blocking
    fireEvent.click(screen.getByRole('button', { name: /^Skip$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(feedbackService.getLatestMood(AUDIO_REQUIRED_STUDENT.id)).toBeNull();
  });

  it('displays Audio Required badge and prevents muting audio preferences in StudentManagementPanel', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/students')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: [AUDIO_REQUIRED_STUDENT] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="ADMIN" />);

    await waitFor(() => {
      expect(screen.getAllByText('Audio Required').length).toBeGreaterThanOrEqual(1);
    });

    const audioPromptSwitch = screen.getByRole('button', {
      name: 'Audio Prompts',
    }) as HTMLButtonElement;
    expect(audioPromptSwitch.disabled).toBe(true);

    const zeroVolBtn = screen.getAllByRole('button', { name: '0%' })[0] as HTMLButtonElement;
    expect(zeroVolBtn.disabled).toBe(true);

    // Edit modal contains the explicit Audio cues required toggle and description
    fireEvent.click(
      screen.getByRole('button', { name: `Edit ${AUDIO_REQUIRED_STUDENT.displayName}` }),
    );
    expect(screen.getByRole('switch', { name: 'Audio cues required' })).toBeTruthy();
    expect(
      screen.getByText('This learner relies on spoken instructions during activities.'),
    ).toBeTruthy();
  });
});
