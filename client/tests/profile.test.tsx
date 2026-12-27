import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import { StudentManagementPanel } from '../src/ui/profile_management/StudentManagementPanel.js';

const MOCK_STUDENTS: Student[] = [
  {
    id: 'stu-1',
    displayName: 'Aiman',
    ageGroup: '7-9',
    avatarColor: '#4285F4',
    isActive: true,
    preferences: { ...DEFAULT_PREFERENCES },
    assignedEducators: ['edu-1'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'stu-2',
    displayName: 'Mei Ling',
    ageGroup: '7-9',
    avatarColor: '#34A853',
    isActive: true,
    preferences: {
      ...DEFAULT_PREFERENCES,
      audioEnabled: false,
      difficulty: 'MEDIUM',
      visualHighContrast: true,
    },
    assignedEducators: ['edu-1'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('StudentManagementPanel (UC-02, UC-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders two-panel workspace, hides Add Student for educators, uses stepper/5-step controls, and rolls back failed preference saves', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: MOCK_STUDENTS }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/preferences') && init?.method === 'PUT') {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'Save failed' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="EDUCATOR" />);

    await waitFor(() => {
      expect(screen.getAllByText('Aiman').length).toBeGreaterThan(0);
    });

    // Educators cannot add students; they can edit and archive
    expect(screen.queryByRole('button', { name: /add student/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Aiman' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Archive Aiman' })).toBeTruthy();

    // No range sliders remain; uses Font Scale stepper and 5-step volume controls
    expect(document.querySelectorAll('input[type="range"]').length).toBe(0);
    expect(screen.getByRole('button', { name: 'Increase text size' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Decrease text size' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Narration Volume' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Tap Response Delay' })).toBeTruthy();

    // Single source of truth for High Contrast (no separate High-Contrast Mode toggle)
    expect(screen.queryByRole('button', { name: /^High-Contrast Mode$/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'High Contrast' })).toBeTruthy();

    // Archive requires confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Archive Aiman' }));
    expect(screen.getByRole('dialog', { name: 'Archive Aiman' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Archive Aiman' })).toBeNull();

    // Switching selected student updates right panel immediately
    fireEvent.click(screen.getByRole('button', { name: /^Mei Ling/i }));
    expect(screen.getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'High Contrast' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    // Preference toggle has >= 64px touch target and rolls back on server error
    const audioToggle = screen.getByRole('button', { name: /^Audio Prompts$/i });
    expect(audioToggle.style.minHeight).toBe('64px');
    expect(audioToggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(audioToggle);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    expect(audioToggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('prevents Gentle Animations and Reduce Motion conflict and allows ADMIN to open Add Student', async () => {
    let lastPutBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: [MOCK_STUDENTS[0]] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/preferences') && init?.method === 'PUT') {
        lastPutBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              preferences: {
                ...MOCK_STUDENTS[0].preferences,
                ...lastPutBody,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="ADMIN" />);

    const addBtn = await screen.findByRole('button', { name: /add student/i });
    fireEvent.click(addBtn);
    expect(screen.getByRole('dialog', { name: 'Add Student Profile' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Turning on Gentle Animations automatically sets reduceMotion=false
    const gentleBtn = screen.getByRole('button', { name: 'Gentle Animations' });
    fireEvent.click(gentleBtn);
    await waitFor(() => {
      expect(lastPutBody).not.toBeNull();
    });
    const payload = lastPutBody as unknown as {
      animationEnabled?: boolean;
      sensoryConfig?: { visual?: { reduceMotion?: boolean } };
    };
    expect(payload.animationEnabled).toBe(true);
    expect(payload.sensoryConfig?.visual?.reduceMotion).toBe(false);
  });

  it('toggles visual theme preview and prompts Save/Discard with 15s countdown before saving', async () => {
    let savedTheme: string | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: [MOCK_STUDENTS[0]] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/preferences') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          sensoryConfig?: { visual?: { theme?: string } };
        };
        savedTheme = body.sensoryConfig?.visual?.theme ?? null;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              preferences: {
                ...MOCK_STUDENTS[0].preferences,
                sensoryConfig: body.sensoryConfig,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="EDUCATOR" />);
    await waitFor(() => {
      expect(screen.getAllByText('Aiman').length).toBeGreaterThan(0);
    });

    // Toggle preview on and off
    const previewBtn = screen.getByRole('button', { name: 'Preview' });
    fireEvent.click(previewBtn);
    expect(screen.getByRole('region', { name: 'Visual theme preview' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide preview' }));
    expect(screen.queryByRole('region', { name: 'Visual theme preview' })).toBeNull();

    // Selecting Dark Slate shows 15s countdown prompt and does NOT save yet
    fireEvent.click(screen.getByRole('button', { name: 'Dark Slate' }));
    expect(screen.getByText(/Discarding in 15s/i)).toBeTruthy();
    expect(savedTheme).toBeNull();
    expect(screen.getByRole('region', { name: 'Visual theme preview' })).toBeTruthy();

    // Clicking Save persists the change
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(savedTheme).toBe('dark_slate');
    });
    expect(screen.queryByText(/Discarding in/i)).toBeNull();
  });

  it('allows selecting Google-style colour and Animal/Food/Items profile graphic and saves avatarColor + avatarEmoji', async () => {
    let patchedPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: MOCK_STUDENTS }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/students/stu-1') && init?.method === 'PATCH') {
        patchedPayload = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              student: {
                ...MOCK_STUDENTS[0],
                avatarColor: patchedPayload.avatarColor,
                avatarEmoji: patchedPayload.avatarEmoji,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="ADMIN" />);
    await waitFor(() => {
      expect(screen.getAllByText('Aiman').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Aiman' }));

    // Select green color swatch and Food -> Apple graphic
    fireEvent.click(screen.getByRole('button', { name: 'Select color #34A853' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Food' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apple' }));

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(patchedPayload?.avatarColor).toBe('#34A853');
      expect(patchedPayload?.avatarEmoji).toBe('apple');
    });
  });

  it('supports student photo upload controls and renders uploaded student image avatars', async () => {
    const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const studentsWithPhoto: Student[] = [
      { ...MOCK_STUDENTS[0], avatarEmoji: samplePhoto },
      MOCK_STUDENTS[1],
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/students') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ students: studentsWithPhoto }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const { container } = render(<StudentManagementPanel userRole="ADMIN" />);
    await waitFor(() => {
      expect(screen.getAllByText('Aiman').length).toBeGreaterThan(0);
    });

    // Uploaded image is rendered inside LearnerAvatar
    const imgs = Array.from(container.querySelectorAll('img')).filter(
      (img) => img.getAttribute('src') === samplePhoto,
    );
    expect(imgs.length).toBeGreaterThan(0);

    // Edit modal shows Upload photo and Remove photo buttons
    fireEvent.click(screen.getByRole('button', { name: 'Edit Aiman' }));
    expect(screen.getByRole('button', { name: 'Upload photo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
  });
});
