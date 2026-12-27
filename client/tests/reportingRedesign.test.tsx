import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Student, User } from '../src/shared/models/index.js';
import type { StudentProgressReport } from '../src/shared/types/index.js';
import {
  buildDeterministicNarrativeSummary,
  computeAssistanceBreakdown,
  countDistinctSessions,
  evaluateLearningGoals,
  summarizeStudentAccommodations,
  weightedPct,
  weightedRoundedPct,
  type ReportMetricAttemptInput,
} from '../src/shared/utils/reportingMetrics.js';
import { resolveReportWindow } from '../src/shared/utils/reportWindow.js';
import { ProgressReportsPanel } from '../src/ui/progress_reports/ProgressReportsPanel.js';
import { LearnerReport } from '../src/ui/progress_reports/LearnerReport.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import { ToastProvider } from '../src/ui/motion/index.js';

const MOCK_USER: User = {
  id: 'edu-1',
  username: 'cikgu_amina',
  email: 'amina@ppdk.usm.my',
  fullName: 'Loh Wei Chuen',
  role: 'EDUCATOR',
  approvalStatus: 'APPROVED',
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const AIMAN_STUDENT: Student = {
  id: 'stu-aiman',
  displayName: 'Aiman',
  ageGroup: '7-9',
  developmentalTier: 'PRIMARY',
  schoolLevel: 'Standard 2',
  audioCuesRequired: true,
  avatarColor: '#2563EB',
  isActive: true,
  assignedEducators: ['edu-1'],
  preferences: {
    audioEnabled: true,
    animationEnabled: false,
    difficulty: 'EASY',
    rewardsEnabled: true,
    celebrationSoundEnabled: false,
    visualHighContrast: false,
  },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function makeAimanFiveSessionsSixAttemptsReport(): StudentProgressReport {
  return {
    student: AIMAN_STUDENT,
    range: '30d',
    timeZone: 'Asia/Kuala_Lumpur',
    periodLabel: 'Last 30 days',
    periodStartDate: '2026-11-28',
    periodEndDate: '2026-12-27',
    generatedAt: '2026-12-27T12:28:00.000Z',
    summary: {
      studentId: 'stu-aiman',
      totalAttempts: 6,
      completedAttempts: 6,
      incompleteAttempts: 0,
      averageAccuracy: 81.8, // 9/11 response-weighted -> rounds to 82% (reconciles old 83% bug)
      weightedAccuracyPct: 81.8,
      completionRatePct: 100,
      totalCorrect: 9,
      totalQuestions: 11,
      totalRetries: 3,
      sessionsCount: 5, // 5 distinct sessions across 6 attempts
      notesCount: 2,
      totalStarsEarned: 10,
      independentCount: 9,
      knownAssistanceCount: 10,
      missingAssistanceCount: 1,
      independentRatePct: 90,
      retryResponsesCount: 2,
      scoredResponsesCount: 11,
      retryRatePct: 18.2,
    },
    rewards: {
      studentId: 'stu-aiman',
      totalStars: 10,
      totalPoints: 60,
      badges: ['BRAVE_LION', 'SUPER_FIRE_TRUCK'],
      hasProvisionalRewards: false,
    },
    categories: [
      {
        category: 'LITERACY',
        attemptsCount: 5,
        completedCount: 5,
        averageAccuracy: 80,
        totalCorrect: 8,
        totalQuestions: 10,
      },
      {
        category: 'NUMERACY',
        attemptsCount: 1,
        completedCount: 1,
        averageAccuracy: 100,
        totalCorrect: 1,
        totalQuestions: 1,
      },
    ],
    activities: [
      {
        activityId: 'act-lit-01',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        difficulty: 'EASY',
        attemptsCount: 5,
        completedCount: 5,
        latestAttemptId: 'att-6',
        latestAccuracy: 100,
        latestCorrectCount: 2,
        latestTotalQuestions: 2,
        bestAccuracy: 100,
        averageAccuracy: 80,
        totalCorrect: 8,
        totalQuestions: 10,
        accuracyTrendDelta: 50,
        lastAttemptAt: '2026-12-27T10:35:00.000Z',
      },
    ],
    sessions: [
      {
        key: 'sess-5',
        sessionId: 'sess-5',
        startedAt: '2026-12-27T12:27:00.000Z',
        attemptsCount: 2,
        completedCount: 2,
        correctCount: 3,
        totalQuestions: 3,
        averageAccuracy: 100,
        notesCount: 0,
        attemptIds: ['att-6', 'att-5'],
      },
    ],
    recentAttempts: [
      {
        attemptId: 'att-6',
        sessionId: 'sess-5',
        activityId: 'act-lit-01',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 2,
        totalQuestions: 2,
        retries: 0,
        startedAt: '2026-12-27T12:27:00.000Z',
        completedAt: '2026-12-27T12:28:00.000Z',
        educatorNotes: [],
      },
      {
        attemptId: 'att-5',
        sessionId: 'sess-5',
        activityId: 'act-num-01',
        activityCode: 'NUM-01',
        activityTitle: 'Counting Objects',
        activityType: 'NUMERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 1,
        totalQuestions: 1,
        retries: 0,
        startedAt: '2026-12-27T12:29:00.000Z',
        completedAt: '2026-12-27T12:30:00.000Z',
        educatorNotes: [],
      },
    ],
    homePracticeRecommendations: [
      {
        code: 'HOME-LIT-1',
        title: 'Everyday Object Picture-Word Walk',
        domain: 'Literacy',
        skillPractised: 'Literacy',
        estimatedMinutes: 5,
        description: 'Point to 3 familiar household items together.',
        materialsNeeded: 'Picture cards or household objects',
        adultSupportLevel: 'Offer short verbal prompts only if the learner pauses',
        approvedForParents: false,
      },
    ],
    homePracticeApprovedForParents: false,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  });
  tokenStorage.setSession('tok-1', 'ref-1', MOCK_USER);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Progress Reporting Integrity, Custom Date Windows & Redesigned UI', () => {
  it('calculates response-weighted accuracy (9/11 = 82%), distinct sessions across multiple activities, and excludes missing assistance from independence', () => {
    expect(weightedPct(9, 11)).toBe(81.8);
    expect(weightedRoundedPct(9, 11)).toBe(82);
    expect(weightedRoundedPct(0, 0)).toBeNull();

    const attempts: ReportMetricAttemptInput[] = [
      {
        id: 'a1',
        sessionId: 'sess-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letters',
        activityType: 'LITERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 80,
        correctCount: 8,
        totalQuestions: 10,
        retries: 2,
        startedAt: '2026-12-26T02:00:00.000Z',
        educatorNotes: [],
        responsesSummary: {
          totalResponses: 10,
          knownAssistanceResponses: 9,
          missingAssistanceResponses: 1, // Missing assistance must NOT count as independent
          independentResponses: 8,
          hintAssistedResponses: 1,
          guidedResponses: 0,
          retryResponses: 2,
        },
      },
      {
        id: 'a2',
        sessionId: 'sess-1', // Same session as a1
        activityId: 'num-1',
        activityCode: 'NUM-01',
        activityTitle: 'Counting',
        activityType: 'NUMERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 1,
        totalQuestions: 1,
        retries: 0,
        startedAt: '2026-12-26T02:04:00.000Z',
        educatorNotes: [],
        responsesSummary: {
          totalResponses: 1,
          knownAssistanceResponses: 1,
          missingAssistanceResponses: 0,
          independentResponses: 1,
          hintAssistedResponses: 0,
          guidedResponses: 0,
          retryResponses: 0,
        },
      },
    ];

    expect(countDistinctSessions(attempts, 'Asia/Kuala_Lumpur')).toBe(1);
    const breakdown = computeAssistanceBreakdown(attempts);
    expect(breakdown.correctResponses).toBe(9);
    expect(breakdown.totalScoredResponses).toBe(11);
    expect(breakdown.weightedAccuracyPct).toBe(81.8);
    expect(breakdown.independentResponses).toBe(9);
    expect(breakdown.knownAssistanceResponses).toBe(10);
    expect(breakdown.missingAssistanceResponses).toBe(1);
    expect(breakdown.independentRatePct).toBe(90);

    // Goal evaluation: 1 session cannot mark a goal GOAL_ACHIEVED even at 100%
    const goals = evaluateLearningGoals(
      [
        {
          id: 'g1',
          studentId: 'stu-aiman',
          title: 'Initial Consonant Matching',
          description: 'Identify consonants across familiar cards',
          targetMasteryPct: 80,
          status: 'ACTIVE',
          createdById: 'edu-1',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      attempts,
      'Asia/Kuala_Lumpur',
    );
    expect(goals[0].status).toBe('INSUFFICIENT_DATA');

    // Accommodations summary translates technical flags into plain language EN/BM
    const acc = summarizeStudentAccommodations(AIMAN_STUDENT);
    expect(acc.some((i) => i.labelEn.includes('Spoken instructions required'))).toBe(true);
    expect(acc.some((i) => i.labelMs.includes('Arahan suara diperlukan'))).toBe(true);

    // Custom date boundaries in Asia/Kuala_Lumpur
    const customWin = resolveReportWindow({
      startDate: '2026-12-20',
      endDate: '2026-12-27',
      timeZone: 'Asia/Kuala_Lumpur',
    });
    expect(customWin.kind).toBe('custom');
    expect(customWin.start?.toISOString()).toBe('2026-12-19T16:00:00.000Z');
    expect(customWin.end?.toISOString()).toBe('2026-12-27T16:00:00.000Z');
    expect(() =>
      resolveReportWindow({
        startDate: '2026-12-28',
        endDate: '2026-12-20',
        timeZone: 'Asia/Kuala_Lumpur',
      }),
    ).toThrow(/Start date/);

    // Deterministic zero-data narrative never fabricates observations
    const zeroNarrative = buildDeterministicNarrativeSummary({
      displayName: 'Danial',
      sessionsCount: 0,
      completedAttempts: 0,
      totalAttempts: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      assistance: computeAssistanceBreakdown([]),
      domains: [],
      goals: [],
    });
    expect(zeroNarrative.emergingSkills).toContain('Insufficient completed activity evidence');
  });

  it('renders streamlined ProgressReportsPanel with 4 summary metrics, search filter, custom dates, and single Exports menu', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          range: '30d',
          timeZone: 'Asia/Kuala_Lumpur',
          periodLabel: 'Last 30 days',
          generatedAt: '2026-12-27T12:28:00.000Z',
          totals: {
            activeLearnersCount: 2,
            totalLearnersCount: 3,
            sessionsCount: 8,
            completedAttempts: 10,
            totalAttempts: 11,
            observationsCount: 4,
          },
          learners: [
            {
              studentId: 'stu-aiman',
              displayName: 'Aiman',
              avatarColor: '#2563EB',
              ageGroup: '7-9',
              attemptsCount: 6,
              completedCount: 6,
              sessionsCount: 5,
              notesCount: 2,
              totalCorrect: 9,
              totalQuestions: 11,
              averageAccuracy: 81.8,
              lastAttemptAt: '2026-12-27T12:28:00.000Z',
              attemptsWithoutNotes: 4,
              goalProgressLabel: '1/2 goals achieved',
            },
            {
              studentId: 'stu-danial',
              displayName: 'Danial',
              avatarColor: '#B45309',
              ageGroup: '4-6',
              attemptsCount: 3,
              completedCount: 3,
              sessionsCount: 2,
              notesCount: 1,
              totalCorrect: 5,
              totalQuestions: 5,
              averageAccuracy: 100,
              lastAttemptAt: '2026-12-27T10:00:00.000Z',
              attemptsWithoutNotes: 2,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <ToastProvider>
        <ProgressReportsPanel user={MOCK_USER} />
      </ToastProvider>,
    );

    expect(await screen.findByText('Aiman')).toBeTruthy();
    expect(screen.getByText('Danial')).toBeTruthy();
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(screen.getByText('10 / 11')).toBeTruthy();

    // Single Exports menu consolidates Weekly Summary, Cohort PDF, and CSV
    expect(screen.queryByRole('menuitem', { name: 'Export CSV' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Exports/i }));
    expect(screen.getByRole('menuitem', { name: 'Export CSV' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Cohort Teaching PDF/i })).toBeTruthy();

    // Learner search filters rows cleanly
    const search = screen.getByLabelText('Search learners');
    fireEvent.change(search, { target: { value: 'Aiman' } });
    expect(screen.getByText('Aiman')).toBeTruthy();
    expect(screen.queryByText('Danial')).toBeNull();
  });

  it('renders LearnerReport with 5 academic KPI cards (82% for 9/11, 5 sessions), separated rewards, and parent-approval gate', async () => {
    const sampleReport = makeAimanFiveSessionsSixAttemptsReport();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(sampleReport), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <ToastProvider>
        <LearnerReport user={MOCK_USER} studentId="stu-aiman" range="30d" onBack={vi.fn()} />
      </ToastProvider>,
    );

    expect(await screen.findByText('Aiman')).toBeTruthy();
    // Reconciled 9/11 -> 82% (never 83%) and 5 sessions (never 6)
    expect(screen.getByText('82%')).toBeTruthy();
    expect(screen.getByText('9/11 correct responses')).toBeTruthy();
    expect(screen.getByText('6/6')).toBeTruthy();
    expect(screen.getByText('90%')).toBeTruthy();
    expect(screen.getByText('9/10 recorded')).toBeTruthy();
    expect(screen.getByText(/Motivation only, private to this learner/i)).toBeTruthy();

    // Switch to Parent Summary & Bahasa Melayu (zero IDs, teacher approval required notice before approval)
    fireEvent.click(screen.getByRole('tab', { name: 'Parent Summary' }));
    expect(
      screen.getByText(/Home practice activities will appear here once approved/i),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'BM' }));
    expect(
      await screen.findByText(/Cadangan aktiviti di rumah sedang menunggu pengesahan guru/i),
    ).toBeTruthy();
  });
});
