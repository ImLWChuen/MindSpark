import { act, fireEvent, render, screen } from '@testing-library/react';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Activity, type Student } from '@shared/models/index.js';
import { DEFAULT_EDUCATOR_PRAISE } from '@service/feedback_service/index.js';
import {
  clearAllPausedSessionCheckpoints,
  learningEngineService,
} from '@service/learning_engine/index.js';
import { LearningPlayer } from '@ui/learning_player/index.js';
import {
  buildClipWordTimeline,
  resolveTimelineCharIndex,
  selectPreferredVoice,
} from '@ui/learning_player/audioPrompt.js';
import { classifyPingQuality } from '@ui/learner_home/LivePingBadge.js';
import { createShuffleBag, PRAISE_LINES } from '@ui/learning_player/voice/praiseLines.js';
import { voiceKey } from '@ui/learning_player/voice/voiceKey.js';
import { listVoiceLines } from '@ui/learning_player/voice/voiceLines.js';
import { VOICE_CLIP_KEYS } from '@ui/learning_player/voice/voiceManifest.js';
import { PREDEFINED_ACTIVITIES } from '../../server/src/data/database_adapter/predefined/predefinedActivities.js';

const STUDENT: Student = {
  id: 'stu-praise',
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
  id: 'act-praise',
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
        options: [
          { id: 'opt-apple', label: 'Apple', visualSymbol: '🍎' },
          { id: 'opt-ball', label: 'Ball', visualSymbol: '⚽' },
        ],
        correctOptionId: 'opt-apple',
        maxRetries: 2,
      },
    ],
    MEDIUM: [],
    HARD: [],
  },
};

const voice = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;

describe('Recorded voice', () => {
  it('has a recording for every fixed line a learner can hear', () => {
    const lines = listVoiceLines(PREDEFINED_ACTIVITIES);
    // If this fails, re-run scripts/generate-voice.mts (see the notes at the top of that file)
    expect(lines.filter((line) => !VOICE_CLIP_KEYS.has(voiceKey(line)))).toEqual([]);
    expect(lines).toContain(DEFAULT_EDUCATOR_PRAISE);
    expect(new Set(lines.map(voiceKey)).size).toBe(
      new Set(lines.map((line) => line.toLowerCase())).size,
    );

    const dir = path.resolve(__dirname, '../public/voice/en');
    expect(existsSync(dir)).toBe(true);
    expect(new Set(readdirSync(dir).map((f) => f.replace('.mp3', '')))).toEqual(VOICE_CLIP_KEYS);
  });

  it('prefers a natural browser voice over the robotic default when there is no recording', () => {
    const voices = [
      voice('Microsoft David Desktop', 'en-US'),
      voice('Google US English', 'en-US'),
      voice('Microsoft Aria Online (Natural)', 'en-US'),
      voice('Google Bahasa Indonesia', 'id-ID'),
    ];
    expect(selectPreferredVoice(voices, 'en-MY')?.name).toContain('Natural');
    expect(selectPreferredVoice(voices, 'ms-MY')?.name).toBe('Google Bahasa Indonesia');
    expect(selectPreferredVoice(voices.slice(0, 1), 'en-MY')?.name).toContain('David');
  });

  it('weights clip word highlights by syllables, alphanumeric expansions, and punctuation pauses without highlighting dashes', () => {
    const line =
      'Board shows: "Rapid Bus T601 - Komtar - Platform 3 - 5 min". Where should you wait?';
    const timeline = buildClipWordTimeline(line);

    // Bare "-" separators are pauses, never highlighted as words
    expect(timeline.some((entry) => entry.word === '-')).toBe(false);

    const bus = timeline.find((entry) => entry.word === 'Bus');
    const code = timeline.find((entry) => entry.word === 'T601');
    const shows = timeline.find((entry) => entry.word === 'shows:');
    const board = timeline.find((entry) => entry.word === 'Board');
    expect(bus && code && shows && board).toBeTruthy();

    // T601 ("T six zero one") + dash pause gets substantially more time than "Bus"
    expect(code!.endFrac - code!.startFrac).toBeGreaterThan((bus!.endFrac - bus!.startFrac) * 2);
    // "shows:" holds longer than "Board" because of the colon pause
    expect(shows!.endFrac - shows!.startFrac).toBeGreaterThan(board!.endFrac - board!.startFrac);

    // Lead-in silence (< 20ms) returns null, mid-clip resolves cleanly inside the sentence
    expect(resolveTimelineCharIndex(timeline, 0.01, 5.0)).toBeNull();
    const nearStart = resolveTimelineCharIndex(timeline, 0.06, 5.0);
    expect(nearStart?.charIndex).toBe(0);
    const nearEnd = resolveTimelineCharIndex(timeline, 4.85, 5.0);
    expect(nearEnd?.charIndex).toBe(line.lastIndexOf('wait?'));
  });

  it('classifies live ping latency into green (good), yellow (fair), and red (laggy)', () => {
    expect(classifyPingQuality(45, false)).toBe('good');
    expect(classifyPingQuality(150, false)).toBe('good');
    expect(classifyPingQuality(240, false)).toBe('fair');
    expect(classifyPingQuality(350, false)).toBe('fair');
    expect(classifyPingQuality(480, false)).toBe('laggy');
    expect(classifyPingQuality(null, true)).toBe('laggy');
    expect(classifyPingQuality(null, false)).toBe('measuring');
  });
});

describe('Praise after a correct answer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearAllPausedSessionCheckpoints();
    vi.spyOn(learningEngineService, 'startSession').mockRejectedValue(new Error('offline'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const play = (student: Student) =>
    render(
      <LearningPlayer student={student} activity={ACTIVITY} difficulty="EASY" onExit={vi.fn()} />,
    );

  it('shuffles through every line and never repeats one back to back', () => {
    const next = createShuffleBag(PRAISE_LINES.en);
    const dealt = Array.from({ length: PRAISE_LINES.en.length * 20 }, next);
    expect(new Set(dealt.slice(0, PRAISE_LINES.en.length)).size).toBe(PRAISE_LINES.en.length);
    expect(dealt.some((line, i) => line === dealt[i - 1])).toBe(false);
  });

  it('pops up a cartoon for a correct answer only, then leaves by itself', () => {
    play(STUDENT);
    fireEvent.click(screen.getByRole('button', { name: /ball/i }));
    expect(screen.queryByTestId('praise-popup')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    const popup = screen.getByTestId('praise-popup');
    expect(PRAISE_LINES.en).toContain(popup.textContent);
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByTestId('praise-popup')).toBeNull();
    expect(screen.getByRole('button', { name: /finish activity/i })).toBeTruthy();
  });

  it('stays away when the educator has turned rewards off', () => {
    play({ ...STUDENT, preferences: { ...STUDENT.preferences, rewardsEnabled: false } });
    fireEvent.click(screen.getByRole('button', { name: /apple/i }));
    expect(screen.queryByTestId('praise-popup')).toBeNull();
  });
});
