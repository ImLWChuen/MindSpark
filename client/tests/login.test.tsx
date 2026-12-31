import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';

describe('LoginScreen (UC-01 + Dual Channel)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Welcome back!, Email or Student ID, Forgot password?, QR button, OAuth buttons, registration link, and legal footer', () => {
    const { container } = render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Welcome back!' })).toBeTruthy();
    expect(screen.getByText('Sign in to your MindSpark account.')).toBeTruthy();
    expect(screen.getByLabelText(/email/i)).toBeTruthy();
    expect(screen.getByLabelText(/^password/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Sign in with QR Code/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Sign in with Apple/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Create an account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Terms of Service' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeTruthy();

    const mediaCol = container.querySelector('.ms-login-media-col');
    expect(mediaCol?.getAttribute('aria-hidden')).toBe('true');

    // MindSpark hero badge renders real HTML Montserrat text (not SVG text <img>) for iPadOS Safari
    const brandText = container.querySelector('.ms-login-brand-text');
    expect(brandText?.textContent).toBe('MindSpark');
    expect(container.querySelector('img[src*="mindspark-logo-wordmark.svg"]')).toBeNull();
  });

  it('toggles password visibility with accessible eyeball button', () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);
    const passwordInput = screen.getByLabelText(/^password/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });

  it('routes email login to educator channel and calls onLoginSuccess', async () => {
    const mockUser = {
      id: 'edu-1',
      username: 'cikgu_amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      role: 'EDUCATOR' as const,
      approvalStatus: 'APPROVED' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ google: { configured: false }, apple: { configured: false } }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ token: 'jwt-123', refreshToken: 'ref-123', user: mockUser }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const onSuccess = vi.fn();
    render(<LoginScreen onLoginSuccess={onSuccess} onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'amina@ppdk.usm.my' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'educator123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockUser);
    });
    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes('/auth/login'))).toBe(true);
  });

  it('routes non-email staff username to educator channel in Educator / Admin mode', async () => {
    const onSuccess = vi.fn();
    const mockUser = {
      id: 'u2',
      username: 'cikgu_amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      role: 'EDUCATOR',
      approvalStatus: 'APPROVED',
      isActive: true,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ google: { configured: false }, apple: { configured: false } }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            accessToken: 'tok-staff',
            refreshToken: 'ref-staff',
            user: mockUser,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<LoginScreen onLoginSuccess={onSuccess} onNavigate={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/email or username/i), {
      target: { value: 'cikgu_amina' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'educator123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockUser);
    });
    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes('/auth/login'))).toBe(true);
  });

  it('routes Student tab credentials (with or without @) to learner channel and shows gentle error on mismatch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ google: { configured: false }, apple: { configured: false } }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ code: 'UNAUTHORIZED', message: 'Incorrect username or PIN.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(
      <LoginScreen onLoginSuccess={vi.fn()} onLearnerLoginSuccess={vi.fn()} onNavigate={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Student' }));
    fireEvent.change(screen.getByLabelText(/student id/i), {
      target: { value: 'aiman@home' },
    });
    // Staff-only links collapse in learner mode
    expect(screen.queryByRole('button', { name: 'Forgot password?' })).toBeNull();
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '0000' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Start learning' }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Hmm, that Student ID or PIN did not match',
      );
    });
    expect(
      fetchSpy.mock.calls.some((call) => String(call[0]).includes('/learner-auth/login')),
    ).toBe(true);
  });
});
