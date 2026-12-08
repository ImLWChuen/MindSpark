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
import { clearPendingNotes } from '../src/data/sync_queue/index.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import { DeviceSyncPanel } from '../src/ui/progress_reports/DeviceSyncPanel.js';
import { ProgressReportsPanel } from '../src/ui/progress_reports/ProgressReportsPanel.js';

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
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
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
  });
  tokenStorage.clear();
  clearPendingNotes();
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
    expect(a).toEqual({ synced: 1, rejected: 0, remaining: 0 });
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
      return { synced: 1, rejected: 0, remaining: 0 };
    });

    const result = await progressService.syncNow();

    expect(order).toEqual(['attempts', 'notes']);
    expect(result).toEqual({
      syncedAttempts: 2,
      syncedNotes: 1,
      rejectedNotes: 0,
      remaining: 0,
    });
  });

  it('partitions queued notes by educator and retains them on 401 auth expiration', async () => {
    const eduA = {
      id: 'edu-a',
      username: 'edu_a',
      email: 'a@ppdk.usm.my',
      fullName: 'Educator A',
      role: 'EDUCATOR' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const eduB = { ...eduA, id: 'edu-b', username: 'edu_b', email: 'b@ppdk.usm.my' };

    tokenStorage.setSession('tok-a', '', eduA);
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const queued = await progressService.addNote({
      attemptId: 'att-partition-1',
      studentId: 'stu-1',
      assistanceLevel: 'VERBAL_PROMPT',
      text: 'Note from Educator A',
    });
    expect(queued.status).toBe('queued');
    expect(progressService.getPendingNotes()).toHaveLength(1);

    // Educator B signs in on the same device: must NOT see or sync Educator A's note
    tokenStorage.setSession('tok-b', '', eduB);
    expect(progressService.getPendingNotes()).toHaveLength(0);
    const flushB = await progressService.flushPendingNotes();
    expect(flushB).toEqual({ synced: 0, rejected: 0, remaining: 0 });

    // Educator A signs back in; 401 must retain the note rather than dropping it
    tokenStorage.setSession('tok-a', '', eduA);
    expect(progressService.getPendingNotes()).toHaveLength(1);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const flushAuthErr = await progressService.flushPendingNotes();
    expect(flushAuthErr).toEqual({ synced: 0, rejected: 0, remaining: 1 });
    expect(progressService.getPendingNotes()).toHaveLength(1);
  });

  it('uses memory fallback when localStorage.setItem fails', async () => {
    const eduA = {
      id: 'edu-mem',
      username: 'edu_mem',
      email: 'mem@ppdk.usm.my',
      fullName: 'Educator Mem',
      role: 'EDUCATOR' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tokenStorage.setSession('tok-mem', '', eduA);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const origLocalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => '[]',
        setItem: () => {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        },
        removeItem: () => {},
      },
    });

    try {
      const queued = await progressService.addNote({
        attemptId: 'att-mem-1',
        studentId: 'stu-1',
        assistanceLevel: 'INDEPENDENT',
        text: 'Stored in memory fallback',
      });
      expect(queued.status).toBe('queued');
      expect(progressService.getPendingNotes().some((n) => n.attemptId === 'att-mem-1')).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: origLocalStorage,
      });
    }
  });
});

describe('Module 5 — ProgressReportsPanel stale response guard', () => {
  it('ignores a slow 30d overview response after a faster 7d response resolves', async () => {
    const edu = {
      id: 'edu-panel',
      username: 'edu_panel',
      email: 'panel@ppdk.usm.my',
      fullName: 'Educator Panel',
      role: 'EDUCATOR' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tokenStorage.setSession('tok-panel', '', edu);

    let resolve30d!: (res: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('range=30d')) {
        return new Promise<Response>((resolve) => {
          resolve30d = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            range: '7d',
            periodStart: new Date().toISOString(),
            periodEnd: new Date().toISOString(),
            learners: [
              {
                studentId: 'stu-7d',
                displayName: 'Seven Day Learner',
                avatarColor: '#2563EB',
                totalAttempts: 1,
                completedAttempts: 1,
                incompleteAttempts: 0,
                averageAccuracy: 95,
                totalNotes: 0,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<ProgressReportsPanel user={edu} />);

    // Switch quickly to 7 days before 30d resolves
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(await screen.findByText('Seven Day Learner')).toBeTruthy();

    // Now the stale 30d request resolves; it must NOT replace the 7d data
    resolve30d(
      new Response(
        JSON.stringify({
          range: '30d',
          periodStart: new Date().toISOString(),
          periodEnd: new Date().toISOString(),
          learners: [
            {
              studentId: 'stu-30d',
              displayName: 'Stale Thirty Day Learner',
              avatarColor: '#0D9488',
              totalAttempts: 5,
              completedAttempts: 5,
              incompleteAttempts: 0,
              averageAccuracy: 50,
              totalNotes: 0,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await waitFor(() => {
      expect(screen.getByText('Seven Day Learner')).toBeTruthy();
      expect(screen.queryByText('Stale Thirty Day Learner')).toBeNull();
    });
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
