import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../src/infra/authentication/index.js';
import { App } from '../src/App.js';

describe('Client App Shell & Auth Routing', () => {
  beforeEach(() => {
    window.location.hash = '';
    vi.restoreAllMocks();
  });

  it('renders Sign in to MindSpark when unauthenticated', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Sign in to MindSpark' })).toBeTruthy();
    expect(screen.getByText('Need an account? Contact your centre administrator.')).toBeTruthy();
  });

  it('blocks unauthenticated direct navigation to #/admin/create-educator', () => {
    window.location.hash = '#/admin/create-educator';
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Sign in to MindSpark' })).toBeTruthy();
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

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ students: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Create educator account' })).toBeNull();
    });
    expect(screen.getByText(/Assigned Students/i)).toBeTruthy();
  });

  it('allows ADMIN direct navigation to #/admin/create-educator', () => {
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
    expect(screen.getByRole('heading', { name: 'Create educator account' })).toBeTruthy();
  });
});
