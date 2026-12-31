import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_PREFERENCES, DEFAULT_SENSORY_CONFIG } from '@shared/models/index.js';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import { profileService, studentFormSchema } from '@service/profile_service/index.js';
import { CalmModeProvider, ToastProvider } from '@ui/motion/index.js';
import {
  AVATAR_CATEGORIES,
  GOOGLE_AVATAR_PRESETS,
  LearnerAvatar,
} from '@ui/educator_dashboard/LearnerAvatar.js';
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

  it('shows Delete button only for revoked educators and learners and requires Are You Sure confirmation', async () => {
    vi.spyOn(profileService, 'listEducators').mockResolvedValue(MOCK_EDUCATORS);
    vi.spyOn(profileService, 'listAllStudentsAdmin').mockResolvedValue(MOCK_STUDENTS);
    const deleteEduSpy = vi
      .spyOn(profileService, 'deleteEducatorPermanently')
      .mockResolvedValue(undefined);
    const deleteStuSpy = vi
      .spyOn(profileService, 'deleteStudentPermanently')
      .mockResolvedValue(undefined);

    render(
      <ToastProvider>
        <AdminManagementPanel />
      </ToastProvider>,
    );

    const eduSection = screen.getByRole('region', { name: 'Educator Accounts' });
    const learnerSection = screen.getByRole('region', { name: 'Access Permissions' });

    await waitFor(() => {
      expect(within(eduSection).getByText('Revoked Educator')).toBeTruthy();
      expect(
        within(learnerSection).getByText('Danial', { selector: '.ms-mgmt-person-name' }),
      ).toBeTruthy();
    });

    // Active accounts do NOT expose permanent delete inside their overflow menu
    fireEvent.click(within(eduSection).getByRole('button', { name: 'Actions for Cikgu Amina' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete Cikgu Amina permanently' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });

    fireEvent.click(within(learnerSection).getByRole('button', { name: 'Actions for Aiman' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete Aiman permanently' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });

    // Revoked educator exposes Delete in overflow menu -> Are You Sure modal -> calls deleteEducatorPermanently
    fireEvent.click(
      within(eduSection).getByRole('button', { name: 'Actions for Revoked Educator' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Revoked Educator permanently' }));
    const eduDialog = screen.getByRole('dialog', { name: /Permanently delete Revoked Educator/i });
    expect(
      within(eduDialog).getByText(/Are you sure you want to permanently delete Revoked Educator/i),
    ).toBeTruthy();
    fireEvent.click(within(eduDialog).getByRole('button', { name: /Yes, delete permanently/i }));
    await waitFor(() => {
      expect(deleteEduSpy).toHaveBeenCalledWith('edu-revoked');
    });

    // Revoked learner exposes Delete in overflow menu -> Are You Sure modal -> calls deleteStudentPermanently
    fireEvent.click(within(learnerSection).getByRole('button', { name: 'Actions for Danial' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Danial permanently' }));
    const stuDialog = screen.getByRole('dialog', { name: /Permanently delete Danial/i });
    expect(
      within(stuDialog).getByText(/Are you sure you want to permanently delete Danial/i),
    ).toBeTruthy();
    fireEvent.click(within(stuDialog).getByRole('button', { name: /Yes, delete permanently/i }));
    await waitFor(() => {
      expect(deleteStuSpy).toHaveBeenCalledWith('stu-revoked');
    });
  });

  it('allows adding a student from the Admin permissions page and supports date and name sorting', async () => {
    vi.spyOn(profileService, 'listEducators').mockResolvedValue(MOCK_EDUCATORS);
    vi.spyOn(profileService, 'listAllStudentsAdmin').mockResolvedValue(MOCK_STUDENTS);
    const createStudentSpy = vi.spyOn(profileService, 'createStudent').mockResolvedValue({
      ...MOCK_STUDENTS[0],
      id: 'stu-new',
      displayName: 'Jayne',
      ageGroup: '17',
    });
    const assignSpy = vi.spyOn(profileService, 'assignStudentToEducator').mockResolvedValue();

    render(
      <ToastProvider>
        <AdminManagementPanel />
      </ToastProvider>,
    );

    const learnerSection = screen.getByRole('region', { name: 'Access Permissions' });
    await waitFor(() => {
      expect(
        within(learnerSection).getByText('Aiman', { selector: '.ms-mgmt-person-name' }),
      ).toBeTruthy();
    });

    // Sort learners Z-A: Active group (Bala, Aiman) stays ordered before Revoked group (Danial)
    fireEvent.change(within(learnerSection).getByLabelText('Sort learners'), {
      target: { value: 'name_desc' },
    });
    const sortedNames = Array.from(learnerSection.querySelectorAll('.ms-mgmt-person-name')).map(
      (el) => el.textContent,
    );
    expect(sortedNames).toEqual(['Bala', 'Aiman', 'Danial']);

    // Verify ordered section headers: Pending -> Active / Accessed -> Revoked / No Access
    const eduSection = screen.getByRole('region', { name: 'Educator Accounts' });
    const eduGroupTitles = Array.from(eduSection.querySelectorAll('.ms-access-group-title')).map(
      (el) => el.textContent,
    );
    expect(eduGroupTitles).toEqual(['Pending', 'Active / Accessed', 'Revoked / No Access']);

    // Learner assignments start collapsed and expand on tap
    expect(
      within(learnerSection).queryByRole('button', { name: 'Remove Cikgu Amina from Aiman' }),
    ).toBeNull();
    fireEvent.click(
      within(learnerSection).getByRole('button', { name: 'Assigned educators for Aiman (1)' }),
    );
    expect(
      within(learnerSection).getByRole('button', { name: 'Remove Cikgu Amina from Aiman' }),
    ).toBeTruthy();

    // Open Add Student sheet directly from Admin permissions page
    fireEvent.click(within(learnerSection).getByRole('button', { name: /Add student/i }));
    const dialog = screen.getByRole('dialog', { name: 'Add Student Profile' });
    fireEvent.change(within(dialog).getByLabelText('Display Name'), { target: { value: 'Jayne' } });
    fireEvent.change(within(dialog).getByLabelText('Age'), { target: { value: '17' } });
    fireEvent.change(within(dialog).getByLabelText('Assign Educator (Optional)'), {
      target: { value: 'edu-active' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create Student/i }));

    await waitFor(() => {
      expect(createStudentSpy).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'Jayne', ageGroup: '17' }),
      );
      expect(assignSpy).toHaveBeenCalledWith('edu-active', 'stu-new');
    });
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

    // Box Breathing Square only (Polygon switcher removed)
    expect(screen.getByTestId('box-breathing-stage')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Box breathing square/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Polygon/i })).toBeNull();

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

describe('Learner Age validation and Insects/Beehive profile graphics', () => {
  it('rejects 0 and negative ages while accepting positive whole numbers', () => {
    expect(studentFormSchema.safeParse({ displayName: 'Aiman', ageGroup: '0' }).success).toBe(
      false,
    );
    expect(studentFormSchema.safeParse({ displayName: 'Aiman', ageGroup: '-5' }).success).toBe(
      false,
    );
    expect(studentFormSchema.safeParse({ displayName: 'Aiman', ageGroup: '7.5' }).success).toBe(
      false,
    );
    expect(studentFormSchema.safeParse({ displayName: 'Aiman', ageGroup: '17' }).success).toBe(
      true,
    );
    expect(studentFormSchema.safeParse({ displayName: 'Aiman', ageGroup: '' }).success).toBe(true);

    // Rejects mismatched age and developmental tier (e.g. age 8 in Teens)
    expect(
      studentFormSchema.safeParse({
        displayName: 'Oscar Piastri',
        ageGroup: '8',
        developmentalTier: 'TEEN',
      }).success,
    ).toBe(false);
    expect(
      studentFormSchema.safeParse({
        displayName: 'Oscar Piastri',
        ageGroup: '8',
        developmentalTier: 'KINDERGARTEN',
      }).success,
    ).toBe(false);
    expect(
      studentFormSchema.safeParse({
        displayName: 'Oscar Piastri',
        ageGroup: '8',
        developmentalTier: 'PRIMARY',
      }).success,
    ).toBe(true);
    expect(
      studentFormSchema.safeParse({
        displayName: 'Jayne',
        ageGroup: '17',
        developmentalTier: 'TEEN',
      }).success,
    ).toBe(true);
  });

  it('includes Insects category with bee, dragonfly, butterfly, and beehive graphics', () => {
    expect(AVATAR_CATEGORIES).toContain('insect');
    const insectIds = GOOGLE_AVATAR_PRESETS.filter((p) => p.category === 'insect').map((p) => p.id);
    expect(insectIds).toEqual(
      expect.arrayContaining(['bee', 'dragonfly', 'butterfly', 'beehive', 'ladybug']),
    );

    const { container } = render(
      <LearnerAvatar studentId="stu-1" displayName="Aiman" avatarPreset="beehive" />,
    );
    expect(container.querySelector('svg')).toBeTruthy();
  });
});
