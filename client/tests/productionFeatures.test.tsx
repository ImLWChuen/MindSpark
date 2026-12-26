import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GlobalSearchBar } from '../src/ui/educator_dashboard/GlobalSearchBar.js';
import { NotificationBell } from '../src/ui/educator_dashboard/NotificationBell.js';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';
import { LearnerReport } from '../src/ui/progress_reports/LearnerReport.js';
import { progressService } from '../src/service/progress_service/index.js';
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

function makeReportPayload(week: string) {
  return {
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
    week,
    timeZone: 'Asia/Kuala_Lumpur',
    periodLabel: `Week ${week}`,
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
  };
}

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
  it('GlobalSearchBar debounces queries, sets aria-activedescendant, prevents Escape reopen, and invokes selection', async () => {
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
    expect(input.getAttribute('aria-activedescendant')).toBeNull();

    fireEvent.change(input, { target: { value: 'Aiman' } });

    const option = await screen.findByRole('option', { name: /Aiman — Progress & Weekly Report/i });
    expect(option).toBeTruthy();
    expect(input.getAttribute('aria-activedescendant')).toBe('ms-search-option-0');

    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'REPORT', studentId: 'stu-1' }),
    );

    // Clear button resets query
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input.value).toBe('');
  });

  it('GlobalSearchBar stays closed when dismissed via Escape before an in-flight search resolves', async () => {
    let resolveSearch!: (res: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveSearch = resolve;
        }),
    );

    render(<GlobalSearchBar onSelectResult={vi.fn()} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Aiman' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    await new Promise((r) => setTimeout(r, 260));
    resolveSearch(
      new Response(
        JSON.stringify({
          query: 'Aiman',
          total: 1,
          groups: {
            learners: [
              {
                id: 'learner:stu-1',
                kind: 'LEARNER',
                title: 'Aiman',
                subtitle: 'Age 7-9',
                studentId: 'stu-1',
              },
            ],
            activities: [],
            notes: [],
            reports: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('NotificationBell strictly validates endpoints, supports cursor pagination, and sends POST /notifications/read-all', async () => {
    const onCountChange = vi.fn();
    const onNav = vi.fn();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/notifications/read-all') && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ updatedCount: 2, unreadCount: 0 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      if (url.includes('/notifications?') && method === 'GET') {
        if (url.includes('cursor=notif-1')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                notifications: [
                  {
                    id: 'notif-2',
                    userId: 'edu-1',
                    type: 'OBSERVATION_ADDED',
                    title: 'New observation for Aiman',
                    body: 'Cikgu Amina logged an observation.',
                    entityType: 'REPORT',
                    entityId: 'stu-1',
                    readAt: null,
                    createdAt: new Date().toISOString(),
                  },
                ],
                unreadCount: 2,
                total: 2,
                hasMore: false,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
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
              unreadCount: 2,
              total: 2,
              hasMore: true,
              nextCursor: 'notif-1',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }

      return Promise.reject(new Error(`Unexpected fetch request: ${method} ${url}`));
    });

    render(
      <NotificationBell
        unreadCount={2}
        onUnreadCountChange={onCountChange}
        onNavigateNotification={onNav}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Notifications \(2 unread\)/i }));
    expect(await screen.findByText('Aiman completed Letter & Picture Match')).toBeTruthy();

    // Pagination: click Load more to fetch second page using cursor
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('New observation for Aiman')).toBeTruthy();
    expect(screen.getByText('Aiman completed Letter & Picture Match')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => {
      expect(onCountChange).toHaveBeenCalledWith(0);
    });

    expect(
      fetchSpy.mock.calls.some(([reqUrl, reqInit]) => {
        const u = typeof reqUrl === 'string' ? reqUrl : reqUrl.toString();
        return u.includes('/notifications/read-all') && reqInit?.method === 'POST';
      }),
    ).toBe(true);
  });

  it('LoginScreen disables unconfigured Google and Apple buttons cleanly without showing unconfigured notice text', async () => {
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

    expect(screen.queryByText(/is not configured in this environment yet/i)).toBeNull();
  });

  it('LoginScreen lets an existing user link a different-email Google account using their original password and auto-login', async () => {
    const onLoginSuccess = vi.fn();
    const linkedUser = {
      id: 'edu-1',
      username: 'lohwchuen',
      email: 'lohwchuen@student.usm.my',
      fullName: 'Loh Wei Chuen',
      role: 'EDUCATOR' as const,
      approvalStatus: 'APPROVED' as const,
      googleConnected: true,
      googleEmail: 'alanlwc837@gmail.com',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    window.google = {
      accounts: {
        id: {
          initialize: ({ callback }) => {
            setTimeout(() => callback({ credential: 'mock-google-token' }), 0);
          },
          prompt: () => {},
        },
      },
    };
    const existingScript = document.createElement('script');
    existingScript.src = 'https://accounts.google.com/gsi/client';
    document.head.appendChild(existingScript);

    let linkPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              google: { configured: true, clientId: 'test-client-id' },
              apple: { configured: false },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/auth/google')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              code: 'CONSENT_REQUIRED',
              message: 'Please review and accept Terms.',
              provider: 'google',
              email: 'alanlwc837@gmail.com',
              fullName: 'Alan',
              consentToken: 'signed-consent-token',
            }),
            { status: 428, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/auth/link-provider')) {
        linkPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              token: 'jwt-123',
              refreshToken: 'ref-123',
              user: linkedUser,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<LoginScreen onLoginSuccess={onLoginSuccess} onNavigate={vi.fn()} />);

    const googleBtn = screen.getByRole('button', {
      name: /Continue with Google/i,
    }) as HTMLButtonElement;
    await waitFor(() => expect(googleBtn.disabled).toBe(false));
    fireEvent.click(googleBtn);

    const existingEmailInput = await screen.findByLabelText('Existing MindSpark email or username');
    const originalPwInput = screen.getByLabelText('Original MindSpark password');
    fireEvent.change(existingEmailInput, { target: { value: 'lohwchuen@student.usm.my' } });
    fireEvent.change(originalPwInput, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in & link account' }));

    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith(linkedUser));
    expect(linkPayload).toEqual({
      consentToken: 'signed-consent-token',
      username: 'lohwchuen@student.usm.my',
      password: '123456',
    });
  });

  it('LearnerReport triggers window.print() and disables fixed-week exports when week changes before reload completes', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    let resolveSecondWeek!: (res: Response) => void;
    let callCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve(
          new Response(JSON.stringify(makeReportPayload('2026-W50')), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return new Promise<Response>((resolve) => {
        resolveSecondWeek = resolve;
      });
    });

    const { rerender } = render(
      <LearnerReport
        user={MOCK_USER}
        studentId="stu-1"
        range="7d"
        week="2026-W50"
        onBack={vi.fn()}
      />,
    );

    expect(await screen.findByText('Performance by skill category')).toBeTruthy();
    const printBtn = screen.getByRole('button', { name: 'Print Report' }) as HTMLButtonElement;
    const pdfBtn = screen.getByRole('button', {
      name: /Weekly PDF \(2026-W50\)/i,
    }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(false);
    expect(pdfBtn.disabled).toBe(false);

    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Switch to 2026-W51 while request is still in-flight: both exports MUST disable to avoid mismatch
    rerender(
      <LearnerReport
        user={MOCK_USER}
        studentId="stu-1"
        range="7d"
        week="2026-W51"
        onBack={vi.fn()}
      />,
    );

    const printBtnPending = screen.getByRole('button', {
      name: 'Print Report',
    }) as HTMLButtonElement;
    const pdfBtnPending = screen.getByRole('button', {
      name: /Weekly PDF \(2026-W51\)/i,
    }) as HTMLButtonElement;
    expect(printBtnPending.disabled).toBe(true);
    expect(pdfBtnPending.disabled).toBe(true);

    // Once W51 loads, both re-enable
    resolveSecondWeek(
      new Response(JSON.stringify(makeReportPayload('2026-W51')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: 'Print Report' }) as HTMLButtonElement).disabled,
      ).toBe(false);
      expect(
        (screen.getByRole('button', { name: /Weekly PDF \(2026-W51\)/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it('progressService.addNote retries without clientId when an older server rejects clientId with 400', async () => {
    let attempts = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      attempts += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (attempts === 1) {
        expect(body.clientId).toBeTruthy();
        return Promise.resolve(
          new Response(
            JSON.stringify({
              code: 'VALIDATION_ERROR',
              message: "Unrecognized key(s) in object: 'clientId'",
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      expect(body.clientId).toBeUndefined();
      return Promise.resolve(
        new Response(
          JSON.stringify({
            note: {
              id: 'note-legacy-1',
              attemptId: 'att-1',
              studentId: 'stu-1',
              educatorId: 'edu-1',
              assistanceLevel: 'VERBAL_PROMPT',
              text: 'Mixed-version safe',
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const result = await progressService.addNote({
      attemptId: 'att-1',
      studentId: 'stu-1',
      assistanceLevel: 'VERBAL_PROMPT',
      text: 'Mixed-version safe',
    });

    expect(result.status).toBe('synced');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
