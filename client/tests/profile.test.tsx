import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import { StudentManagementPanel } from '../src/ui/profile_management/StudentManagementPanel.js';

describe('StudentManagementPanel (UC-02, UC-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders assigned students, has no email/password inputs, and has >=64px preference toggles', async () => {
    const mockStudents: Student[] = [
      {
        id: 'stu-1',
        displayName: 'Aiman',
        ageGroup: '7-9',
        avatarColor: '#2563EB',
        isActive: true,
        preferences: { ...DEFAULT_PREFERENCES },
        assignedEducators: ['edu-1'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ students: mockStudents }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<StudentManagementPanel />);

    await waitFor(() => {
      expect(screen.getByText('Aiman')).toBeTruthy();
    });

    // No email or password inputs for students
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByLabelText(/password/i)).toBeNull();

    // Preference toggles are >= 64px
    const audioToggle = screen.getByRole('button', { name: /audio prompts/i });
    expect(audioToggle.style.minHeight).toBe('64px');
  });
});
