import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { Activity, Student, User } from '@shared/models/index.js';
import type { HydratedLearnerAssignment } from '@service/learner_auth/index.js';
import { CalmModeProvider, ToastProvider } from '@ui/motion/index.js';
import { EducatorShell, type WorkspaceTab } from '@ui/educator_dashboard/index.js';
import { LearnerHomeShell } from '@ui/learner_home/LearnerHomeShell.js';
import { progressService } from '@service/progress_service/index.js';
import { notificationService } from '@service/notification_service/index.js';
import { learnerAuthService } from '@service/learner_auth/index.js';
import { feedbackService } from '@service/feedback_service/index.js';

const MOCK_EDUCATOR: User = {
  id: 'edu-modern-1',
  username: 'amina',
  email: 'amina@ppdk.usm.my',
  fullName: 'Cikgu Amina',
  role: 'EDUCATOR',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const MOCK_ADMIN: User = {
  ...MOCK_EDUCATOR,
  id: 'admin-modern-1',
  username: 'admin',
  email: 'admin@mindspark.my',
  fullName: 'Admin MindSpark',
  role: 'ADMIN',
};

const MOCK_STUDENT: Student = {
  id: 'stu-modern-1',
  displayName: 'Aiman',
  ageGroup: '8',
  developmentalTier: 'PRIMARY',
  avatarColor: '#007aff',
  avatarEmoji: 'fox',
  isActive: true,
  assignedEducators: [],
  preferences: {
    audioEnabled: true,
    visualHighContrast: false,
    animationEnabled: true,
    difficulty: 'EASY',
    rewardsEnabled: true,
    celebrationSoundEnabled: true,
    sensoryLocked: false,
  },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const EMPTY_QUESTIONS = { EASY: [], MEDIUM: [], HARD: [] };

const MOCK_ACTIVITIES: Activity[] = [
  {
    id: 'act-1',
    code: 'LIT-01',
    title: 'Alphabet Match',
    type: 'LITERACY',
    description: 'Match uppercase and lowercase letters.',
    supportedDifficulties: ['EASY'],
    estimatedMinutes: 4,
    questionsByDifficulty: EMPTY_QUESTIONS,
    isActive: true,
  },
  {
    id: 'act-2',
    code: 'NUM-01',
    title: 'Counting Apples',
    type: 'NUMERACY',
    description: 'Count objects up to 10.',
    supportedDifficulties: ['EASY'],
    estimatedMinutes: 5,
    questionsByDifficulty: EMPTY_QUESTIONS,
    isActive: true,
  },
  {
    id: 'act-3',
    code: 'VIS-01',
    title: 'Shape Sorter',
    type: 'VISUAL_MATCHING',
    description: 'Sort shapes by colour and form.',
    supportedDifficulties: ['EASY'],
    estimatedMinutes: 4,
    questionsByDifficulty: EMPTY_QUESTIONS,
    isActive: true,
  },
];

const MOCK_ASSIGNMENTS: HydratedLearnerAssignment[] = [
  {
    id: 'asg-done',
    studentId: MOCK_STUDENT.id,
    activityId: 'act-1',
    assignedByEducatorId: MOCK_EDUCATOR.id,
    difficulty: 'EASY',
    status: 'COMPLETED',
    queueOrder: 1,
    assignedAt: '2026-02-01T08:00:00.000Z',
    activity: MOCK_ACTIVITIES[0],
  },
  {
    id: 'asg-current',
    studentId: MOCK_STUDENT.id,
    activityId: 'act-2',
    assignedByEducatorId: MOCK_EDUCATOR.id,
    difficulty: 'EASY',
    status: 'PENDING',
    queueOrder: 2,
    assignedAt: '2026-02-02T08:00:00.000Z',
    activity: MOCK_ACTIVITIES[1],
  },
  {
    id: 'asg-next',
    studentId: MOCK_STUDENT.id,
    activityId: 'act-3',
    assignedByEducatorId: MOCK_EDUCATOR.id,
    difficulty: 'EASY',
    status: 'PENDING',
    queueOrder: 3,
    assignedAt: '2026-02-03T08:00:00.000Z',
    activity: MOCK_ACTIVITIES[2],
  },
];

function mockMatchMedia(mobileMatches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === '(max-width: 767px)' ? mobileMatches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('MindSpark UI Modernisation (iOS 27 / macOS 26 & Duolingo Learning Path)', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof window.localStorage?.clear === 'function') {
      window.localStorage.clear();
    }
    if (typeof window.sessionStorage?.clear === 'function') {
      window.sessionStorage.clear();
    }
    vi.spyOn(progressService, 'getDashboardSummary').mockResolvedValue({
      weeklySummary: {
        completedActivitiesCount: 1,
        activeLearnersCount: 1,
        periodStart: '2026-02-01',
        periodEnd: '2026-02-07',
      },
      educatorsCount: 2,
      dailySessions: {
        startDate: '2026-02-01',
        endDate: '2026-02-07',
        totalCompleted: 1,
        days: [],
      },
      recentActivity: [],
      assignments: [],
      students: [MOCK_STUDENT],
      activities: MOCK_ACTIVITIES,
    });
    vi.spyOn(notificationService, 'getUnreadCount').mockResolvedValue(0);
  });

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it('renders macOS 26 grouped sidebar on desktop and omits the mobile bottom tab bar', async () => {
    mockMatchMedia(false);
    const onSelectTab = vi.fn();

    render(
      <CalmModeProvider>
        <ToastProvider>
          <EducatorShell
            user={MOCK_ADMIN}
            activeTab="admin"
            permissionNotice={null}
            onSelectTab={onSelectTab}
            onOpenLearner={vi.fn()}
            onLogout={vi.fn()}
            renderLearnersView={() => <div>Learners</div>}
            renderAdminView={() => <div>Admin panel</div>}
          />
        </ToastProvider>
      </CalmModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Workspace')).toBeTruthy();
    });
    expect(screen.getByText('Tools & Insights')).toBeTruthy();
    expect(screen.getByText('Administration')).toBeTruthy();
    expect(screen.queryByTestId('ios-mobile-tabbar')).toBeNull();
  });

  it('renders iOS 27 floating bottom tab bar on mobile viewports and switches tabs cleanly', async () => {
    mockMatchMedia(true);
    const onSelectTab = vi.fn<(tab: WorkspaceTab) => void>();

    render(
      <CalmModeProvider>
        <ToastProvider>
          <EducatorShell
            user={MOCK_EDUCATOR}
            activeTab="dashboard"
            permissionNotice={null}
            onSelectTab={onSelectTab}
            onOpenLearner={vi.fn()}
            onLogout={vi.fn()}
            renderLearnersView={() => <div>Learners</div>}
            renderAdminView={() => <div>Admin panel</div>}
          />
        </ToastProvider>
      </CalmModeProvider>,
    );

    const tabbar = await screen.findByTestId('ios-mobile-tabbar');
    fireEvent.click(within(tabbar).getByRole('button', { name: 'Learners' }));
    expect(onSelectTab).toHaveBeenCalledWith('students');

    fireEvent.click(within(tabbar).getByRole('button', { name: 'Reports' }));
    expect(onSelectTab).toHaveBeenCalledWith('reports');

    const moreBtn = within(tabbar).getByRole('button', { name: 'More' });
    expect(moreBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(moreBtn);
    expect(moreBtn.getAttribute('aria-expanded')).toBe('true');
  });

  it('renders the Duolingo-inspired Learning Path with Completed, Current, and Up next states and launches activities on click', async () => {
    vi.spyOn(learnerAuthService, 'listMyAssignments').mockResolvedValue(MOCK_ASSIGNMENTS);
    vi.spyOn(learnerAuthService, 'listMyVisualSchedules').mockResolvedValue([]);
    vi.spyOn(feedbackService, 'fetchStudentSummary').mockResolvedValue({
      studentId: MOCK_STUDENT.id,
      totalStars: 4,
      totalPoints: 40,
      badges: ['STAR_EXPLORER'],
      hasProvisionalRewards: false,
    });
    vi.spyOn(feedbackService, 'fetchTokenBoardFromServer').mockResolvedValue({
      studentId: MOCK_STUDENT.id,
      tokensEarned: 2,
      targetTokens: 5,
      goalLabel: 'Sticker break',
      goalsCompletedCount: 1,
      updatedAt: '2026-02-02T08:00:00.000Z',
    });
    vi.spyOn(feedbackService, 'fetchPraiseFromServer').mockResolvedValue(null);

    const onLaunchActivity = vi.fn();

    render(
      <CalmModeProvider>
        <ToastProvider>
          <LearnerHomeShell
            student={MOCK_STUDENT}
            onStudentUpdated={vi.fn()}
            onLaunchActivity={onLaunchActivity}
            onLogout={vi.fn()}
          />
        </ToastProvider>
      </CalmModeProvider>,
    );

    const pathSection = await screen.findByTestId('learner-learning-path');
    expect(within(pathSection).getByText('Your Learning Path')).toBeTruthy();
    expect(within(pathSection).getByText('1 of 3 activities completed')).toBeTruthy();

    const progressbar = within(pathSection).getByRole('progressbar', {
      name: 'Learning path progress',
    });
    expect(progressbar.getAttribute('aria-valuenow')).toBe('33');

    const doneNode = within(pathSection).getByRole('button', {
      name: 'Alphabet Match: Completed',
    });
    const currentNode = within(pathSection).getByRole('button', {
      name: 'Counting Apples: Current',
    });
    const nextNode = within(pathSection).getByRole('button', {
      name: 'Shape Sorter: Up next',
    });

    expect(currentNode.getAttribute('aria-current')).toBe('step');
    expect(doneNode).toBeTruthy();
    expect(nextNode).toBeTruthy();

    // Quick Stickers and Calm Corner pills are immediately accessible while activities remain
    expect(screen.getByRole('button', { name: /Sticker/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Calm Corner/i })).toBeTruthy();

    // Launching any teacher-assigned path node preserves teacher-controlled flexibility
    fireEvent.click(nextNode);
    expect(onLaunchActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        assignmentId: 'asg-next',
        activity: MOCK_ACTIVITIES[2],
      }),
    );
  });
});
