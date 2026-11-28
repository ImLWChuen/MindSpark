import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginScreen } from '../src/ui/profile_management/LoginScreen.js';

describe('LoginScreen (UC-01)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders accessible Sign In button with >= 64px touch target', () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const button = screen.getByRole('button', { name: /sign in/i });
    expect(button.style.minHeight).toBe('64px');
  });

  it('calls onLoginSuccess when credentials succeed', async () => {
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

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: 'cikgu_amina' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'educator123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockUser);
    });
  });
});
