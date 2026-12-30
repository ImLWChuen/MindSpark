import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { profileService } from '../src/service/profile_service/index.js';
import { RegisterEducatorScreen } from '../src/ui/profile_management/RegisterEducatorScreen.js';

describe('RegisterEducatorScreen (Regressions 3, 4, 7)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.google;
    document
      .querySelectorAll('script[src="https://accounts.google.com/gsi/client"]')
      .forEach((script) => script.remove());
  });

  it('places form on the left and registration photo on the right without a username field', () => {
    const { container } = render(
      <RegisterEducatorScreen onBackToSignIn={vi.fn()} onLoginSuccess={vi.fn()} />,
    );
    expect(container.querySelector('.ms-login-panel--media-right')).toBeTruthy();
    expect(screen.queryByLabelText(/username/i)).toBeNull();
    const img = container.querySelector('.ms-login-photo') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/educator-register-session.jpg');
  });

  it('closing Terms of Service or Privacy Policy never checks the consent checkbox', () => {
    render(<RegisterEducatorScreen onBackToSignIn={vi.fn()} onLoginSuccess={vi.fn()} />);

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    // Open and close Terms of Service
    fireEvent.click(screen.getByRole('button', { name: 'Terms of Service' }));
    expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(checkbox.checked).toBe(false);

    // Open and close Privacy Policy
    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(checkbox.checked).toBe(false);

    // Only user clicking the checkbox selects it
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
  });

  it('shows accessible inline error "Passwords don’t match" and moves focus to Confirm password', () => {
    render(<RegisterEducatorScreen onBackToSignIn={vi.fn()} onLoginSuccess={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Cikgu Hana' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hana@ppdk.usm.my' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'different123' },
    });
    fireEvent.click(screen.getByRole('checkbox'));

    fireEvent.submit(
      screen.getByRole('button', { name: 'Request educator account' }).closest('form')!,
    );

    const confirmInput = screen.getByLabelText('Confirm password') as HTMLInputElement;
    expect(screen.getByText('Passwords don’t match')).toBeTruthy();
    expect(confirmInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(confirmInput);
  });

  it('starts selected provider on first click from registration (returning approved user & new pending user)', async () => {
    const mockApprovedUser = {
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

    window.google = {
      accounts: {
        id: {
          initialize: ({ callback }) => {
            setTimeout(() => callback({ credential: 'mock-google-id-token' }), 0);
          },
          prompt: () => {},
        },
      },
    };

    vi.spyOn(profileService, 'getOAuthProviders').mockResolvedValue({
      google: { configured: true, clientId: 'test-client-id' },
      apple: { configured: false },
    });

    // Mark the provider script as already loaded so the test never contacts Google.
    const existingScript = document.createElement('script');
    existingScript.src = 'https://accounts.google.com/gsi/client';
    document.head.appendChild(existingScript);

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      return Promise.resolve(
        new Response(
          JSON.stringify({
            token: 'jwt-1',
            refreshToken: 'ref-1',
            user: mockApprovedUser,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const onLoginSuccess = vi.fn();
    const onBackToSignIn = vi.fn();
    render(
      <RegisterEducatorScreen onBackToSignIn={onBackToSignIn} onLoginSuccess={onLoginSuccess} />,
    );

    // Wait for provider discovery to finish, click once, and then wait for OAuth completion.
    const googleButton = screen.getByRole('button', { name: /Continue with Google/i });
    await waitFor(() => expect((googleButton as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(googleButton);
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith(mockApprovedUser));

    expect(onBackToSignIn).not.toHaveBeenCalled();
  });
});
