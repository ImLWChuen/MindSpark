import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Activity, type Student } from '@shared/models/index.js';
import { assignmentService } from '@service/assignment_service/index.js';
import {
  clearAllPausedSessionCheckpoints,
  learningEngineService,
} from '@service/learning_engine/index.js';
import { ActivityPreviewDialog } from '@ui/educator_dashboard/ActivityPreviewDialog.js';
import { AssignActivityModal } from '@ui/educator_dashboard/AssignActivityModal.js';
import { LearningPlayer } from '@ui/learning_player/index.js';
import { HowToPlayTutorial } from '@ui/learning_player/HowToPlayTutorial.js';
import * as audioPrompt from '@ui/learning_player/audioPrompt.js';
import { OptionArtwork } from '@ui/learning_player/artwork/index.js';
import { LESSON_BY_CODE, LESSON_BY_TYPE } from '@ui/learning_player/howToPlayLessons.js';
import { resolveHowToPlayScript } from '@ui/learning_player/howToPlayScript.js';
import { PREDEFINED_ACTIVITIES } from '../../server/src/data/database_adapter/predefined/predefinedActivities.js';

const STUDENT: Student = {
  id: 'stu-tutorial',
  displayName: 'Aiman',
  ageGroup: '7-9',
  avatarColor: '#2563EB',
  isActive: true,
  preferences: { ...DEFAULT_PREFERENCES, audioEnabled: false },
  assignedEducators: ['edu-1'],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const ACTIVITY: Activity = {
  id: 'act-lit-1',
  code: 'LIT-01',
  title: 'Letter & Picture Match',
  description: 'Match pictures to starting letters.',
  type: 'LITERACY',
  supportedDifficulties: ['EASY'],
  estimatedMinutes: 5,
  isActive: true,
  questionsByDifficulty: {
    EASY: [
      {
        id: 'q-1',
        promptText: 'Which picture starts with A?',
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

const COUNTING = { code: 'NUM-01', type: 'NUMERACY', title: 'Counting Objects' } as const;

const step = () => screen.getByTestId('how-to-play-tutorial').getAttribute('data-step');
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('How-to-play tutorial', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAllPausedSessionCheckpoints();
  });
  afterEach(() => vi.useRealTimers());

  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const shot = () => screen.getByTestId('how-to-play-tutorial').getAttribute('data-shot');
  const playToTheTry = () => {
    for (let i = 0; i < 60 && step() === 'WATCH'; i += 1) wait(1000);
    expect(step()).toBe('TRY');
  };

  it('plays like a video, waits for the learner to try, then starts the activity', () => {
    vi.useFakeTimers();
    const onFinish = vi.fn();
    render(<HowToPlayTutorial activity={COUNTING} audioEnabled={false} onFinish={onFinish} />);

    const seen: Array<string | null> = [];
    for (let i = 0; i < 60 && step() === 'WATCH'; i += 1) {
      if (seen[seen.length - 1] !== shot()) seen.push(shot());
      wait(500);
    }
    expect(seen).toEqual(['intro', 'ask', 'count-1', 'count-2', 'tap', 'yes']);

    // The learner's own turn is never skipped, however long they take
    wait(120_000);
    expect(step()).toBe('TRY');
    click('5');
    expect(step()).toBe('TRY');
    expect(screen.getByText('Good try! Tap the glowing one.')).toBeTruthy();
    expect(screen.getByRole('button', { name: '3' }).className).toContain('lp-tutorial-glow');
    click('3');

    expect(step()).toBe('READY');
    expect(onFinish).not.toHaveBeenCalled();
    wait(6000);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('can be paused, played and watched again', () => {
    vi.useFakeTimers();
    render(<HowToPlayTutorial activity={ACTIVITY} audioEnabled={false} onFinish={vi.fn()} />);
    click('Pause');
    wait(60_000);
    expect(shot()).toBe('intro');
    fireEvent.click(screen.getAllByRole('button', { name: 'Play' })[0]);
    playToTheTry();
    click('Watch again');
    expect(shot()).toBe('intro');
  });

  it('gives extra time on teaching moments to learners who need it', () => {
    vi.useFakeTimers();
    render(
      <HowToPlayTutorial
        activity={{ code: 'MY-SET', type: 'VISUAL_MATCHING', title: 'My set' }}
        audioEnabled={false}
        extraTimeMs={20_000}
        onFinish={vi.fn()}
      />,
    );
    wait(6000);
    expect(shot()).toBe('ask');
    wait(18_000);
    expect(shot()).toBe('ask');
    wait(10_000);
    expect(shot()).toBe('think');
  });

  it('does not move on until the narration has finished', () => {
    vi.useFakeTimers();
    let endSpeech: (() => void) | undefined;
    vi.spyOn(audioPrompt, 'speakPrompt').mockImplementation((_text, _on, _interrupt, options) => {
      endSpeech = options?.onEnd;
      return { started: true };
    });
    render(<HowToPlayTutorial activity={COUNTING} audioEnabled onFinish={vi.fn()} />);
    wait(9000);
    expect(shot()).toBe('intro');
    act(() => endSpeech?.());
    wait(500);
    expect(shot()).toBe('ask');
    // A browser that never reports the end of speech must not leave the learner stuck
    wait(12_000);
    expect(shot()).toBe('count-1');
  });

  it('pops up over question 1 only when the assignment asks for it, and can be reopened', () => {
    vi.spyOn(learningEngineService, 'startSession').mockResolvedValue({
      id: 'sess-1',
      studentId: STUDENT.id,
      educatorId: 'edu-1',
      deviceId: 'test-device',
      startedAt: '2026-12-01T00:00:00.000Z',
    });
    const submit = vi.spyOn(learningEngineService, 'submitAttempt');
    const player = (showTutorial: boolean) => (
      <LearningPlayer
        student={STUDENT}
        activity={ACTIVITY}
        difficulty="EASY"
        showTutorial={showTutorial}
        onExit={vi.fn()}
      />
    );

    const shown = render(player(true));
    expect(step()).toBe('WATCH');
    expect(screen.getByRole('dialog', { name: 'How to play' })).toBeTruthy();
    // The real question behind the pop-up cannot be answered yet
    const appleBehind = screen.getByRole('button', { name: /apple/i }) as HTMLButtonElement;
    expect(appleBehind.disabled).toBe(true);
    click('Skip');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByRole('button', { name: /apple/i }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.getByText('Which picture starts with A?')).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    shown.unmount();
    clearAllPausedSessionCheckpoints();

    render(player(false));
    expect(screen.queryByTestId('how-to-play-tutorial')).toBeNull();
    expect(screen.getByText('Which picture starts with A?')).toBeTruthy();
    click(/how to play/i);
    expect(step()).toBe('WATCH');
  });

  it.each([
    ['shows the tutorial by default', false, true],
    ['sends the skip choice', true, false],
  ])('assign dialog %s', async (_name, skip, expected) => {
    const assign = vi.spyOn(assignmentService, 'assignActivity').mockResolvedValue({} as never);
    render(
      <AssignActivityModal
        students={[STUDENT]}
        activities={[ACTIVITY]}
        onClose={vi.fn()}
        onAssigned={vi.fn()}
        onGoToLearners={vi.fn()}
      />,
    );
    if (skip) fireEvent.click(screen.getByRole('radio', { name: /skip tutorial/i }));
    fireEvent.click(screen.getByRole('button', { name: /^assign/i }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith(expect.objectContaining({ showTutorial: expected })),
    );
  });

  it('activity preview marks the answer and opens the tutorial on top', () => {
    const onClose = vi.fn();
    render(
      <ActivityPreviewDialog
        activity={ACTIVITY}
        initialDifficulty="EASY"
        onClose={onClose}
        onAssign={vi.fn()}
      />,
    );
    expect(screen.getByText('Answer').closest('li')?.textContent).toContain('Apple');
    click('Watch tutorial');
    expect(step()).toBe('WATCH');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('how-to-play-tutorial')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has a tutorial of its own for every built-in activity', () => {
    const codes = PREDEFINED_ACTIVITIES.map((activity) => activity.code);
    expect(Object.keys(LESSON_BY_CODE).sort()).toEqual([...codes].sort());
    const prompts = codes.map((code) => LESSON_BY_CODE[code].ask.en);
    expect(new Set(prompts).size).toBe(codes.length);
    // Sets educators add themselves have no lesson of their own, so they follow the type
    expect(resolveHowToPlayScript({ code: 'MY-SET', type: 'NUMERACY' }).watch).toBe(
      LESSON_BY_TYPE.NUMERACY.watch,
    );
  });

  it.each(PREDEFINED_ACTIVITIES.map((activity) => [activity.code, activity] as const))(
    '%s tutorial never uses a question from the activity itself',
    (code, activity) => {
      const real = Object.values(activity.questionsByDifficulty).flatMap((questions) =>
        (questions ?? []).map((q) => q.promptText.toLowerCase()),
      );
      const { watch, tryIt } = LESSON_BY_CODE[code];
      for (const demo of [watch, tryIt]) {
        expect(real).not.toContain(demo.prompt.en.toLowerCase());
        expect(demo.options[0].label.en).not.toBe(demo.options[1].label.en);
      }
    },
  );

  it('never leaves an answer card without a picture', () => {
    const { container } = render(<OptionArtwork visualSymbol="🛸" label="Mystery" size={80} />);
    expect(container.textContent?.includes('🛸') || container.querySelector('svg')).toBeTruthy();
  });
});
