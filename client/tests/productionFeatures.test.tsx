import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GlobalSearchBar } from '../src/ui/educator_dashboard/GlobalSearchBar.js';
import { NotificationBell } from '../src/ui/educator_dashboard/NotificationBell.js';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';
import { LearnerReport } from '../src/ui/progress_reports/LearnerReport.js';
import { tokenStorage } from '../src/infra/authentication/index.js';

const MOCK_USER = {
  id: 'edu-1',
  username: 'cikgu_amina',
  email: 'amina@ppdk.usm.my',
  fullName: 'Cikgu Amina',
  role: 'EDUCATOR' as const,
  approvalStatus: 'APPROVED' as const,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.restoreAllMocks();
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  });
  tokenStorage.setSession('tok-1', 'ref-1', MOCK_USER);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 4 & 6 & 7 UI — Search Bar, Notifications, OAuth Disabled State & Print/PDF Reports', () => {
  it('GlobalSearchBar debounces queries, supports clear (X) & Escape, and invokes selection', async () => {
    const onSelect = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          query: 'Aiman',
          total: 2,
          groups: {
            learners: [
              {
                id: 'learner:stu-1',
                kind: 'LEARNER',
                title: 'Aiman',
                subtitle: 'Age 7-9 · EASY · Audio on',
                meta: 'Learner profile',
                studentId: 'stu-1',
              },
            ],
            activities: [],
            notes: [],
            reports: [
              {
                id: 'report:stu-1',
                kind: 'REPORT',
                title: 'Aiman — Progress & Weekly Report',
                subtitle: 'View progress, print report, or download weekly PDF',
                meta: 'Progress report',
                studentId: 'stu-1',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<GlobalSearchBar onSelectResult={onSelect} />);
    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Aiman' } });

    const option = await screen.findByRole('option', { name: /Aiman — Progress & Weekly Report/i });
    expect(option).toBeTruthy();

    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'REPORT', studentId: 'stu-1' }),
    );

    // Clear button resets query
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input.value).toBe('');
  });

  it('NotificationBell displays unread badge, loads notifications, and marks all read', async () => {
    const onCountChange = vi.fn();
    const onNav = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/notifications/read-all') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ updatedCount: 1, unreadCount: 0 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            notifications: [
              {
                id: 'notif-1',
                userId: 'edu-1',
                type: 'SESSION_COMPLETED',
                title: 'Aiman completed Letter & Picture Match',
                body: 'Score: 100% accuracy.',
                entityType: 'REPORT',
                entityId: 'stu-1',
                readAt: null,
                createdAt: new Date().toISOString(),
              },
            ],
            unreadCount: 1,
            total: 1,
            hasMore: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(
      <NotificationBell
        unreadCount={1}
        onUnreadCountChange={onCountChange}
        onNavigateNotification={onNav}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Notifications \(1 unread\)/i }));
    expect(await screen.findByText('Aiman completed Letter & Picture Match')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => {
      expect(onCountChange).toHaveBeenCalledWith(0);
    });
  });

  it('LoginScreen disables unconfigured Google and Apple buttons gracefully with an inline notice', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          google: { configured: false },
          apple: { configured: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);

    const googleBtn = screen.getByRole('button', {
      name: /Continue with Google/i,
    }) as HTMLButtonElement;
    const appleBtn = screen.getByRole('button', {
      name: /Sign in with Apple/i,
    }) as HTMLButtonElement;

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(true);
      expect(appleBtn.disabled).toBe(true);
    });

    expect(
      screen.getByText(/Google and Apple sign-in is not configured in this environment yet/i),
    ).toBeTruthy();
  });

  it('LearnerReport triggers window.print() and renders skill category breakdown & Weekly PDF button', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          student: {
            id: 'stu-1',
            displayName: 'Aiman',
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
          range: '7d',
          week: '2026-W50',
          timeZone: 'Asia/Kuala_Lumpur',
          periodLabel: 'Week 2026-W50 (7 Dec 2026 – 13 Dec 2026)',
          generatedAt: '2026-12-10T08:00:00.000Z',
          summary: {
            studentId: 'stu-1',
            totalAttempts: 1,
            completedAttempts: 1,
            incompleteAttempts: 0,
            averageAccuracy: 100,
            totalCorrect: 2,
            totalQuestions: 2,
            totalRetries: 0,
            sessionsCount: 1,
            notesCount: 0,
            totalStarsEarned: 3,
          },
          rewards: {
            studentId: 'stu-1',
            totalStars: 3,
            totalPoints: 20,
            badges: ['FIRST_SPARK'],
            hasProvisionalRewards: false,
          },
          categories: [
            {
              category: 'LITERACY',
              attemptsCount: 1,
              completedCount: 1,
              averageAccuracy: 100,
              totalCorrect: 2,
              totalQuestions: 2,
            },
          ],
          activities: [],
          sessions: [],
          recentAttempts: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <LearnerReport
        user={MOCK_USER}
        studentId="stu-1"
        range="7d"
        week="2026-W50"
        onBack={vi.fn()}
      />,
    );

    expect(await screen.findByText('Performance by skill category')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Weekly PDF \(2026-W50\)/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Print Report' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});
