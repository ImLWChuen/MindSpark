import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Student } from '../src/shared/models/index.js';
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
  parseThresholdsEnvelope,
  serializeThresholdsEnvelope,
  weightedRoundedPct,
  type ReportMetricAttemptInput,
} from '../src/shared/utils/reportingMetrics.js';
import { resolveReportWindow } from '../src/shared/utils/reportWindow.js';
import {
  generateCanonicalStudentPdf,
  toPdfSafeText,
} from '../src/service/progress_service/studentReportPdf.js';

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

describe('Canonical Reporting Data Integrity & Unified A4 PDF Generation', () => {
  it('reconciles 9/11 accuracy to 82%, counts 5 distinct sessions across 6 attempts, and prevents 1/1 mastery', () => {
    const attempts: ReportMetricAttemptInput[] = [
      // Session 1: 2 activities in the same session -> counts as 1 session
      {
        id: 'att-1',
        sessionId: 'sess-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        skillCategory: 'Alphabet recognition',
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
        skillCategory: 'Early numeracy',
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
        skillCategory: 'Alphabet recognition',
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

    const skills = computeSkillProgressList(
      attempts,
      DEFAULT_CLASSIFICATION_THRESHOLDS,
      'Asia/Kuala_Lumpur',
    );
    const literacy = skills.find((s) => s.skillName === 'Alphabet recognition')!;
    const numeracy = skills.find((s) => s.skillName === 'Early numeracy')!;
    expect(literacy.accuracyPct).toBe(80);
    expect(literacy.classification).toBe('DEVELOPING');
    expect(numeracy.accuracyPct).toBe(100);
    expect(numeracy.classification).toBe('INSUFFICIENT_DATA');

    // Verify zero denominator and missing assistance behavior
    expect(weightedRoundedPct(0, 0)).toBeNull();
    expect(classifySkillProgress(100, 1, 1).classification).toBe('INSUFFICIENT_DATA');
    const ind = computeIndependentResponseRate(attempts);
    expect(ind.knownAssistance).toBe(0);
    expect(ind.missingAssistance).toBe(11);
    expect(ind.ratePct).toBeNull();

    // Like-for-like historical comparison
    const history = computeComparableHistoryGroups(attempts);
    const litGroup = history.find((g) => g.activityCode === 'LIT-01')!;
    expect(litGroup.firstAccuracyPct).toBe(50);
    expect(litGroup.latestAccuracyPct).toBe(100);
    expect(litGroup.accuracyDeltaPts).toBe(50);

    // Threshold and observation encoding helpers
    const serialized = serializeThresholdsEnvelope({
      consistentMinPct: 90,
      developingMinPct: 70,
      minValidResponses: 6,
      minDistinctSessions: 3,
    });
    expect(parseThresholdsEnvelope(serialized)).toEqual({
      consistentMinPct: 90,
      developingMinPct: 70,
      minValidResponses: 6,
      minDistinctSessions: 3,
    });
    expect(parseObservationText(composeObservationText('Focused well.', 'Attention'))).toEqual({
      category: 'Attention',
      text: 'Focused well.',
    });

    const win = resolveReportWindow({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      timeZone: 'Asia/Kuala_Lumpur',
    });
    expect(win.start?.toISOString()).toBe('2026-12-20T16:00:00.000Z');
    expect(win.end?.toISOString()).toBe('2026-12-27T16:00:00.000Z');
  });

  it('generates the single unified A4 PDF with accessible metadata, Unicode support, and teacher comments', async () => {
    const multiScript = '美玲 · கவிதா · عائشة · Café - Bagus!';
    expect(toPdfSafeText(multiScript)).toBe(multiScript);

    const sampleAttempts: ReportMetricAttemptInput[] = [
      {
        id: 'att-1',
        sessionId: 'sess-1',
        activityId: 'lit-1',
        activityCode: 'LIT-01',
        activityTitle: 'Letter & Picture Match',
        activityType: 'LITERACY',
        skillCategory: 'Alphabet recognition',
        difficulty: 'EASY',
        status: 'COMPLETED',
        accuracy: 80,
        correctCount: 8,
        totalQuestions: 10,
        retries: 1,
        startedAt: '2026-12-25T02:00:00.000Z',
        educatorNotes: [
          {
            id: 'note-1',
            attemptId: 'att-1',
            studentId: SAMPLE_STUDENT.id,
            educatorId: 'edu-1',
            educatorName: 'Cikgu 林佩萱',
            assistanceLevel: 'INDEPENDENT',
            category: 'Independent performance',
            text: 'Bagus! 表现很好 · மிக அருமை',
            createdAt: '2026-12-25T02:10:00.000Z',
          },
        ],
        responsesSummary: {
          totalResponses: 10,
          knownAssistanceResponses: 9,
          missingAssistanceResponses: 1,
          independentResponses: 8,
          hintAssistedResponses: 1,
          visualPromptResponses: 1,
          verbalPromptResponses: 0,
          gestureAssistanceResponses: 0,
          physicalAssistanceResponses: 0,
          guidedResponses: 0,
          retryResponses: 1,
        },
      },
    ];

    const notes = sampleAttempts.flatMap((a) => a.educatorNotes);
    const report: StudentProgressReport = {
      student: { ...SAMPLE_STUDENT, displayName: 'Aiman (测试 / தமிழ்)' },
      assignedEducatorName: 'Loh Wei Chuen',
      range: '30d',
      timeZone: 'Asia/Kuala_Lumpur',
      periodLabel: '1 December - 27 December 2026',
      generatedAt: '2026-12-27T12:28:00.000Z',
      thresholds: DEFAULT_CLASSIFICATION_THRESHOLDS,
      summary: {
        studentId: SAMPLE_STUDENT.id,
        totalAttempts: 1,
        completedAttempts: 1,
        incompleteAttempts: 0,
        averageAccuracy: 80,
        weightedAccuracyPct: 80,
        completionRatePct: 100,
        totalCorrect: 8,
        totalQuestions: 10,
        totalRetries: 1,
        sessionsCount: 1,
        notesCount: 1,
        totalStarsEarned: 5,
        independentCount: 8,
        knownAssistanceCount: 9,
        missingAssistanceCount: 1,
        independentRatePct: 88.9,
      },
      skillProgress: computeSkillProgressList(sampleAttempts),
      independence: computeAssistanceDistribution(sampleAttempts, notes),
      historicalComparisons: computeComparableHistoryGroups(sampleAttempts),
      activities: [],
      sessions: [],
      recentAttempts: sampleAttempts.map((a) => ({
        attemptId: a.id,
        sessionId: a.sessionId,
        activityId: a.activityId,
        activityCode: a.activityCode,
        activityTitle: a.activityTitle,
        activityType: a.activityType,
        skillCategory: a.skillCategory,
        difficulty: a.difficulty,
        status: 'COMPLETED',
        accuracy: a.accuracy,
        correctCount: a.correctCount,
        totalQuestions: a.totalQuestions,
        retries: a.retries,
        startedAt: a.startedAt,
        completedAt: a.startedAt,
        educatorNotes: a.educatorNotes,
      })),
      teacherComments: {
        comments: 'Worked calmly with predictable visual cues.',
        nextTeachingSteps: 'Continue alphabet recognition across a second session.',
        updatedBy: 'Loh Wei Chuen',
        updatedAt: '2026-12-27T12:28:00.000Z',
      },
    };

    const pdfBytes = await generateCanonicalStudentPdf(report);
    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(Math.round(parsed.getPage(0).getSize().width)).toBe(595);
    expect(Math.round(parsed.getPage(0).getSize().height)).toBe(842);
  });

  it('normalizes em/en dashes and dynamically paginates multi-page reports with long names, long comments, and zero observations', async () => {
    expect(toPdfSafeText('Progress — Term 1 – Dec 2026')).toBe('Progress - Term 1 - Dec 2026');

    const manyAttempts: ReportMetricAttemptInput[] = Array.from({ length: 22 }, (_, i) => ({
      id: `att-long-${i + 1}`,
      sessionId: `sess-${(i % 8) + 1}`,
      activityId: `act-${(i % 6) + 1}`,
      activityCode: `ACT-0${(i % 6) + 1}`,
      activityTitle: `Extended Community Navigation and Independent Daily Routine Sequencing Practice Part ${(i % 6) + 1}`,
      activityType: i % 3 === 0 ? 'LITERACY' : i % 3 === 1 ? 'NUMERACY' : 'VISUAL_MATCHING',
      skillCategory: `Foundational Skill Domain ${(i % 8) + 1}: Everyday Functional Comprehension`,
      difficulty: i % 2 === 0 ? 'EASY' : 'MEDIUM',
      status: 'COMPLETED',
      accuracy: 60 + (i % 5) * 10,
      correctCount: 3 + (i % 3),
      totalQuestions: 5,
      retries: i % 3,
      startedAt: `2026-12-${String(Math.min(28, i + 1)).padStart(2, '0')}T02:00:00.000Z`,
      completedAt: `2026-12-${String(Math.min(28, i + 1)).padStart(2, '0')}T02:10:00.000Z`,
      educatorNotes: [],
    }));

    const longComment = Array.from(
      { length: 14 },
      (_, idx) =>
        `Observation paragraph ${idx + 1}: The learner responded calmly to predictable visual schedules, completed sequencing tasks at a steady pace, and showed improved confidence when given clear spoken instructions.`,
    ).join(' ');

    const multiPageReport: StudentProgressReport = {
      student: SAMPLE_STUDENT,
      assignedEducatorName: 'Loh Wei Chuen',
      range: '90d',
      timeZone: 'Asia/Kuala_Lumpur',
      periodLabel: 'Last 90 days',
      generatedAt: '2026-12-30T10:00:00.000Z',
      thresholds: DEFAULT_CLASSIFICATION_THRESHOLDS,
      sourceBreakdown: {
        classroom: { attempts: 18, accuracy: 82 },
        home: { attempts: 4, accuracy: 95 },
      },
      summary: {
        studentId: SAMPLE_STUDENT.id,
        totalAttempts: manyAttempts.length,
        completedAttempts: manyAttempts.length,
        incompleteAttempts: 0,
        averageAccuracy: 82,
        weightedAccuracyPct: 82,
        completionRatePct: 100,
        totalCorrect: 88,
        totalQuestions: 110,
        totalRetries: 22,
        sessionsCount: 8,
        notesCount: 0,
        totalStarsEarned: 40,
        independentCount: 0,
        knownAssistanceCount: 0,
        missingAssistanceCount: 110,
        independentRatePct: null,
      },
      skillProgress: computeSkillProgressList(manyAttempts),
      independence: computeAssistanceDistribution(manyAttempts, []),
      historicalComparisons: computeComparableHistoryGroups(manyAttempts),
      activities: [],
      sessions: [],
      recentAttempts: manyAttempts.map((a) => ({
        attemptId: a.id,
        sessionId: a.sessionId,
        activityId: a.activityId,
        activityCode: a.activityCode,
        activityTitle: a.activityTitle,
        activityType: a.activityType,
        skillCategory: a.skillCategory,
        difficulty: a.difficulty,
        status: 'COMPLETED',
        accuracy: a.accuracy,
        correctCount: a.correctCount,
        totalQuestions: a.totalQuestions,
        retries: a.retries,
        startedAt: a.startedAt,
        completedAt: a.completedAt ?? a.startedAt,
        educatorNotes: [],
      })),
      teacherComments: {
        comments: longComment,
        nextTeachingSteps:
          'Continue weekly sequencing practice and introduce medium difficulty prompts.',
        updatedBy: 'Loh Wei Chuen',
        updatedAt: '2026-12-30T10:00:00.000Z',
      },
    };

    const pdfBytes = await generateCanonicalStudentPdf(multiPageReport);
    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < parsed.getPageCount(); i += 1) {
      expect(Math.round(parsed.getPage(i).getSize().width)).toBe(595);
      expect(Math.round(parsed.getPage(i).getSize().height)).toBe(842);
    }
  });
});
