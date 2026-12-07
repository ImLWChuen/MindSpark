import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import { clientMonitor } from '../src/infra/monitoring/index.js';
import { syncQueue } from '../src/data/sync_queue/index.js';
import { StudentManagementPanel } from '../src/ui/profile_management/StudentManagementPanel.js';

const MOCK_USER = {
  id: 'edu-1',
  username: 'amina',
  email: 'amina@ppdk.usm.my',
  fullName: 'Cikgu Amina',
  role: 'EDUCATOR' as const,
  isActive: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const TWO_STUDENTS: Student[] = [
  {
    id: 'stu-1',
    displayName: 'Aiman',
    ageGroup: '7-9',
    avatarColor: '#2563EB',
    isActive: true,
    preferences: { ...DEFAULT_PREFERENCES, audioEnabled: true, difficulty: 'EASY' },
    assignedEducators: ['edu-1'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'stu-2',
    displayName: 'Mei',
    ageGroup: '7-9',
    avatarColor: '#0D9488',
    isActive: true,
    preferences: { ...DEFAULT_PREFERENCES, audioEnabled: false, difficulty: 'MEDIUM' },
    assignedEducators: ['edu-1'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

describe('StudentManagementPanel (UC-02, UC-03, UC-04 & Quality Attributes)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    syncQueue.clearAll();
    clientMonitor.reset();
    tokenStorage.setSession('tok', 'ref', MOCK_USER);
  });

  it('renders assigned students, has no email/password inputs, and supports UC-04 two-learner switching on one tablet', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: TWO_STUDENTS }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/sessions/active')) {
        return Promise.resolve(
          new Response(JSON.stringify({ activeSession: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/sessions') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { studentId: string; deviceId: string };
        const student = TWO_STUDENTS.find((s) => s.id === body.studentId)!;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              session: {
                id: `sess-${student.id}`,
                studentId: student.id,
                educatorId: MOCK_USER.id,
                deviceId: body.deviceId,
                startedAt: new Date().toISOString(),
              },
              student,
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Start Session for Aiman' })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Mei/i })).toBeTruthy();
    });

    // Privacy: No email or password inputs for learner profiles
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByLabelText(/password/i)).toBeNull();

    // iOS-style switch for Audio Prompts
    const audioSwitch = screen.getByRole('switch', { name: 'Audio Prompts' });
    expect(audioSwitch.getAttribute('aria-checked')).toBe('true');

    // Launch supervised session for Aiman (Audio + Visual Prompts)
    fireEvent.click(screen.getByRole('button', { name: 'Start Session for Aiman' }));
    await waitFor(() => {
      expect(screen.getByText('Active Learner: Aiman')).toBeTruthy();
    });
    expect(screen.getAllByText('Audio + Visual Prompts').length).toBeGreaterThan(0);

    // Switch to Mei (Visual Prompts Only) on the same tablet
    fireEvent.click(screen.getByRole('button', { name: /Mei/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Switch Session to Mei' }));
    await waitFor(() => {
      expect(screen.getByText('Active Learner: Mei')).toBeTruthy();
    });
    expect(screen.getAllByText('Visual Prompts Only').length).toBeGreaterThan(0);
  });

  it('applies optimistic preference toggle (<100ms) and queues offline updates when network fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: [TWO_STUDENTS[0]] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/sessions/active')) {
        return Promise.resolve(
          new Response(JSON.stringify({ activeSession: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/preferences') && init?.method === 'PUT') {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Start Session for Aiman' })).toBeTruthy();
    });

    const audioSwitch = screen.getByRole('switch', { name: 'Audio Prompts' });
    expect(audioSwitch.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(audioSwitch);

    // Local optimistic toggle updates immediately & stays well within <100ms SLA
    await waitFor(() => {
      expect(audioSwitch.getAttribute('aria-checked')).toBe('false');
    });
    expect(clientMonitor.getSummary('ui:preference-toggle', 100).withinSla).toBe(true);

    // Failed network request is queued offline instead of losing data
    await waitFor(() => {
      expect(screen.getByText(/saved offline — will sync automatically/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Sync now' })).toBeTruthy();
    });
    expect(syncQueue.count(MOCK_USER.id)).toBe(1);
  });
});
