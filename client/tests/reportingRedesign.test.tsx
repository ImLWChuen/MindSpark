import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Student, User } from '../src/shared/models/index.js';
import type { StudentProgressReport } from '../src/shared/types/index.js';
import {
  DEFAULT_CLASSIFICATION_THRESHOLDS,
  classifySkillProgress,
  composeObservationText,
  computeAssistanceDistribution,
  computeComparableHistoryGroups,
  computeIndependentResponseRate,
  computeSkillProgressList,
  countDistinctSessions,
  parseObservationText,
  parseTeacherCommentEnvelope,
  serializeTeacherCommentEnvelope,
  weightedPct,
  weightedRoundedPct,
  type ReportMetricAttemptInput,
} from '../src/shared/utils/reportingMetrics.js';
import { resolveReportWindow } from '../src/shared/utils/reportWindow.js';
import { ProgressReportsPanel } from '../src/ui/progress_reports/ProgressReportsPanel.js';
import { LearnerReport } from '../src/ui/progress_reports/LearnerReport.js';
import {
  ComparisonDialog,
  sortAttemptsChronologically,
} from '../src/ui/progress_reports/ComparisonDialog.js';
import { AccuracyChart } from '../src/ui/progress_reports/AccuracyChart.js';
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

function makeAimanCanonicalReport(): StudentProgressReport {
  return {
    student: AIMAN_STUDENT,
    assignedEducatorName: 'Loh Wei Chuen',
    range: '30d',
    timeZone: 'Asia/Kuala_Lumpur',
    periodLabel: 'Last 30 days',
    periodStartDate: '2026-11-28',
    periodEndDate: '2026-12-27',
    generatedAt: '2026-12-27T12:28:00.000Z',
    thresholds: DEFAULT_CLASSIFICATION_THRESHOLDS,
    summary: {
      studentId: 'stu-aiman',
      totalAttempts: 6,
      completedAttempts: 6,
      incompleteAttempts: 0,
      averageAccuracy: 81.8,
      weightedAccuracyPct: 81.8,
      completionRatePct: 100,
      totalCorrect: 9,
      totalQuestions: 11,
      totalRetries: 3,
      sessionsCount: 5,
      notesCount: 1,
      totalStarsEarned: 10,
      independentCount: 9,
      knownAssistanceCount: 10,
      missingAssistanceCount: 1,
      independentRatePct: 90,
      retryResponsesCount: 2,
      scoredResponsesCount: 11,
      retryRatePct: 18.2,
    },
    skillProgress: [
      {
        skillKey: 'alphabet recognition',
        skillName: 'Alphabet recognition',
        attemptsCount: 5,
        completedCount: 5,
        sessionsCount: 5,
        totalCorrect: 8,
        totalQuestions: 10,
        accuracyPct: 80,
        classification: 'DEVELOPING',
        classificationLabel: 'Developing',
        sufficientEvidence: true,
        evidenceNote: 'Between 60% and 84% across 10 responses in 5 sessions',
        comparableDeltaPts: 50,
        comparableSessionsCount: 5,
      },
      {
        skillKey: 'early numeracy',
        skillName: 'Early numeracy',
        attemptsCount: 1,
        completedCount: 1,
        sessionsCount: 1,
        totalCorrect: 1,
        totalQuestions: 1,
        accuracyPct: 100,
        classification: 'INSUFFICIENT_DATA',
        classificationLabel: 'Insufficient observations',
        sufficientEvidence: false,
        evidenceNote: 'Requires at least 5 responses across 2 sessions (1 responses in 1 session)',
        comparableDeltaPts: null,
        comparableSessionsCount: 0,
      },
    ],
    independence: {
      totalScoredResponses: 11,
      correctResponses: 9,
      accuracyPct: 81.8,
      knownAssistanceResponses: 10,
      missingAssistanceResponses: 1,
      independentResponses: 9,
      independentRatePct: 90,
      visualPromptResponses: 1,
      verbalPromptResponses: 0,
      gestureAssistanceResponses: 0,
      physicalAssistanceResponses: 0,
      guidedRetryResponses: 0,
      retryResponses: 2,
      totalRetries: 3,
      retryRatePct: 18.2,
      educatorObservationCounts: {
        totalNotes: 1,
        independent: 1,
        verbalPrompt: 0,
        physicalGuidance: 0,
        fullAssistance: 0,
        byCategory: { 'Independent performance': 1 },
      },
    },
    historicalComparisons: [
      {
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        difficulty: 'EASY',
        attemptsCount: 5,
        completedCount: 5,
        firstAccuracyPct: 50,
        latestAccuracyPct: 100,
        accuracyDeltaPts: 50,
        sessions: [],
      },
    ],
    activities: [],
    sessions: [
      {
        key: 'sess-5',
        sessionId: 'sess-5',
        startedAt: '2026-12-27T12:27:00.000Z',
        attemptsCount: 1,
        completedCount: 1,
        correctCount: 1,
        totalQuestions: 1,
        averageAccuracy: 100,
        notesCount: 1,
        attemptIds: ['att-6'],
      },
    ],
    recentAttempts: [
      {
        attemptId: 'att-6',
        sessionId: 'sess-5',
        activityId: 'num-1',
        activityCode: 'NUM-01',
        activityTitle: 'Counting Objects',
        activityType: 'NUMERACY',
        skillCategory: 'Early numeracy',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 1,
        totalQuestions: 1,
        retries: 0,
        startedAt: '2026-12-27T12:27:00.000Z',
        completedAt: '2026-12-27T12:27:30.000Z',
        educatorNotes: [
          {
            id: 'note-1',
            attemptId: 'att-6',
            studentId: 'stu-aiman',
            educatorId: 'edu-1',
            educatorName: 'Loh Wei Chuen',
            assistanceLevel: 'INDEPENDENT',
            category: 'Independent performance',
            text: 'Counted accurately without prompts.',
            createdAt: '2026-12-27T12:28:00.000Z',
          },
        ],
      },
    ],
    teacherComments: {
      comments: 'Worked calmly throughout the session.',
      nextTeachingSteps: 'Collect additional numeracy observations.',
      updatedBy: 'Loh Wei Chuen',
      updatedAt: '2026-12-27T12:28:00.000Z',
    },
  };
}

