import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { tokenStorage } from '../src/infra/authentication/index.js';

const BASE_USER = {
  id: 'edu-1',
  username: 'cikgu_amina',
  email: 'amina.binti.razak.long.address@ppdk.usm.my',
  fullName: 'Cikgu Amina Binti Razak',
  role: 'EDUCATOR' as const,
  approvalStatus: 'APPROVED' as const,
  hasPassword: true,
  googleConnected: true,
  appleConnected: false,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const EMPTY_DASHBOARD = {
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

describe('Educator Settings Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
    window.location.hash = '';
  });

  it('opens Settings, supports edit/cancel, preserves draft on error, saves name, and persists across refresh', async () => {
    tokenStorage.setSession('tok', 'ref', BASE_USER);
    let patchAttempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(EMPTY_DASHBOARD), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/auth/me') && init?.method === 'PATCH') {
        patchAttempt += 1;
        if (patchAttempt === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ message: 'Unable to save right now.' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        const updatedUser = {
          ...BASE_USER,
          fullName: 'Cikgu Amina Updated',
          dateOfBirth: '1990-05-14',
          gender: 'Female',
          nationality: 'Malaysian',
          qualifications: 'B.Ed Special Education',
          officePhone: '+60 4-653 2360',
          personalPhone: '+60 12-345 6789',
          roomNumber: 'H41-203',
          homeAddress: 'Gelugor, Pulau Pinang',
        };
        return Promise.resolve(
          new Response(JSON.stringify({ user: updatedUser }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ user: BASE_USER }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const view = render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Account menu for Cikgu Amina Binti Razak' }),
      ).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: /Welcome back,/ })).toBeNull();

    // Open Settings from sidebar profile card menu
    const profileBtn = screen.getByRole('button', {
      name: 'Account menu for Cikgu Amina Binti Razak',
    });
    fireEvent.click(profileBtn);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Profile & Settings' }));
    expect(profileBtn.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Profile' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('amina.binti.razak.long.address@ppdk.usm.my')).toBeTruthy();
    expect(screen.getAllByText(/PPDK USM/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Personal details' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Work details' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Contact details' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Workspace Details' })).toBeNull();
    expect(screen.queryByLabelText('Display name')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change profile picture' })).toBeTruthy();

    // Edit & Cancel discards draft and returns to view mode
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    const input = screen.getByLabelText('Display name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Temporary Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Display name')).toBeNull();
    expect(screen.getAllByText('Cikgu Amina Binti Razak').length).toBeGreaterThanOrEqual(1);

    // Edit & fail preserves entered value and shows error
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect((screen.getByLabelText('Office phone country code') as HTMLInputElement).value).toBe(
      'Malaysia (+60)',
    );
    fireEvent.change(screen.getByLabelText('Display name'), {
      target: { value: 'Cikgu Amina Updated' },
    });
    fireEvent.change(screen.getByLabelText('Date of birth'), {
      target: { value: '1990-05-14' },
    });

    // Searchable Gender dropdown
    const genderBox = screen.getByLabelText('Gender');
    fireEvent.focus(genderBox);
    fireEvent.change(genderBox, { target: { value: 'Female' } });
    fireEvent.keyDown(genderBox, { key: 'ArrowDown' });
    fireEvent.keyDown(genderBox, { key: 'Enter' });

    // Keyboard selection for nationality
    const nationalityBox = screen.getByLabelText('Nationality');
    fireEvent.focus(nationalityBox);
    fireEvent.change(nationalityBox, { target: { value: 'Malay' } });
    fireEvent.keyDown(nationalityBox, { key: 'ArrowDown' });
    fireEvent.keyDown(nationalityBox, { key: 'Enter' });
    expect((nationalityBox as HTMLInputElement).value).toBe('Malaysian');

    fireEvent.change(screen.getByLabelText('Qualifications'), {
      target: { value: 'B.Ed Special Education' },
    });
    fireEvent.change(screen.getByLabelText('Office phone'), {
      target: { value: '+60 4-653 2360' },
    });
    fireEvent.change(screen.getByLabelText('Personal phone'), {
      target: { value: '+60 12-345 6789' },
    });
    fireEvent.change(screen.getByLabelText('Room number'), {
      target: { value: 'H41-203' },
    });

    // Manual address entry
    fireEvent.click(screen.getByRole('button', { name: 'Enter address manually' }));
    fireEvent.change(screen.getByLabelText('Street address'), {
      target: { value: 'Jalan Universiti' },
    });
    fireEvent.change(screen.getByLabelText('Postcode'), {
      target: { value: '11800' },
    });
    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: 'Gelugor' },
    });
    fireEvent.change(screen.getByLabelText('State'), {
      target: { value: 'Pulau Pinang' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Unable to save right now.');
    });
    expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe(
      'Cikgu Amina Updated',
    );

    // Retry save succeeds, returns to view mode, and shows saved values
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(screen.getByText('Profile updated')).toBeTruthy();
    });
    expect(screen.queryByLabelText('Display name')).toBeNull();
    expect(screen.getAllByText('Cikgu Amina Updated').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('14 May 1990')).toBeTruthy();
    expect(screen.getByText('B.Ed Special Education')).toBeTruthy();
    expect(screen.getByText('H41-203')).toBeTruthy();
    expect(screen.getByText('+60 4-653 2360')).toBeTruthy();
    expect(screen.getByText('+60 12-345 6789')).toBeTruthy();
    expect(screen.getByPlaceholderText('Search settings…')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Welcome back/ })).toBeNull();
    expect(screen.getAllByText('Cikgu Amina Updated').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(screen.getAllByText('Cikgu Amina Updated').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('heading', { name: /Welcome back,/ })).toBeNull();

    view.unmount();
    render(<App />);
    await waitFor(() => {
      expect(screen.getAllByText('Cikgu Amina Updated').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('displays actual sign-in methods, connected providers, and legal dialogs in Sign-in & security', async () => {
    tokenStorage.setSession('tok', 'ref', BASE_USER);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(EMPTY_DASHBOARD), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/auth/forgot-password') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'Reset link sent to your email.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Account menu for Cikgu Amina Binti Razak' }),
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Account menu for Cikgu Amina Binti Razak' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Profile & Settings' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Organization' }));
    expect(screen.getByRole('heading', { name: 'Centre location' })).toBeTruthy();
    expect(screen.getByText('Bangunan H41, Universiti Sains Malaysia')).toBeTruthy();
    expect(screen.getByText('11800 Gelugor, Pulau Pinang')).toBeTruthy();
    expect(screen.getByText('Malaysia time (UTC+8)').getAttribute('data-timezone')).toBe(
      'Asia/Kuala_Lumpur',
    );
    expect(screen.getByRole('link', { name: 'privacy@mindspark.my' }).getAttribute('href')).toBe(
      'mailto:privacy@mindspark.my',
    );
    expect(screen.queryByRole('button', { name: 'Copy address' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'View privacy policy' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Sign-in & security' }));

    expect(screen.getByText('Password sign-in enabled')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send password reset link' }));
    await waitFor(() => {
      expect(screen.getByText('Reset link sent to your email.')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('shows Google & Apple linked logos and lets educators configure email notifications & send a test email in Profile', async () => {
    tokenStorage.setSession('tok', 'ref', {
      ...BASE_USER,
      googleConnected: true,
      googleEmail: 'amina.google@gmail.com',
      appleConnected: false,
      emailNotifications: {
        enabled: true,
        sessionCompleted: true,
        rewardUnlocked: true,
        observationAdded: true,
        assignmentUpdated: true,
        weeklyReportReady: true,
      },
    });

    let lastPatchBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(EMPTY_DASHBOARD), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              google: { configured: true, clientId: 'test-google-id' },
              apple: { configured: false },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/auth/me') && init?.method === 'PATCH') {
        lastPatchBody = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              user: {
                ...BASE_USER,
                googleConnected: true,
                googleEmail: 'amina.google@gmail.com',
                appleConnected: false,
                emailNotifications: {
                  enabled: true,
                  sessionCompleted: false,
                  rewardUnlocked: true,
                  observationAdded: true,
                  assignmentUpdated: true,
                  weeklyReportReady: true,
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/notifications/test-email') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              delivered: true,
              recipientEmail: BASE_USER.email,
              sender: 'MindSpark <mindspark.usm.support@gmail.com>',
              message: `Test email sent to ${BASE_USER.email}.`,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Account menu for Cikgu Amina Binti Razak' }),
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Account menu for Cikgu Amina Binti Razak' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Profile & Settings' }));

    // Connected accounts card displays uploaded Google & Apple logos
    expect(screen.getByRole('heading', { name: 'Connected accounts' })).toBeTruthy();
    const googleLogo = screen.getByAltText('Google logo') as HTMLImageElement;
    const appleLogo = screen.getByAltText('Apple logo') as HTMLImageElement;
    expect(googleLogo.getAttribute('src')).toBe('/assets/google-logo.webp');
    expect(appleLogo.getAttribute('src')).toBe('/assets/apple-logo.png');
    expect(screen.getByText('Linked (amina.google@gmail.com)')).toBeTruthy();

    // Email notifications card shows sender mindspark.usm.support@gmail.com & interactive switches
    expect(screen.getByRole('heading', { name: 'Email notifications' })).toBeTruthy();
    expect(screen.getByText('mindspark.usm.support@gmail.com')).toBeTruthy();

    const sessionSwitch = screen.getByRole('switch', { name: 'Completed learning sessions' });
    expect(sessionSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sessionSwitch);

    await waitFor(() => {
      expect(screen.getByText('Email preferences saved')).toBeTruthy();
    });
    expect(lastPatchBody).toEqual({ emailNotifications: { sessionCompleted: false } });
    expect(sessionSwitch.getAttribute('aria-checked')).toBe('false');

    // Send test email button works and shows feedback
    fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
    await waitFor(() => {
      expect(screen.getByText(`Test email sent to ${BASE_USER.email}.`)).toBeTruthy();
    });
  });
});
