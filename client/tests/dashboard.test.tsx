import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import type { DashboardSummaryResponse } from '../src/shared/types/dashboard.types.js';

const EDUCATOR_USER = {
  id: 'edu-1',
  username: 'cikgu_amina',
  email: 'amina@ppdk.usm.my',
  fullName: 'Cikgu Amina Binti Razak',
  role: 'EDUCATOR' as const,
  approvalStatus: 'APPROVED' as const,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function makeEmptyDashboard(): DashboardSummaryResponse {
  return {
    students: [],
    activities: [
      {
        id: 'act-1',
        code: 'LIT-01',
        title: 'Letter & Picture Match with Extended Visual Support',
        description: 'Match objects to starting letters.',
        type: 'LITERACY',
        supportedDifficulties: ['EASY', 'MEDIUM'],
        estimatedMinutes: 5,
        questionsByDifficulty: { EASY: [], MEDIUM: [], HARD: [] },
        isActive: true,
      },
    ],
    weeklySummary: {
      completedActivitiesCount: 0,
      activeLearnersCount: 0,
      periodStart: '2026-11-27',
      periodEnd: '2026-12-03',
    },
    dailySessions: {
      startDate: '2026-11-27',
      endDate: '2026-12-03',
      totalCompleted: 0,
      days: [
        { date: '2026-11-27', dayLabel: 'Fri', fullDateLabel: '27 Nov', completedCount: 0 },
        { date: '2026-11-28', dayLabel: 'Sat', fullDateLabel: '28 Nov', completedCount: 0 },
        { date: '2026-11-29', dayLabel: 'Sun', fullDateLabel: '29 Nov', completedCount: 0 },
        { date: '2026-11-30', dayLabel: 'Mon', fullDateLabel: '30 Nov', completedCount: 0 },
        { date: '2026-12-01', dayLabel: 'Tue', fullDateLabel: '1 Dec', completedCount: 0 },
        { date: '2026-12-02', dayLabel: 'Wed', fullDateLabel: '2 Dec', completedCount: 0 },
        { date: '2026-12-03', dayLabel: 'Thu', fullDateLabel: '3 Dec', completedCount: 0 },
      ],
    },
    recentActivity: [],
    assignments: [],
  };
}

function makePopulatedDashboard(): DashboardSummaryResponse {
  const base = makeEmptyDashboard();
  return {
    ...base,
    students: [
      {
        id: 'stu-1',
        displayName: 'Muhammad Aiman Hakim Bin Zulkifli',
        ageGroup: '7-9',
        avatarColor: '#2563EB',
        isActive: true,
        assignedEducators: ['edu-1'],
        preferences: {
          audioEnabled: true,
          animationEnabled: false,
          difficulty: 'EASY',
          rewardsEnabled: true,
          celebrationSoundEnabled: false,
          visualHighContrast: true,
        },
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    weeklySummary: {
      completedActivitiesCount: 2,
      activeLearnersCount: 1,
      periodStart: '2026-11-27',
      periodEnd: '2026-12-03',
    },
    dailySessions: {
      ...base.dailySessions,
      totalCompleted: 2,
      days: base.dailySessions.days.map((d, i) => (i === 5 ? { ...d, completedCount: 2 } : d)),
    },
    recentActivity: [
      {
        id: 'att-1',
        studentId: 'stu-1',
        studentName: 'Muhammad Aiman Hakim Bin Zulkifli',
        studentAvatarColor: '#2563EB',
        activityId: 'act-1',
        activityTitle: 'Letter & Picture Match with Extended Visual Support',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 2,
        totalQuestions: 2,
        occurredAt: '2026-12-02T09:00:00.000Z',
      },
    ],
    assignments: [
      {
        id: 'asg-1',
        studentId: 'stu-1',
        studentName: 'Muhammad Aiman Hakim Bin Zulkifli',
        studentAvatarColor: '#2563EB',
        activityId: 'act-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match with Extended Visual Support',
        activityType: 'LITERACY',
        estimatedMinutes: 5,
        difficulty: 'EASY',
        status: 'PENDING',
        queueOrder: 1,
        assignedAt: '2026-12-03T08:00:00.000Z',
        hasInProgressAttempt: false,
      },
    ],
  };
}

describe('Educator Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
    try {
      window.localStorage?.removeItem?.('ms_classroom_calm_mode');
    } catch {
      // Ignore storage stub differences
    }
    window.location.hash = '';
  });

  it('renders populated dashboard sections, assigns an activity, and refreshes the list', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    const initial = makePopulatedDashboard();
    const updated: DashboardSummaryResponse = {
      ...initial,
      assignments: [
        ...initial.assignments,
        {
          id: 'asg-2',
          studentId: 'stu-1',
          studentName: 'Muhammad Aiman Hakim Bin Zulkifli',
          studentAvatarColor: '#2563EB',
          activityId: 'act-1',
          activityCode: 'LIT-01',
          activityTitle: 'Counting Objects Together',
          activityType: 'NUMERACY',
          estimatedMinutes: 5,
          difficulty: 'EASY',
          status: 'PENDING',
          queueOrder: 2,
          assignedAt: '2026-12-03T08:30:00.000Z',
          hasInProgressAttempt: false,
        },
      ],
    };

    let dashCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        dashCalls += 1;
        return Promise.resolve(
          new Response(JSON.stringify(dashCalls === 1 ? initial : updated), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/assignments') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              assignment: {
                id: 'asg-2',
                studentId: 'stu-1',
                activityId: 'act-1',
                assignedByEducatorId: 'edu-1',
                difficulty: 'EASY',
                status: 'PENDING',
                queueOrder: 2,
                assignedAt: '2026-12-03T08:30:00.000Z',
              },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ students: initial.students }), { status: 200 }),
      );
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('2 activities completed this week')).toBeTruthy();
    });

    // Topbar has search bar only on the left (no Welcome back banner) and single profile button in sidebar bottom
    expect(screen.queryByRole('heading', { name: /Welcome back,/ })).toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Search learners, activities, notes, and reports' }),
    ).toBeTruthy();
    const accountMenuBtn = screen.getByRole('button', {
      name: 'Account menu for Cikgu Amina Binti Razak',
    });
    expect(accountMenuBtn).toBeTruthy();
    expect(document.querySelector('.ms-sidebar-account-menu-btn')).toBeNull();
    fireEvent.click(accountMenuBtn);
    expect(screen.getByRole('menuitem', { name: 'Profile & Settings' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
    fireEvent.click(accountMenuBtn);
    // MindSpark logo renders real HTML Montserrat text (not SVG text <img>) for iPadOS Safari
    const wordmarkText = document.querySelector('.ms-wordmark-text');
    expect(wordmarkText?.textContent).toBe('MindSpark');
    expect(document.querySelector('img[src*="mindspark-logo-wordmark.svg"]')).toBeNull();
    expect(screen.getByText('1 active learner · 1 pending assignment')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Learning sessions' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Recent learner activity' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Assigned activities' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Agenda ·/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Resize widgets/i })).toBeNull();

    // PPDK USM sidebar footer badge must be removed entirely
    expect(document.querySelector('.ms-sidebar-footer')).toBeNull();

    // Pick day 10 directly from the embedded Month Calendar card
    fireEvent.click(screen.getByRole('button', { name: /^10 \(/ }));
    expect(screen.getByRole('heading', { name: /Agenda · 10 / })).toBeTruthy();

    // Filter agenda by learner
    fireEvent.change(screen.getByLabelText('Filter agenda by learner'), {
      target: { value: 'stu-1' },
    });

    // Add a pinned high-importance reminder for the selected day and verify hover preview
    fireEvent.click(screen.getByRole('button', { name: '+ Reminder' }));
    fireEvent.change(screen.getByLabelText('Reminder title'), {
      target: { value: 'Parent call' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'High' }));
    fireEvent.submit(screen.getByLabelText('Reminder title').closest('form')!);
    expect(screen.getByText('Parent call')).toBeTruthy();

    // Hovering day 10 reveals tooltip preview with pinned reminder
    const day10Btn = screen.getByRole('button', { name: /^10 \(/ });
    fireEvent.focus(day10Btn);
    expect(screen.getByRole('tooltip').textContent).toContain('Parent call');
    fireEvent.blur(day10Btn);

    // Inline 1-tap Mood Check-in on Learner Pulse works optimistically
    const moodGroup = screen.getByRole('group', { name: /Mood check-in for/i });
    const calmMoodBtn = moodGroup.querySelector('button')!;
    fireEvent.click(calmMoodBtn);
    expect(calmMoodBtn.getAttribute('aria-pressed')).toBe('true');

    // Classroom Calm toggle pill works
    const calmToggle = screen.getByRole('button', { name: /^Classroom Calm$/i });
    fireEvent.click(calmToggle);
    expect(calmToggle.getAttribute('aria-pressed')).toBe('true');

    // Open Board View overlay and exit cleanly
    fireEvent.click(screen.getAllByRole('button', { name: /Board View/i })[0]);
    expect(screen.getByTestId('board-view-overlay')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Exit Board View/i }));
    expect(screen.queryByTestId('board-view-overlay')).toBeNull();

    // Small arrow collapses the sidebar to icons only cleanly, clicking again expands it
    expect(screen.getByText('Dashboard')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.queryByText('Dashboard')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(screen.getByText('Dashboard')).toBeTruthy();

    // Open Assign activity modal and submit
    fireEvent.click(screen.getAllByRole('button', { name: 'Assign activity' })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();
    fireEvent.submit(dialog.querySelector('form')!);

    await waitFor(() => {
      expect(screen.getAllByText('Counting Objects Together').length).toBeGreaterThan(0);
    });
  });

  it('renders empty state and Select learner control for a new educator', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    const emptyPayload = makeEmptyDashboard();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(emptyPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('No activities assigned yet')).toBeTruthy();
    });
    expect(screen.getByLabelText('Select learner')).toBeTruthy();
  });

  it('shows error state with Retry button when dashboard request fails', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    let dashCallCount = 0;
    const emptyPayload = makeEmptyDashboard();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        dashCallCount += 1;
        if (dashCallCount === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ message: 'Server error' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(emptyPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Unable to load dashboard' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('No activities assigned yet')).toBeTruthy();
    });
  });

  it('renders all learners in scrollable Learner Pulse and all rows in Assigned activities without truncating past 3 or 5 items', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    const base = makePopulatedDashboard();
    const manyStudents = Array.from({ length: 5 }, (_, idx) => ({
      ...base.students[0],
      id: `stu-${idx + 1}`,
      displayName: `Learner ${idx + 1}`,
    }));
    const manyAssignments = Array.from({ length: 7 }, (_, idx) => ({
      id: `asg-${idx + 1}`,
      studentId: manyStudents[idx % 5].id,
      studentName: manyStudents[idx % 5].displayName,
      studentAvatarColor: '#2563EB',
      activityId: 'act-1',
      activityCode: `ACT-0${idx + 1}`,
      activityTitle: `Activity Row ${idx + 1}`,
      estimatedMinutes: 5,
      difficulty: 'EASY' as const,
      status: 'PENDING' as const,
      assignedAt: `2026-12-0${idx + 1}T08:00:00.000Z`,
    }));

    const populatedPayload = {
      ...base,
      students: manyStudents,
      assignments: manyAssignments,
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(populatedPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Learner 5').length).toBeGreaterThanOrEqual(2);
    });
    expect(container.querySelectorAll('.ms-ref-group-list .ms-ref-group-item')).toHaveLength(5);
    expect(container.querySelectorAll('.ms-ref-table-scroll tbody tr')).toHaveLength(7);
    expect(screen.queryByText(/Educators:/i)).toBeNull();
  });

  it('shows Educators counter beside Learners in the profile summary card for ADMIN only', async () => {
    tokenStorage.setSession('tok', 'ref', {
      ...EDUCATOR_USER,
      id: 'admin-1',
      username: 'admin',
      email: 'admin@mindspark.my',
      fullName: 'MindSpark USM Administrator',
      role: 'ADMIN',
    });
    const populated = { ...makePopulatedDashboard(), educatorsCount: 14 };
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(populated), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/educators')) {
        return Promise.resolve(
          new Response(JSON.stringify({ educators: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/students')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: populated.students }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dashboard' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));

    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Educator overview' })).toBeTruthy();
    });

    const statsCard = screen.getByRole('region', { name: 'Educator overview' });
    expect(statsCard.textContent).toContain('Learners:');
    expect(statsCard.textContent).toContain('Educators: 14');
    expect(statsCard.textContent).toContain('Pending:');
  });
});
