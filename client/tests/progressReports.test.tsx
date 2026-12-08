import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SubmitAttemptInput } from '../src/shared/models/index.js';
import { progressService } from '../src/service/progress_service/index.js';
import {
  clearOfflineAttemptQueue,
  enqueueOfflineAttempt,
  learningEngineService,
} from '../src/service/learning_engine/index.js';
import { composeNoteText } from '../src/ui/progress_reports/index.js';
import { DeviceSyncPanel } from '../src/ui/progress_reports/DeviceSyncPanel.js';

function attempt(overrides: Partial<SubmitAttemptInput> = {}): SubmitAttemptInput {
  return {
    clientId: crypto.randomUUID(),
    studentId: 'stu-1',
    activityId: 'act-1',
    difficulty: 'EASY',
    status: 'COMPLETED',
    responses: [
      {
        questionId: 'q1',
        selectedOptionId: 'a',
        isCorrect: true,
        retryCount: 0,
        responseTimeMs: 900,
        answeredAt: '2026-12-08T09:00:00.000Z',
      },
      {
        questionId: 'q2',
        selectedOptionId: 'b',
        isCorrect: false,
        retryCount: 1,
        responseTimeMs: 1200,
        answeredAt: '2026-12-08T09:01:00.000Z',
      },
    ],
    startedAt: '2026-12-08T08:59:00.000Z',
    completedAt: '2026-12-08T09:01:30.000Z',
    ...overrides,
  };
}

function noteResponse(): Response {
  return new Response(
    JSON.stringify({
      note: {
        id: 'note-1',
        attemptId: 'att-1',
        studentId: 'stu-1',
        educatorId: 'edu-1',
        assistanceLevel: 'VERBAL_PROMPT',
        text: 'ok',
        createdAt: '2026-12-08T09:05:00.000Z',
      },
    }),
    { status: 201, headers: { 'Content-Type': 'application/json' } },
  );
}

beforeEach(() => {
  localStorage.clear();
  clearOfflineAttemptQueue();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Module 5 — progress service offline behaviour', () => {
  it('composes circumstance tags and the free-text note into one observation', () => {
    expect(composeNoteText(['Tired', 'Schedule change'], ' Needed hand-over-hand. ')).toBe(
      'Context: Tired, Schedule change. Needed hand-over-hand.',
    );
    expect(composeNoteText([], '  ')).toBe('');
  });

  it('keeps an observation on the device when the network is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await progressService.addNote({
      attemptId: 'att-1',
      studentId: 'stu-1',
      assistanceLevel: 'PHYSICAL_GUIDANCE',
      text: 'Context: Tired.',
    });

    expect(result.status).toBe('queued');
    expect(progressService.getDeviceSyncStatus('stu-1').notes).toHaveLength(1);
    expect(progressService.getDeviceSyncStatus('someone-else').notes).toHaveLength(0);
  });

  it('posts each queued observation exactly once even when syncs overlap', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await progressService.addNote({
      attemptId: 'att-1',
      studentId: 'stu-1',
      assistanceLevel: 'VERBAL_PROMPT',
      text: 'ok',
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => noteResponse());
    const [a, b] = await Promise.all([
      progressService.flushPendingNotes(),
      progressService.flushPendingNotes(),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ synced: 1, remaining: 0 });
    expect(b).toEqual(a);
    expect(progressService.getPendingNotes()).toHaveLength(0);
  });

  it('reports finished activities waiting on this device, per learner, with provisional scores', () => {
    enqueueOfflineAttempt(attempt());
    enqueueOfflineAttempt(attempt({ studentId: 'stu-2', status: 'INCOMPLETE' }));

    const mine = progressService.getDeviceSyncStatus('stu-1');
    expect(mine.attempts).toHaveLength(1);
    expect(mine.attempts[0]).toMatchObject({
      studentId: 'stu-1',
      status: 'COMPLETED',
      answeredCount: 2,
      correctCount: 1,
    });
    expect(progressService.getDeviceSyncStatus().attempts).toHaveLength(2);
  });

  it('manual "sync now" flushes queued attempts before queued observations', async () => {
    const order: string[] = [];
    vi.spyOn(learningEngineService, 'flushOfflineAttempts').mockImplementation(async () => {
      order.push('attempts');
      return { synced: 2, remaining: 0 };
    });
    vi.spyOn(progressService, 'flushPendingNotes').mockImplementation(async () => {
      order.push('notes');
      return { synced: 1, remaining: 0 };
    });

    const result = await progressService.syncNow();

    expect(order).toEqual(['attempts', 'notes']);
    expect(result).toEqual({ syncedAttempts: 2, syncedNotes: 1, remaining: 0 });
  });
});

describe('Module 5 — DeviceSyncPanel', () => {
  it('renders nothing when the device has nothing waiting', () => {
    const { container } = render(
      <DeviceSyncPanel status={{ attempts: [], notes: [] }} onSyncNow={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows waiting results and confirms once a manual sync succeeds', async () => {
    const onSyncNow = vi
      .fn()
      .mockResolvedValue({ syncedAttempts: 1, syncedNotes: 0, remaining: 0 });
    const status = progressService.getDeviceSyncStatus();
    enqueueOfflineAttempt(attempt());
    const withAttempt = progressService.getDeviceSyncStatus();
    expect(status.attempts).toHaveLength(0);

    render(
      <DeviceSyncPanel
        status={withAttempt}
        activityTitle={() => 'Letter & Picture Match'}
        onSyncNow={onSyncNow}
      />,
    );

    expect(
      screen.getByRole('heading', { name: /1 activity saved on this device · Waiting to sync/ }),
    ).toBeTruthy();
    expect(screen.getByText('Letter & Picture Match')).toBeTruthy();
    expect(screen.getByText(/1 of 2 answered correctly \(provisional\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() => expect(onSyncNow).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Synced\. Everything on this device is saved/)).toBeTruthy();
  });

  it('tells the educator results stay on the device when still offline', async () => {
    enqueueOfflineAttempt(attempt());
    const onSyncNow = vi
      .fn()
      .mockResolvedValue({ syncedAttempts: 0, syncedNotes: 0, remaining: 1 });
    render(
      <DeviceSyncPanel status={progressService.getDeviceSyncStatus()} onSyncNow={onSyncNow} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText(/Still offline\. Results stay on this device/)).toBeTruthy();
  });
});
