import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '../src/shared/models/student.model.js';
import type { User } from '../src/shared/models/user.model.js';
import { AdminManagementPanel } from '../src/ui/profile_management/AdminManagementPanel.js';
import { ProfilePhotoCropModal } from '../src/ui/educator_dashboard/ProfilePhotoCropModal.js';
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
      expect(screen.getByText('Save failed')).toBeTruthy();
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
      if (url.includes('/consent')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              consent: {
                consentPhotoUsage: true,
                consentHomePractice: true,
                consentDataSharing: true,
                consentSignedAt: null,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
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
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Upload photo' })).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
  });
});

describe('ProfilePhotoCropModal (mobile touch & pinch-to-zoom)', () => {
  const origPointerEvent = window.PointerEvent;

  class FakePointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'touch';
    }
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: FakePointerEvent,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: origPointerEvent,
    });
  });

  function triggerImageLoad(width = 800, height = 600) {
    const previewImg = screen.getByAltText('Profile crop preview') as HTMLImageElement;
    Object.defineProperty(previewImg, 'naturalWidth', { configurable: true, value: width });
    Object.defineProperty(previewImg, 'naturalHeight', { configurable: true, value: height });
    fireEvent.load(previewImg);
    return previewImg;
  }

  it('supports touch drag, two-finger pinch-to-zoom, stepper buttons, reset, and saving cropped JPEG', () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();

    const mockCtx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/jpeg;base64,croppedTest123',
    );

    render(
      <ProfilePhotoCropModal
        imageSrc="data:image/png;base64,rawTest"
        isSaving={false}
        onCancel={onCancel}
        onSave={onSave}
      />,
    );

    const previewImg = triggerImageLoad(800, 600);
    const stage = screen.getByRole('application', { name: /Photo crop area/i });

    // Initial zoom label and disabled zoom out / reset
    expect(screen.getByText('Zoom (1.0×)')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Zoom out' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('button', { name: 'Reset' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    // Zoom in with + button so horizontal & vertical pan bounds open up
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('Zoom (1.2×)')).toBeTruthy();

    // Two-finger pinch-to-zoom gesture on the stage (distance doubles: 50px -> 100px => 2.4x)
    fireEvent.pointerDown(stage, {
      pointerId: 1,
      pointerType: 'touch',
      clientX: 100,
      clientY: 120,
    });
    fireEvent.pointerDown(stage, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 150,
      clientY: 120,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 200,
      clientY: 120,
    });
    expect(screen.getByText('Zoom (2.4×)')).toBeTruthy();

    // Release second finger and pan with remaining first finger
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 120 });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      pointerType: 'touch',
      clientX: 125,
      clientY: 140,
    });
    fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 125, clientY: 140 });
    expect(previewImg.style.transform).not.toBe('translate(calc(-50% + 0px), calc(-50% + 0px))');

    // Reset returns to 1.0x centered
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByText('Zoom (1.0×)')).toBeTruthy();
    expect(previewImg.style.transform).toBe('translate(calc(-50% + 0px), calc(-50% + 0px))');

    // Save emits cropped JPEG data URL
    fireEvent.click(screen.getByRole('button', { name: 'Save photo' }));
    expect(onSave).toHaveBeenCalledWith('data:image/jpeg;base64,croppedTest123');
  });

  it('scales crop stage down cleanly for narrow mobile viewports (320px)', () => {
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });

    render(
      <ProfilePhotoCropModal
        imageSrc="data:image/png;base64,rawTest"
        isSaving={false}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    const stage = screen.getByRole('application', { name: /Photo crop area/i }) as HTMLElement;
    expect(stage.style.width).toBe('232px');
    expect(stage.style.height).toBe('232px');

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
  });
});

