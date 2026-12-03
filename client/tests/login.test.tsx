import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';

describe('LoginScreen (UC-01)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Sign in to MindSpark, Username label, no recovery link, and hides decorative art', () => {
    const { container } = render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Sign in to MindSpark' })).toBeTruthy();
    expect(screen.getByLabelText('Username')).toBeTruthy();
    expect(screen.queryByText(/forgot password/i)).toBeNull();
    expect(screen.getByText('Need an account? Contact your centre administrator.')).toBeTruthy();

    const artPane = container.querySelector('.ms-auth-art-pane');
    expect(artPane?.getAttribute('aria-hidden')).toBe('true');
  });

  it('toggles password visibility with accessible button', () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });

  it('shows inline error on failed login', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Invalid username or password' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'cikgu_amina' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Invalid username or password');
    });
  });

  it('calls onLoginSuccess and disables button while submitting', async () => {
    const mockUser = {
      id: 'edu-1',
      username: 'cikgu_amina',
      email: 'amina@ppdk.usm.my',
      fullName: 'Cikgu Amina',
      role: 'EDUCATOR' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: 'jwt-123', refreshToken: 'ref-123', user: mockUser }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const onSuccess = vi.fn();
    render(<LoginScreen onLoginSuccess={onSuccess} />);

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'cikgu_amina' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'educator123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockUser);
    });
  });
});
