import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';

describe('LoginScreen (UC-01)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Welcome back!, Email, Forgot password?, OAuth buttons, registration link, and legal footer', () => {
    const { container } = render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Welcome back!' })).toBeTruthy();
    expect(screen.getByText('Sign in to your MindSpark account.')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByText('or')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue with Apple/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create an account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Terms of Service' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeTruthy();

    const mediaCol = container.querySelector('.ms-login-media-col');
    expect(mediaCol?.getAttribute('aria-hidden')).toBe('true');
  });

  it('toggles password visibility with accessible eyeball button', () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);
    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });

  it('shows inline error on failed login', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ google: { configured: false }, apple: { configured: false } }),
            {
              status: 200,
            },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ code: 'UNAUTHORIZED', message: 'Invalid username or password' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<LoginScreen onLoginSuccess={vi.fn()} onNavigate={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'cikgu_amina' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Invalid username or password');
    });
  });

  it('calls onLoginSuccess on valid credentials', async () => {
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

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/providers')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ google: { configured: false }, apple: { configured: false } }),
            {
              status: 200,
            },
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

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'cikgu_amina' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'educator123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockUser);
    });
  });
});