describe('Canonical Student Progress Report — Deterministic Calculations & Unified UI', () => {
  beforeEach(() => {
    tokenStorage.setSession('tok-1', '', MOCK_USER);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
  });

  it('handles zero denominators as null and prevents single-response mastery classification', () => {
    expect(weightedPct(0, 0)).toBeNull();
    expect(weightedRoundedPct(0, 0)).toBeNull();
    expect(weightedRoundedPct(9, 11)).toBe(82);

    const insufficient = classifySkillProgress(100, 1, 1);
    expect(insufficient.classification).toBe('INSUFFICIENT_DATA');
    expect(insufficient.sufficientEvidence).toBe(false);

    const consistent = classifySkillProgress(90, 6, 3);
    expect(consistent.classification).toBe('CONSISTENT');
    expect(consistent.sufficientEvidence).toBe(true);

    const custom = classifySkillProgress(75, 4, 2, {
      consistentMinPct: 75,
      developingMinPct: 50,
      minValidResponses: 4,
      minDistinctSessions: 2,
    });
    expect(custom.classification).toBe('CONSISTENT');
  });

  it('excludes unrecorded assistance from independence rate and groups sessions cleanly', () => {
    const attempts: ReportMetricAttemptInput[] = [
      {
        id: 'a1',
        sessionId: 'sess-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Alphabet',
        activityType: 'LITERACY',
        skillCategory: 'Alphabet recognition',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 5,
        totalQuestions: 5,
        retries: 0,
        startedAt: '2026-12-23T01:00:00.000Z',
        educatorNotes: [],
        responsesSummary: {
          totalResponses: 5,
          knownAssistanceResponses: 3,
          missingAssistanceResponses: 2,
          independentResponses: 3,
          hintAssistedResponses: 0,
          guidedResponses: 0,
          retryResponses: 0,
        },
      },
      {
        id: 'a2',
        sessionId: 'sess-1',
        activityId: 'num-1',
        activityCode: 'NUM-01',
        activityTitle: 'Counting',
        activityType: 'NUMERACY',
        skillCategory: 'Early numeracy',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 1,
        totalQuestions: 1,
        retries: 0,
        startedAt: '2026-12-23T01:10:00.000Z',
        educatorNotes: [],
      },
    ];

    expect(countDistinctSessions(attempts, 'Asia/Kuala_Lumpur')).toBe(1);
    const ind = computeIndependentResponseRate(attempts);
    expect(ind.knownAssistance).toBe(3);
    expect(ind.missingAssistance).toBe(3); // 2 + 1 unrecorded
    expect(ind.ratePct).toBe(100); // never treats missing assistance as independent

    const dist = computeAssistanceDistribution(attempts, []);
    expect(dist.missingAssistanceResponses).toBe(3);

    const skills = computeSkillProgressList(attempts, undefined, 'Asia/Kuala_Lumpur');
    expect(skills.every((s) => s.classification === 'INSUFFICIENT_DATA')).toBe(true);

    const groups = computeComparableHistoryGroups(attempts);
    expect(groups).toHaveLength(2);
    expect(groups.every((g) => g.completedCount === 1)).toBe(true);
  });

  it('round-trips categorised observations and teacher comment envelopes without schema changes', () => {
    const encodedObs = composeObservationText(
      'Identified five objects accurately.',
      'Communication',
    );
    expect(parseObservationText(encodedObs)).toEqual({
      category: 'Communication',
      text: 'Identified five objects accurately.',
    });

    const encodedComments = serializeTeacherCommentEnvelope({
      comments: 'Good focus in quiet room.',
      nextTeachingSteps: 'Practise counting up to 10.',
      updatedBy: 'Loh Wei Chuen',
      updatedAt: '2026-12-27T12:00:00.000Z',
    });
    expect(parseTeacherCommentEnvelope(encodedComments)).toEqual({
      comments: 'Good focus in quiet room.',
      nextTeachingSteps: 'Practise counting up to 10.',
      updatedBy: 'Loh Wei Chuen',
      updatedAt: '2026-12-27T12:00:00.000Z',
    });

    const klWindow = resolveReportWindow({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      timeZone: 'Asia/Kuala_Lumpur',
    });
    expect(klWindow.start?.toISOString()).toBe('2026-12-20T16:00:00.000Z');
  });

  it('renders streamlined ProgressReportsPanel without duplicate PDF menus', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          range: '30d',
          timeZone: 'Asia/Kuala_Lumpur',
          periodLabel: 'Last 30 days',
          generatedAt: '2026-12-27T12:28:00.000Z',
          learners: [
            {
              studentId: 'stu-aiman',
              displayName: 'Aiman',
              avatarColor: '#2563EB',
              ageGroup: '7-9',
              attemptsCount: 6,
              completedCount: 6,
              sessionsCount: 5,
              notesCount: 1,
              totalCorrect: 9,
              totalQuestions: 11,
              averageAccuracy: 81.8,
              lastAttemptAt: '2026-12-27T12:27:00.000Z',
              attemptsWithoutNotes: 5,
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
    expect(screen.getByText('82%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Cohort Teaching PDF/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Weekly Summary PDF/i })).toBeNull();
  });

  it('renders canonical 5-section LearnerReport with Download PDF, thresholds modal, and editable teacher comments', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/comments') && init?.method === 'PATCH') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              teacherComments: {
                comments: 'Updated educator comment.',
                nextTeachingSteps: 'Continue counting practice.',
                updatedBy: 'Loh Wei Chuen',
                updatedAt: '2026-12-27T13:00:00.000Z',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeAimanCanonicalReport()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    render(
      <ToastProvider>
        <LearnerReport user={MOCK_USER} studentId="stu-aiman" range="30d" onBack={vi.fn()} />
      </ToastProvider>,
    );

    expect(await screen.findByText('Student Progress Report')).toBeTruthy();
    expect(screen.getByText('6/6')).toBeTruthy();
    expect(screen.getByText('82%')).toBeTruthy();
    expect(screen.getAllByText('90%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Alphabet recognition')).toBeTruthy();
    expect(screen.getAllByText('Early numeracy').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Insufficient observations')).toBeTruthy();
    expect(screen.getByText('Independent performance')).toBeTruthy();

    // Removed workflows & duplicate controls must NOT appear
    expect(screen.queryByText(/Parent Summary/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Weekly PDF/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /2-Page Progress PDF/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Print$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Thresholds$/i })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Configure rules/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Download PDF/i })).toHaveLength(1);

    // Save teacher comments
    const saveBtn = screen.getByRole('button', { name: /Save comments/i });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByText(/Comments saved/i)).toBeTruthy();
    });
  });

  it('sorts comparison attempts chronologically, renders open blue line chart without black polygons, and disables comparison for single-attempt activities', async () => {
    const outOfOrder = [
      {
        attemptId: 'att-3',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY' as const,
        difficulty: 'EASY' as const,
        status: 'COMPLETED' as const,
        accuracy: 100,
        correctCount: 2,
        totalQuestions: 2,
        retries: 0,
        startedAt: '2026-12-27T09:00:00.000Z',
        completedAt: '2026-12-27T09:05:00.000Z',
        educatorNotes: [],
      },
      {
        attemptId: 'att-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY' as const,
        difficulty: 'EASY' as const,
        status: 'COMPLETED' as const,
        accuracy: 50,
        correctCount: 1,
        totalQuestions: 2,
        retries: 1,
        startedAt: '2026-12-20T09:00:00.000Z',
        completedAt: '2026-12-20T09:04:00.000Z',
        educatorNotes: [],
      },
      {
        attemptId: 'att-2',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY' as const,
        difficulty: 'EASY' as const,
        status: 'COMPLETED' as const,
        accuracy: 75,
        correctCount: 3,
        totalQuestions: 4,
        retries: 0,
        startedAt: '2026-12-24T09:00:00.000Z',
        completedAt: '2026-12-24T09:04:00.000Z',
        educatorNotes: [],
      },
    ];

    const sorted = sortAttemptsChronologically(outOfOrder);
    expect(sorted.map((s) => s.attemptId)).toEqual(['att-1', 'att-2', 'att-3']);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          studentId: 'stu-aiman',
          activityId: 'lit-1',
          activityTitle: 'Letter & Picture Match',
          difficulty: 'EASY',
          sessions: outOfOrder,
          accuracyTrendDelta: 50,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { container } = render(
      <ComparisonDialog
        studentId="stu-aiman"
        studentName="Aiman"
        activityId="lit-1"
        activityTitle="Letter & Picture Match"
        difficulty="EASY"
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Improvement: \+50 percentage points/i)).toBeTruthy();
    const linePath = container.querySelector('path.pr-chart-line');
    expect(linePath).toBeTruthy();
    expect(linePath?.getAttribute('fill')).toBe('none');
    expect(linePath?.getAttribute('stroke')).toBe('#007AFF');
    expect(linePath?.getAttribute('d')).not.toContain('Z');

    const hitCircles = container.querySelectorAll('circle.pr-chart-hit');
    expect(hitCircles.length).toBe(3);
    hitCircles.forEach((circle) => {
      expect(circle.getAttribute('fill')).toBe('transparent');
    });

    // Insufficient chart data renders an informative empty state instead of an invalid line
    const emptyChart = render(<AccuracyChart points={[]} ariaLabel="Empty chart" />);
    expect(emptyChart.getByText(/At least two completed attempts are needed/i)).toBeTruthy();
  });
});
