import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, Assignment } from '../src/shared/models/index.js';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import { ActivitiesCatalogPanel } from '../src/ui/educator_dashboard/ActivitiesCatalogPanel.js';

const MOCK_ACTIVITIES: Activity[] = [
  {
    id: 'act-1',
    code: 'LIT-01',
    title: 'Letter & Picture Match',
    description: 'Match everyday objects and animals to their starting letter.',
    type: 'LITERACY',
    supportedDifficulties: ['EASY', 'MEDIUM'],
    estimatedMinutes: 5,
    questionsByDifficulty: {
      EASY: [
        {
          id: 'q1',
          promptText: 'Which starts with A?',
          promptAudioText: 'Which starts with A?',
          options: [
            { id: 'a', label: 'Apple', audioText: 'Apple' },
            { id: 'b', label: 'Ball', audioText: 'Ball' },
          ],
          correctOptionId: 'a',
          maxRetries: 2,
        },
      ],
      MEDIUM: [],
      HARD: [],
    },
    isActive: true,
  },
  {
    id: 'act-2',
    code: 'NUM-01',
    title: 'Counting Objects',
    description: 'Count clear visual items and tap the matching number.',
    type: 'NUMERACY',
    supportedDifficulties: ['EASY', 'HARD'],
    estimatedMinutes: 5,
    questionsByDifficulty: { EASY: [], MEDIUM: [], HARD: [] },
    isActive: true,
  },
];

const MOCK_STUDENTS: Student[] = [
  {
    id: 'stu-1',
    displayName: 'Aiman',
    ageGroup: '7-9',
    avatarColor: '#4285F4',
    isActive: true,
    preferences: { ...DEFAULT_PREFERENCES },
    assignedEducators: ['edu-1'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const MOCK_QUEUE: Assignment[] = [
  {
    id: 'asg-1',
    studentId: 'stu-1',
    activityId: 'act-1',
    assignedByEducatorId: 'edu-1',
    difficulty: 'EASY',
    status: 'PENDING',
    queueOrder: 1,
    assignedAt: '2026-12-03T08:00:00.000Z',
  },
  {
    id: 'asg-2',
    studentId: 'stu-1',
    activityId: 'act-2',
    assignedByEducatorId: 'edu-1',
    difficulty: 'EASY',
    status: 'PENDING',
    queueOrder: 2,
    assignedAt: '2026-12-03T08:30:00.000Z',
  },
];

describe('ActivitiesCatalogPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders cover images, custom accessible dropdown filters, preview modal, and queue reorder/remove controls', async () => {
    const onAssign = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/assignments/student/stu-1') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ assignments: MOCK_QUEUE }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/reorder') && init?.method === 'PATCH') {
        return Promise.resolve(
          new Response(JSON.stringify({ assignments: [MOCK_QUEUE[1], MOCK_QUEUE[0]] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/assignments/asg-2') && init?.method === 'DELETE') {
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(
      <ActivitiesCatalogPanel
        activities={MOCK_ACTIVITIES}
        students={MOCK_STUDENTS}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onAssignActivity={onAssign}
      />,
    );

    // Cover images rendered for every activity
    expect(screen.getByRole('img', { name: 'Letter & Picture Match picture' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Counting Objects picture' })).toBeTruthy();

    // Wait for queue to load and verify disabled boundaries on up/down buttons
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Move Letter & Picture Match up' })).toBeTruthy();
    });
    expect(
      (screen.getByRole('button', { name: 'Move Letter & Picture Match up' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Move Counting Objects down' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    // Open unified filter menu and filter by category
    fireEvent.click(screen.getByRole('button', { name: 'Filter activities' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter by category' }));
    fireEvent.click(screen.getByRole('option', { name: 'Numeracy' }));
    expect(screen.getByText('1 of 2 activities shown')).toBeTruthy();

    // Reset filters and open Preview modal
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter activities' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview' })[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);

    // Open Add Question Set modal
    fireEvent.click(screen.getByRole('button', { name: 'Add Question Set' }));
    expect(screen.getByRole('heading', { name: 'Add Question Set' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Reorder queue and remove item
    fireEvent.click(screen.getByRole('button', { name: 'Move Counting Objects up' }));
    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: 'Move Counting Objects up' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    fireEvent.click(removeButtons[removeButtons.length - 1]);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Remove' }).length).toBe(1);
    });
  });

  it('displays question counts for slim summary activities and hydrates full questions on Preview', async () => {
    const slimActivity: Activity = {
      ...MOCK_ACTIVITIES[0],
      questionsByDifficulty: { EASY: [], MEDIUM: [], HARD: [] },
      questionCountsByDifficulty: { EASY: 1, MEDIUM: 0, HARD: 0 },
      isSummary: true,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/activities/act-1')) {
        return Promise.resolve(
          new Response(JSON.stringify({ activity: MOCK_ACTIVITIES[0] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ assignments: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(
      <ActivitiesCatalogPanel
        activities={[slimActivity]}
        students={[]}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onAssignActivity={vi.fn()}
      />,
    );

    // Question count chip displays count from slim projection without loading questions yet
    expect(screen.getByText('Easy (1 Q)')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('/activities/act-1'),
      expect.anything(),
    );

    // Clicking Preview hydrates full questions from GET /api/activities/:id
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText('Which starts with A?')).toBeTruthy();
  });
});
