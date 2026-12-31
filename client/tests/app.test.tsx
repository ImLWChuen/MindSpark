import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../src/infra/authentication/index.js';
import { App } from '../src/App.js';

describe('Client App Shell & Auth Routing', () => {
  beforeEach(() => {
    window.location.hash = '';
    vi.restoreAllMocks();
  });

  it('renders Welcome back! sign-in screen when unauthenticated', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Welcome back!' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create an account' })).toBeTruthy();
  });

  it('renders public registration, forgot-password, reset-password, and legal pages', async () => {
    window.location.hash = '#/register';
    const { unmount } = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeTruthy();
    unmount();

    window.location.hash = '#/forgot-password';
    const r2 = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Forgot password?' })).toBeTruthy();
    r2.unmount();

    window.location.hash = '#/reset-password?token=abc123456789012345';
    const r3 = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeTruthy();
    r3.unmount();

    window.location.hash = '#/terms';
    const r4 = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
    expect(screen.getAllByText(/PDPA 2024/i).length).toBeGreaterThan(0);
    r4.unmount();

    window.location.hash = '#/privacy';
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    expect(
      screen.getByText(/Data Protection Officer \(DPO\) at privacy@mindspark\.my/i),
    ).toBeTruthy();
    expect(screen.getByText(/data portability/i)).toBeTruthy();
    expect(screen.getByText(/Personal Data Protection Commissioner \(JPDP\)/i)).toBeTruthy();
  });

  it('blocks unauthenticated direct navigation to #/admin/create-educator', () => {
    window.location.hash = '#/admin/create-educator';
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Welcome back!' })).toBeTruthy();
    expect(
      screen.getByText('Administrator sign-in is required to create educator accounts.'),
    ).toBeTruthy();
  });

  it('blocks EDUCATOR direct navigation to #/admin/create-educator', async () => {
    window.location.hash = '#/admin/create-educator';
    tokenStorage.setSession('tok', 'ref', {
      id: 'edu-1',
      username: 'cikgu_amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      role: 'EDUCATOR',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const emptyDashboardPayload = {
      students: [],
      activities: [],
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
        days: [],
      },
      recentActivity: [],
      assignments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(emptyDashboardPayload), {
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
      expect(screen.queryByRole('heading', { name: 'Create educator account' })).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'Dashboard' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getAllByText('Cikgu Amina').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: /Welcome back,/ })).toBeNull();
  });

  it('allows ADMIN direct navigation to #/admin/create-educator', async () => {
    window.location.hash = '#/admin/create-educator';
    tokenStorage.setSession('tok', 'ref', {
      id: 'adm-1',
      username: 'admin',
      email: 'admin@ppdk.usm.my',
      fullName: 'PPDK Admin',
      role: 'ADMIN',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Create educator account' })).toBeTruthy();
  });
});