describe('Admin access revocation for teachers and students', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows admin to revoke and restore educator access, revoke/restore learner access, and revoke all assigned educators', async () => {
    const educatorsState: User[] = [
      {
        id: 'edu-pending',
        username: 'pending_edu',
        fullName: 'Pending Educator',
        email: 'pending@ppdk.usm.my',
        role: 'EDUCATOR',
        isActive: false,
        approvalStatus: 'PENDING',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'edu-1',
        username: 'amina',
        fullName: 'Cikgu Amina',
        email: 'amina@ppdk.usm.my',
        role: 'EDUCATOR',
        isActive: true,
        approvalStatus: 'APPROVED',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const studentsState: Student[] = MOCK_STUDENTS.map((s) => ({
      ...s,
      assignedEducators: [...s.assignedEducators],
    }));

    const calledEndpoints: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      calledEndpoints.push(`${method} ${url}`);

      if (url.endsWith('/admin/educators') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ educators: educatorsState }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/students') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ students: studentsState }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/educators/edu-1/revoke') && method === 'POST') {
        educatorsState[1] = { ...educatorsState[1], isActive: false };
        return Promise.resolve(
          new Response(JSON.stringify({ educator: educatorsState[1] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/educators/edu-1/restore') && method === 'POST') {
        educatorsState[1] = { ...educatorsState[1], isActive: true, approvalStatus: 'APPROVED' };
        return Promise.resolve(
          new Response(JSON.stringify({ educator: educatorsState[1] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/students/stu-1/revoke') && method === 'POST') {
        studentsState[0] = { ...studentsState[0], isActive: false };
        return Promise.resolve(
          new Response(JSON.stringify({ student: studentsState[0] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/students/stu-1/restore') && method === 'POST') {
        studentsState[0] = { ...studentsState[0], isActive: true };
        return Promise.resolve(
          new Response(JSON.stringify({ student: studentsState[0] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/admin/students/stu-2/permissions/revoke-all') && method === 'POST') {
        studentsState[1] = { ...studentsState[1], assignedEducators: [] };
        return Promise.resolve(
          new Response(JSON.stringify({ student: studentsState[1] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<AdminManagementPanel />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Actions for Cikgu Amina' })).toBeTruthy();
    });

    // Pending educator is excluded from the Educator assignment select
    const eduSelect = screen.getByLabelText('Educator') as HTMLSelectElement;
    expect(Array.from(eduSelect.options).some((opt) => opt.textContent?.includes('Pending'))).toBe(
      false,
    );

    // Revoke educator access via 3-dot overflow menu + confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Cikgu Amina' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Revoke access for Cikgu Amina' }));
    const eduDialog = screen.getByRole('dialog', { name: 'Revoke access for Cikgu Amina' });
    expect(eduDialog).toBeTruthy();
    fireEvent.click(eduDialog.querySelector('button.ms-ws-btn--danger') as HTMLButtonElement);

    await waitFor(() => {
      expect(calledEndpoints.some((c) => c.endsWith('/admin/educators/edu-1/revoke'))).toBe(true);
    });

    // Restore educator access via 3-dot overflow menu
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Cikgu Amina' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore access for Cikgu Amina' }));
    await waitFor(() => {
      expect(calledEndpoints.some((c) => c.endsWith('/admin/educators/edu-1/restore'))).toBe(true);
    });

    // Revoke student access for Aiman via 3-dot overflow menu + confirmation, then restore
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Aiman' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Revoke learner access for Aiman' }));
    const stuDialog = screen.getByRole('dialog', { name: 'Revoke learner access for Aiman' });
    fireEvent.click(stuDialog.querySelector('button.ms-ws-btn--danger') as HTMLButtonElement);

    await waitFor(() => {
      expect(calledEndpoints.some((c) => c.endsWith('/admin/students/stu-1/revoke'))).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Aiman' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore learner access for Aiman' }));
    await waitFor(() => {
      expect(calledEndpoints.some((c) => c.endsWith('/admin/students/stu-1/restore'))).toBe(true);
    });

    // Revoke all educators for Mei Ling via 3-dot overflow menu
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Mei Ling' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Revoke all educators for Mei Ling' }));
    const revokeAllDialog = screen.getByRole('dialog', {
      name: 'Revoke all educators for Mei Ling',
    });
    fireEvent.click(revokeAllDialog.querySelector('button.ms-ws-btn--danger') as HTMLButtonElement);

    await waitFor(() => {
      expect(
        calledEndpoints.some((c) => c.endsWith('/admin/students/stu-2/permissions/revoke-all')),
      ).toBe(true);
    });
  });

  it('shows Revoke access and Restore access on Assigned Students for ADMIN users', async () => {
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
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    render(<StudentManagementPanel userRole="ADMIN" />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Revoke access for Aiman' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Revoke access for Aiman' }));
    expect(screen.getByRole('dialog', { name: 'Revoke access for Aiman' })).toBeTruthy();
  });
});
