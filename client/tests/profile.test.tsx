import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import { StudentManagementPanel } from '../src/ui/profile_management/StudentManagementPanel.js';

describe('StudentManagementPanel (UC-02, UC-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders assigned students, hides Add Student for educators, supports info tooltips, and has >=64px preference toggles', async () => {
    const mockStudents: Student[] = [
      {
        id: 'stu-1',
        displayName: 'Aiman',
        ageGroup: '7-9',
        avatarColor: '#4285F4',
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

    render(<StudentManagementPanel userRole="EDUCATOR" />);

    await waitFor(() => {
      expect(screen.getAllByText('Aiman').length).toBeGreaterThan(0);
    });

    // Educators cannot add students; they can only edit and archive
    expect(screen.queryByRole('button', { name: /add student/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Archive Aiman' })).toBeTruthy();

    // No email or password inputs for students
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByLabelText(/password/i)).toBeNull();

    // Preference toggles are >= 64px and info icon toggles short description
    const audioToggle = screen.getByRole('button', { name: /^audio prompts$/i });
    expect(audioToggle.style.minHeight).toBe('64px');

    const infoBtn = screen.getByRole('button', { name: 'Info about Audio Prompts' });
    fireEvent.click(infoBtn);
    expect(screen.getByText(/Reads activity instructions and spoken cues aloud/i)).toBeTruthy();
    fireEvent.click(infoBtn);
    expect(screen.queryByText(/Reads activity instructions and spoken cues aloud/i)).toBeNull();
  });

  it('allows ADMIN users to open the Add Student modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ students: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<StudentManagementPanel userRole="ADMIN" />);

    const addBtn = await screen.findByRole('button', { name: /add student/i });
    fireEvent.click(addBtn);
    expect(screen.getByRole('dialog', { name: 'Add Student Profile' })).toBeTruthy();
  });
});
