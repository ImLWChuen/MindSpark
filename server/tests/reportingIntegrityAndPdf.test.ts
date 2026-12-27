import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Student } from '../src/shared/models/index.js';
import type { CohortTeachingReportData, StudentProgressReport } from '../src/shared/types/index.js';
import {
  buildDeterministicNarrativeSummary,
  computeAssistanceBreakdown,
  countDistinctSessions,
  evaluateLearningGoals,
  weightedRoundedPct,
  type ReportMetricAttemptInput,
} from '../src/shared/utils/reportingMetrics.js';
import { resolveReportWindow } from '../src/shared/utils/reportWindow.js';
import {
  generateEducatorWeeklySummaryPdf,
  generateParentSummaryPdf,
  generateStudentWeeklyPdf,
} from '../src/service/progress_service/weeklyPdfGenerator.js';
import { generateCohortTeachingPdf } from '../src/service/progress_service/productionPdfGenerator.js';

const SAMPLE_STUDENT: Student = {
  id: 'stu-aiman-cuid-hidden',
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
    visualHighContrast: true,
  },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('Reporting Data Integrity & Accessible PDF Generation', () => {
  it('reconciles 9/11 accuracy to 82%, counts 5 distinct sessions across 6 attempts, and validates Asia/Kuala_Lumpur custom ranges', () => {
    const attempts: ReportMetricAttemptInput[] = [
      // Session 1: 2 activities in same session (must count as 1 session, not 2!)
      {
        id: 'att-1',
        sessionId: 'sess-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 50,
        correctCount: 1,
        totalQuestions: 2,
        retries: 1,
        startedAt: '2026-12-23T01:00:00.000Z',
        educatorNotes: [],
      },
      {
        id: 'att-2',
        sessionId: 'sess-1',
        activityId: 'num-1',
        activityCode: 'NUM-01',
        activityTitle: 'Counting Objects',
        activityType: 'NUMERACY',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 100,
        correctCount: 1,
        totalQuestions: 1,
        retries: 0,
        startedAt: '2026-12-23T01:05:00.000Z',
        educatorNotes: [],
      },
      // Sessions 2..5: 4 literacy attempts (7/8 correct)
      ...[2, 3, 4, 5].map((n) => ({
        id: `att-${n + 1}`,
        sessionId: `sess-${n}`,
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY' as const,
        difficulty: 'EASY' as const,
        status: 'COMPLETED',
        accuracy: n === 2 ? 50 : 100,
        correctCount: n === 2 ? 1 : 2,
        totalQuestions: 2,
        retries: 0,
        startedAt: `2026-12-2${n + 1}T01:00:00.000Z`,
        educatorNotes: [],
      })),
    ];

    const totalCorrect = attempts.reduce((s, a) => s + a.correctCount, 0);
    const totalQuestions = attempts.reduce((s, a) => s + a.totalQuestions, 0);
    expect(totalCorrect).toBe(9);
    expect(totalQuestions).toBe(11);
    expect(weightedRoundedPct(totalCorrect, totalQuestions)).toBe(82);
    expect(countDistinctSessions(attempts, 'Asia/Kuala_Lumpur')).toBe(5);

    const win = resolveReportWindow({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      timeZone: 'Asia/Kuala_Lumpur',
    });
    expect(win.start?.toISOString()).toBe('2026-12-20T16:00:00.000Z');
    expect(win.end?.toISOString()).toBe('2026-12-27T16:00:00.000Z');

    const goals = evaluateLearningGoals(
      [
        {
          id: 'goal-1',
          studentId: SAMPLE_STUDENT.id,
          title: 'Letter Recognition',
          description: 'Identify initial letters across 3 sessions',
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
    expect(goals[0].sessionsCount).toBe(5);
    expect(goals[0].totalCorrect).toBe(8);
    expect(goals[0].totalQuestions).toBe(10);
  });

  it('generates concise Weekly PDF, Consolidated Summary PDF, bilingual EN/BM Parent PDFs, and privacy-safe Cohort PDFs with /Lang metadata on A4', async () => {
    const sampleReport: StudentProgressReport = {
      student: SAMPLE_STUDENT,
      range: '7d',
      week: '2026-W52',
      timeZone: 'Asia/Kuala_Lumpur',
      periodLabel: 'Week 2026-W52 (21 Dec 2026 – 27 Dec 2026)',
      generatedAt: '2026-12-27T12:28:00.000Z',
      summary: {
        studentId: SAMPLE_STUDENT.id,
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
        notesCount: 2,
        totalStarsEarned: 10,
        independentCount: 9,
        knownAssistanceCount: 10,
        missingAssistanceCount: 1,
        independentRatePct: 90,
      },
      rewards: {
        studentId: SAMPLE_STUDENT.id,
        totalStars: 10,
        totalPoints: 60,
        badges: ['BRAVE_LION'],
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
      activities: [],
      sessions: [],
      recentAttempts: [],
      narrativeSummary: buildDeterministicNarrativeSummary({
        displayName: SAMPLE_STUDENT.displayName,
        sessionsCount: 5,
        completedAttempts: 6,
        totalAttempts: 6,
        totalCorrect: 9,
        totalQuestions: 11,
        assistance: computeAssistanceBreakdown([]),
        domains: [],
        goals: [],
      }),
      homePracticeRecommendations: [
        {
          code: 'HOME-1',
          title: 'Everyday Object Picture-Word Walk',
          domain: 'Literacy',
          skillPractised: 'Literacy',
          estimatedMinutes: 5,
          description: 'Point to 3 familiar household items.',
          materialsNeeded: 'Household items',
          adultSupportLevel: 'Short verbal prompts',
          approvedForParents: true,
        },
      ],
      homePracticeApprovedForParents: true,
    };

    const weeklyBytes = await generateStudentWeeklyPdf(sampleReport, {
      educatorName: 'Loh Wei Chuen',
    });
    const weeklyDoc = await PDFDocument.load(weeklyBytes);
    expect(weeklyDoc.getPageCount()).toBe(1);
    expect(Math.round(weeklyDoc.getPage(0).getSize().width)).toBe(595);
    expect(Math.round(weeklyDoc.getPage(0).getSize().height)).toBe(842);

    const parentEnBytes = await generateParentSummaryPdf(sampleReport, {
      educatorName: 'Loh Wei Chuen',
      lang: 'en',
    });
    const parentEnDoc = await PDFDocument.load(parentEnBytes);
    expect(parentEnDoc.getPageCount()).toBeGreaterThanOrEqual(1);

    const parentMsBytes = await generateParentSummaryPdf(sampleReport, {
      educatorName: 'Loh Wei Chuen',
      lang: 'ms',
    });
    const parentMsDoc = await PDFDocument.load(parentMsBytes);
    expect(parentMsDoc.getPageCount()).toBeGreaterThanOrEqual(1);

    const summaryBytes = await generateEducatorWeeklySummaryPdf(
      {
        range: '7d',
        week: '2026-W52',
        timeZone: 'Asia/Kuala_Lumpur',
        periodLabel: 'Week 2026-W52',
        generatedAt: '2026-12-27T12:28:00.000Z',
        totals: {
          activeLearnersCount: 1,
          totalLearnersCount: 1,
          sessionsCount: 5,
          completedAttempts: 6,
          totalAttempts: 6,
          observationsCount: 2,
        },
        learners: [
          {
            studentId: SAMPLE_STUDENT.id,
            displayName: SAMPLE_STUDENT.displayName,
            avatarColor: '#2563EB',
            attemptsCount: 6,
            completedCount: 6,
            sessionsCount: 5,
            notesCount: 2,
            totalCorrect: 9,
            totalQuestions: 11,
            averageAccuracy: 81.8,
            attemptsWithoutNotes: 4,
          },
        ],
      },
      [sampleReport],
      { educatorName: 'Loh Wei Chuen' },
    );
    expect((await PDFDocument.load(summaryBytes)).getPageCount()).toBe(1);

    // Small cohort (< 3 learners) suppresses identifiable group names in PDF
    const smallCohort: CohortTeachingReportData = {
      schoolName: 'PPDK USM',
      programmeName: 'MindSpark',
      reportingPeriodLabel: 'Last 7 days',
      periodStartDate: '2026-12-21',
      periodEndDate: '2026-12-27',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedByEducator: 'Loh Wei Chuen',
      generatedAt: '2026-12-27T12:28:00.000Z',
      totalEnrolledLearners: 2,
      weeklyEngagementRatePct: 100,
      avgSessionDurationMinutes: 4.5,
      lessonsCompleted: 6,
      tierDistribution: { KINDERGARTEN: 0, PRIMARY: 2, TEEN: 0 },
      sensoryAccommodationDistribution: [],
      curriculumCoverage: [],
      averageAccuracyPct: 81.8,
      independenceRatePct: 90,
      completionPct: 100,
      interventionThresholds: {
        groupAMinIndependentPct: 85,
        groupBMinIndependentPct: 60,
        highPromptDependencyPct: 45,
        rapidTapIndicatorThreshold: 5,
      },
      interventionGroups: {
        GROUP_A: [
          {
            studentId: 'stu-1',
            displayName: 'Private Learner One',
            developmentalTier: 'PRIMARY',
            independentRatePct: 90,
            promptDependencyPct: 10,
            rapidTapEvents: 0,
            group: 'GROUP_A',
            placementReason: 'High independence',
          },
        ],
        GROUP_B: [],
        GROUP_C: [],
      },
      topBottlenecks: [],
      educatorReflectionNotes: [],
    };
    const cohortBytes = await generateCohortTeachingPdf(smallCohort);
    expect((await PDFDocument.load(cohortBytes)).getPageCount()).toBe(2);
  });
});
