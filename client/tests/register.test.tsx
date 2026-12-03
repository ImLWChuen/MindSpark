import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RegisterEducatorScreen } from '../src/ui/profile_management/RegisterEducatorScreen.js';

describe('RegisterEducatorScreen (Layout, Confirm Password, OAuth & TOS Gate)', () => {
  it('places form on the left and registration photo on the right', () => {
    const { container } = render(<RegisterEducatorScreen onBackToSignIn={vi.fn()} />);
    expect(container.querySelector('.ms-login-panel--media-right')).toBeTruthy();
    const img = container.querySelector('.ms-login-photo') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/educator-register-session.jpg');
  });

  it('auto-opens TOS & Privacy Policy when ticking checkbox before reading, and gates submit and OAuth buttons', () => {
    render(<RegisterEducatorScreen onBackToSignIn={vi.fn()} />);

    const submitBtn = screen.getByRole('button', {
      name: 'Request educator account',
    }) as HTMLButtonElement;
    const googleBtn = screen.getByRole('button', {
      name: /Continue with Google/i,
    }) as HTMLButtonElement;
    const appleBtn = screen.getByRole('button', {
      name: /Continue with Apple/i,
    }) as HTMLButtonElement;
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;

    expect(submitBtn.disabled).toBe(true);
    expect(googleBtn.disabled).toBe(true);
    expect(appleBtn.disabled).toBe(true);
    expect(checkbox.checked).toBe(false);

    fireEvent.click(checkbox);
    expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Done reading Terms of Service/i }));

    fireEvent.click(checkbox);
    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done reading' }));

    expect(checkbox.checked).toBe(true);
    expect(submitBtn.disabled).toBe(false);
    expect(googleBtn.disabled).toBe(false);
    expect(appleBtn.disabled).toBe(false);
  });

  it('shows inline error if password and confirm password do not match', () => {
    render(<RegisterEducatorScreen onBackToSignIn={vi.fn()} />);

    // Open both legal docs first
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Done reading Terms of Service/i }));
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Done reading' }));

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Cikgu Hana' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'cikgu_hana' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hana@ppdk.usm.my' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'different123' },
    });

    fireEvent.submit(
      screen.getByRole('button', { name: 'Request educator account' }).closest('form')!,
    );
    expect(screen.getByRole('alert').textContent).toContain('Passwords do not match.');
  });
});
