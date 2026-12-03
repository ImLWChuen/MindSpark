import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateEducatorScreen } from '../src/ui/profile_management/CreateEducatorScreen.js';

describe('CreateEducatorScreen (UC-05 Admin-only)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders only Full name, Email, Initial password (no username or role selector)', () => {
    render(<CreateEducatorScreen onDone={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Create educator account' })).toBeTruthy();
    expect(screen.getByLabelText('Full name')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Initial password')).toBeTruthy();
    expect(screen.queryByLabelText(/username/i)).toBeNull();
    expect(screen.queryByLabelText(/role/i)).toBeNull();
  });

  it('shows success confirmation with fullName and email after server confirms creation', async () => {
    const createdUser = {
      id: 'edu-new',
      username: 'hana_1234',
      email: 'hana@ppdk.usm.my',
      fullName: 'Cikgu Hana',
      role: 'EDUCATOR' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ educator: createdUser }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const onDone = vi.fn();
    render(<CreateEducatorScreen onDone={onDone} />);

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Cikgu Hana' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hana@ppdk.usm.my' } });
    fireEvent.change(screen.getByLabelText('Initial password'), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create educator account' }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Cikgu Hana');
    });

    const sentBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
    expect(sentBody.username).toBeUndefined();

    const returnBtn = screen.getByRole('button', { name: 'Return to Admin & Permissions' });
    fireEvent.click(returnBtn);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
