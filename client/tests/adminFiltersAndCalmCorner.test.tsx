import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_PREFERENCES, DEFAULT_SENSORY_CONFIG } from '@shared/models/index.js';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import { CalmModeProvider, ToastProvider } from '@ui/motion/index.js';
import { AdminManagementPanel } from '@ui/profile_management/AdminManagementPanel.js';
import { CalmCornerModal } from '@ui/learning_player/CalmCornerModal.js';

const MOCK_EDUCATORS: User[] = [
  {
    id: 'edu-active',
    username: 'amina',
    email: 'amina@ppdk.usm.my',
    fullName: 'Cikgu Amina',
    role: 'EDUCATOR',
    approvalStatus: 'APPROVED',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'edu-pending',
    username: 'pending_edu',
    email: 'pending@ppdk.usm.my',
    fullName: 'Pending Educator',
    role: 'EDUCATOR',
    approvalStatus: 'PENDING',
    isActive: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'edu-revoked',
    username: 'revoked_edu',
    email: 'revoked@ppdk.usm.my',
    fullName: 'Revoked Educator',
    role: 'EDUCATOR',
    approvalStatus: 'APPROVED',
    isActive: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const MOCK_STUDENTS: Student[] = [
  {
    id: 'stu-active',
    displayName: 'Aiman',
    ageGroup: '7-9',
    avatarColor: '#2563EB',
    isActive: true,
    assignedEducators: ['edu-active'],
    preferences: { ...DEFAULT_PREFERENCES },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'stu-unassigned',
    displayName: 'Bala',
    ageGroup: '7-9',
    avatarColor: '#10B981',
    isActive: true,
    assignedEducators: [],
    preferences: { ...DEFAULT_PREFERENCES },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'stu-revoked',
    displayName: 'Danial',
    ageGroup: '10-12',
    avatarColor: '#F59E0B',
    isActive: false,
    assignedEducators: [],
    preferences: { ...DEFAULT_PREFERENCES },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('AdminManagementPanel educator and learner access filters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters educators by Has access, Pending, and No access, and filters learners by access and assignment status', async () => {
    vi.spyOn(profileService, 'listEducators').mockResolvedValue(MOCK_EDUCATORS);
    vi.spyOn(profileService, 'listAllStudentsAdmin').mockResolvedValue(MOCK_STUDENTS);

    render(
      <ToastProvider>
        <AdminManagementPanel />
      </ToastProvider>,
    );

    const eduSection = screen.getByRole('region', { name: 'Educator Accounts' });
    const learnerSection = screen.getByRole('region', { name: 'Access Permissions' });

    await waitFor(() => {
      expect(within(eduSection).getByText('Cikgu Amina')).toBeTruthy();
      expect(
        within(learnerSection).getByText('Aiman', { selector: '.ms-mgmt-person-name' }),
      ).toBeTruthy();
    });

    // Educator filter: Has access
    fireEvent.click(within(eduSection).getByRole('button', { name: /Has access/i }));
    expect(within(eduSection).getByText('Cikgu Amina')).toBeTruthy();
    expect(within(eduSection).queryByText('Pending Educator')).toBeNull();
    expect(within(eduSection).queryByText('Revoked Educator')).toBeNull();

    // Educator filter: Pending
    fireEvent.click(within(eduSection).getByRole('button', { name: /Pending/i }));
    expect(within(eduSection).getByText('Pending Educator')).toBeTruthy();
    expect(within(eduSection).queryByText('Cikgu Amina')).toBeNull();

    // Educator filter: No access (rejected / revoked)
    fireEvent.click(within(eduSection).getByRole('button', { name: /No access/i }));
    expect(within(eduSection).getByText('Revoked Educator')).toBeTruthy();
    expect(within(eduSection).queryByText('Cikgu Amina')).toBeNull();

    // Learner filter: Revoked
    fireEvent.click(within(learnerSection).getByRole('button', { name: /Revoked/i }));
    expect(
      within(learnerSection).getByText('Danial', { selector: '.ms-mgmt-person-name' }),
    ).toBeTruthy();
    expect(
      within(learnerSection).queryByText('Aiman', { selector: '.ms-mgmt-person-name' }),
    ).toBeNull();

    // Learner filter: Unassigned
    fireEvent.click(within(learnerSection).getByRole('button', { name: /Unassigned/i }));
    expect(
      within(learnerSection).getByText('Bala', { selector: '.ms-mgmt-person-name' }),
    ).toBeTruthy();
    expect(
      within(learnerSection).queryByText('Aiman', { selector: '.ms-mgmt-person-name' }),
    ).toBeNull();

    // Learner search by educator name
    fireEvent.click(within(learnerSection).getByRole('button', { name: /^All/i }));
    fireEvent.change(within(learnerSection).getByLabelText('Filter learners'), {
      target: { value: 'Amina' },
    });
    expect(
      within(learnerSection).getByText('Aiman', { selector: '.ms-mgmt-person-name' }),
    ).toBeTruthy();
    expect(
      within(learnerSection).queryByText('Bala', { selector: '.ms-mgmt-person-name' }),
    ).toBeNull();
  });
});

describe('CalmCornerModal Box Breathing & Duolingo-styled fidget games', () => {
  it('renders Square Box breathing by default, switches to Polygon, tracks Bubble progress, and updates Clicker count', () => {
    const onResume = vi.fn();
    render(
      <CalmModeProvider>
        <CalmCornerModal
          studentName="Aiman"
          sensoryConfig={{
            ...DEFAULT_SENSORY_CONFIG,
            visual: { ...DEFAULT_SENSORY_CONFIG.visual, reduceMotion: false },
          }}
          favoriteBuddyCode={null}
          unlockedStickerCodes={[]}
          onResume={onResume}
        />
      </CalmModeProvider>,
    );

    // Box Breathing Square default + Polygon toggle
    expect(screen.getByTestId('box-breathing-stage')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Box breathing square/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Polygon/i }));
    expect(screen.getByRole('img', { name: /Polygon breathing hexagon/i })).toBeTruthy();

    // Tactile Bubbles progress bar & popping
    fireEvent.click(screen.getByRole('tab', { name: /Tactile Bubbles/i }));
    expect(screen.getByText('0 / 16 bubbles popped')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bubble 1' }));
    expect(screen.getByText('1 / 16 bubbles popped')).toBeTruthy();

    // Gentle Clicker counter & category switch
    fireEvent.click(screen.getByRole('tab', { name: /Gentle Clicker/i }));
    fireEvent.click(screen.getByRole('button', { name: /Vehicles/i }));
    const pad = screen.getByRole('button', { name: /Tap Rocket/i });
    fireEvent.click(pad);
    expect(screen.getByTestId('clicker-counter').textContent).toContain('1');
  });
});
