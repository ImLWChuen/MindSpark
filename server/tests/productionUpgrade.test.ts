import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  classifyInterventionGroup,
  computeMasteryStatus,
  DEFAULT_SENSORY_CONFIG,
  deriveAssistanceClassification,
  deriveSuggestedTier,
  detectRapidTap,
  normalizeSensoryConfig,
  TIER_EXPERIENCE_CONFIG,
  validateStrictSensoryConfig,
  type DevelopmentalTier,
  type LearningEventRecord,
  type Student,
} from '@shared/models/index.js';
import type { CohortTeachingReportData, IndividualTwoPageReportData } from '@shared/types/index.js';
import { computeLiveLearnerStatus } from '@service/classroom_service/index.js';
import { reduceSessionLiveState } from '@service/telemetry_service/index.js';
import {
  buildStrengthsBasedInsights,
  computeBehavioralTelemetry,
  computeCurriculumAnalytics,
  TELEMETRY_OBSERVATION_NOTICE,
  type AnalyticsAttemptInput,
} from '@service/analytics_service/index.js';
import {
  generateCohortTeachingPdf,
  generateIndividualTwoPagePdf,
} from '@service/progress_service/productionPdfGenerator.js';
import { FieldEncryptionService } from '@infra/security/encryption.js';
import { signAssetUrlToken, verifyAssetUrlToken } from '@infra/authentication/index.js';
import {
  ALLOWED_ASSET_MIME_TYPES,
  sanitizeStorageSegment,
} from '@service/curriculum_service/index.js';

function percentile(samples: number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return Number(sorted[Math.max(0, Math.min(idx, sorted.length - 1))].toFixed(2));
}

function makeSyntheticStudent(id: string, name: string, tier: DevelopmentalTier): Student {
  return {
    id,
    displayName: name,
    ageGroup: tier === 'KINDERGARTEN' ? '4-6' : tier === 'PRIMARY' ? '7-12' : '13-17',
    developmentalTier: tier,
    avatarColor: '#0066CC',
    isActive: true,
    preferences: {
      audioEnabled: true,
      animationEnabled: false,
      difficulty: 'EASY',
      rewardsEnabled: true,
      celebrationSoundEnabled: false,
      visualHighContrast: false,
      sensoryConfig: DEFAULT_SENSORY_CONFIG,
      sensoryLocked: false,
    },
    assignedEducators: ['edu-synth-1'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Production Upgrade — Domain Rules, Analytics, Security & PDF NFRs', () => {
  it('derives developmental tiers accurately and enforces 64/48/44 px tier touch targets', () => {
    expect(deriveSuggestedTier('4-6')).toBe('KINDERGARTEN');
    expect(deriveSuggestedTier('5')).toBe('KINDERGARTEN');
    expect(deriveSuggestedTier('7-9')).toBe('PRIMARY');
    expect(deriveSuggestedTier('10-12')).toBe('PRIMARY');
    expect(deriveSuggestedTier('13-17')).toBe('TEEN');
    expect(deriveSuggestedTier('15')).toBe('TEEN');

    expect(TIER_EXPERIENCE_CONFIG.KINDERGARTEN.minTouchTargetPx).toBe(64);
    expect(TIER_EXPERIENCE_CONFIG.PRIMARY.minTouchTargetPx).toBe(48);
    expect(TIER_EXPERIENCE_CONFIG.TEEN.minTouchTargetPx).toBe(44);
    expect(TIER_EXPERIENCE_CONFIG.KINDERGARTEN.allowDragAndDrop).toBe(false);
    expect(TIER_EXPERIENCE_CONFIG.KINDERGARTEN.zeroTextDefault).toBe(true);
  });

  it('validates schema-versioned sensory config strictly and provides safe fallbacks', () => {
    const valid = validateStrictSensoryConfig(DEFAULT_SENSORY_CONFIG);
    expect(valid.valid).toBe(true);

    const invalid = validateStrictSensoryConfig({
      schemaVersion: 1,
      audio: { narrationVol: 150, sfxVol: -5, bgmVol: 0, toneProfile: 'loud_horn' },
      visual: {
        theme: 'neon_flash',
        fontFamily: 'Comic',
        fontScale: 3.5,
        reduceMotion: 'yes',
        focusMode: false,
      },
      motor: { inputMode: 'shake_only', tapDebounceMs: 50 },
    });
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      expect(invalid.errors.length).toBeGreaterThanOrEqual(7);
    }

    const clamped = normalizeSensoryConfig({
      audio: { narrationVol: 999, sfxVol: -20 },
      visual: { fontScale: 5.0, theme: 'invalid' },
      motor: { tapDebounceMs: 100 },
    });
    expect(clamped.audio.narrationVol).toBe(100);
    expect(clamped.audio.sfxVol).toBe(0);
    expect(clamped.visual.fontScale).toBe(2.0);
    expect(clamped.motor.tapDebounceMs).toBe(300);
  });

  it('classifies independent/hint-assisted/guided responses and detects rapid tapping (>4 taps in 2s)', () => {
    expect(deriveAssistanceClassification(1, false)).toBe('INDEPENDENT');
    expect(deriveAssistanceClassification(1, true)).toBe('HINT_ASSISTED');
    expect(deriveAssistanceClassification(2, false)).toBe('HINT_ASSISTED');
    expect(deriveAssistanceClassification(3, false)).toBe('GUIDED');

    let taps: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const check = detectRapidTap(taps, 1000 + i * 300);
      expect(check.triggered).toBe(false);
      taps = check.recentTaps;
    }
    const fifthTap = detectRapidTap(taps, 2200);
    expect(fifthTap.triggered).toBe(true);
  });

  it('computes Live Classroom Monitor statuses accurately (Active, Needs Prompt, Calm Corner, Complete)', () => {
    const now = Date.parse('2026-12-26T04:00:00.000Z');

    const active = computeLiveLearnerStatus(
      {
        studentId: 's1',
        sessionId: 'sess-1',
        currentCardRetries: 1,
        inCalmCorner: false,
        lastHeartbeatAt: '2026-12-26T03:59:45.000Z',
        hasCompletedRecentAssignment: false,
        hasPendingAssignments: true,
      },
      now,
    );
    expect(active.status).toBe('ACTIVE');
    expect(active.connectivity).toBe('ONLINE');

    const needsPromptIdle = computeLiveLearnerStatus(
      {
        studentId: 's2',
        sessionId: 'sess-2',
        currentCardRetries: 0,
        inCalmCorner: false,
        lastHeartbeatAt: '2026-12-26T03:59:00.000Z', // 60s idle > 45s
        hasCompletedRecentAssignment: false,
        hasPendingAssignments: true,
      },
      now,
    );
    expect(needsPromptIdle.status).toBe('NEEDS_PROMPT');

    const needsPromptRetries = computeLiveLearnerStatus(
      {
        studentId: 's3',
        sessionId: 'sess-3',
        currentCardRetries: 3,
        inCalmCorner: false,
        lastHeartbeatAt: '2026-12-26T03:59:55.000Z',
        hasCompletedRecentAssignment: false,
        hasPendingAssignments: true,
      },
      now,
    );
    expect(needsPromptRetries.status).toBe('NEEDS_PROMPT');

    const calm = computeLiveLearnerStatus(
      {
        studentId: 's4',
        sessionId: 'sess-4',
        currentCardRetries: 0,
        inCalmCorner: true,
        calmCornerEnteredAt: '2026-12-26T03:58:30.000Z',
        lastHeartbeatAt: '2026-12-26T03:59:55.000Z',
        hasCompletedRecentAssignment: false,
        hasPendingAssignments: true,
      },
      now,
    );
    expect(calm.status).toBe('IN_CALM_CORNER');
    expect(calm.calmCornerDurationSeconds).toBe(90);

    const complete = computeLiveLearnerStatus(
      {
        studentId: 's5',
        currentCardRetries: 0,
        inCalmCorner: false,
        hasCompletedRecentAssignment: true,
        hasPendingAssignments: false,
      },
      now,
    );
    expect(complete.status).toBe('LESSON_COMPLETE');
  });

  it('computes mastery heatmap, >40% class bottlenecks, behavioral telemetry, and configurable intervention groups', () => {
    // Mastery definitions
    expect(computeMasteryStatus(null, 0)).toBe('NOT_STARTED');
    expect(computeMasteryStatus(45, 2)).toBe('EMERGING');
    expect(computeMasteryStatus(65, 2)).toBe('DEVELOPING');
    expect(computeMasteryStatus(90, 1)).toBe('DEVELOPING'); // Only 1 session -> cannot be MASTERED yet
    expect(computeMasteryStatus(85, 2)).toBe('MASTERED');

    const s1 = makeSyntheticStudent('s-1', 'Synthetic Learner A', 'KINDERGARTEN');
    const s2 = makeSyntheticStudent('s-2', 'Synthetic Learner B', 'PRIMARY');
    const s3 = makeSyntheticStudent('s-3', 'Synthetic Learner C', 'TEEN');

    const attempts: AnalyticsAttemptInput[] = [
      {
        id: 'att-1',
        sessionId: 'sess-a1',
        studentId: s1.id,
        activityId: 'act-1',
        activityCode: 'LIT-01',
        activityTitle: 'Phonics Match',
        activityType: 'LITERACY',
        status: 'COMPLETED',
        accuracy: 100,
        retries: 0,
        startedAt: '2026-12-20T01:30:00.000Z', // 09:30 MYT (Morning)
        completedAt: '2026-12-20T01:35:00.000Z',
        responses: [
          {
            questionId: 'card-1',
            isCorrect: true,
            retryCount: 0,
            assistanceType: 'INDEPENDENT',
            hintUsed: false,
          },
          {
            questionId: 'card-2',
            isCorrect: true,
            retryCount: 0,
            assistanceType: 'INDEPENDENT',
            hintUsed: false,
          },
        ],
      },
      {
        id: 'att-2',
        sessionId: 'sess-a2',
        studentId: s1.id,
        activityId: 'act-1',
        activityCode: 'LIT-01',
        activityTitle: 'Phonics Match',
        activityType: 'LITERACY',
        status: 'COMPLETED',
        accuracy: 100,
        retries: 0,
        startedAt: '2026-12-21T01:30:00.000Z',
        completedAt: '2026-12-21T01:34:00.000Z',
        responses: [
          {
            questionId: 'card-1',
            isCorrect: true,
            retryCount: 0,
            assistanceType: 'INDEPENDENT',
            hintUsed: false,
          },
          {
            questionId: 'card-2',
            isCorrect: true,
            retryCount: 1,
            assistanceType: 'HINT_ASSISTED',
            hintUsed: true,
          },
        ],
      },
      {
        id: 'att-3',
        sessionId: 'sess-b1',
        studentId: s2.id,
        activityId: 'act-1',
        activityCode: 'LIT-01',
        activityTitle: 'Phonics Match',
        activityType: 'LITERACY',
        status: 'COMPLETED',
        accuracy: 50,
        retries: 3,
        startedAt: '2026-12-21T02:00:00.000Z',
        completedAt: '2026-12-21T02:06:00.000Z',
        responses: [
          {
            questionId: 'card-1',
            isCorrect: true,
            retryCount: 0,
            assistanceType: 'INDEPENDENT',
            hintUsed: false,
          },
          {
            questionId: 'card-2',
            isCorrect: false,
            retryCount: 3,
            assistanceType: 'GUIDED',
            hintUsed: true,
          },
        ],
      },
    ];

    const events: LearningEventRecord[] = [
      {
        id: 'ev-row-1',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: s2.id,
        sessionId: 'sess-b1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-21T02:02:00.000Z',
        receivedAtUtc: '2026-12-21T02:02:01.000Z',
        eventType: 'rapid_tap_detected',
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      {
        id: 'ev-row-2',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: s2.id,
        sessionId: 'sess-b1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-21T02:03:00.000Z',
        receivedAtUtc: '2026-12-21T02:03:01.000Z',
        eventType: 'calm_corner_enter',
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      {
        id: 'ev-row-3',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: s2.id,
        sessionId: 'sess-b1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-21T02:04:00.000Z',
        receivedAtUtc: '2026-12-21T02:04:01.000Z',
        eventType: 'calm_corner_exit',
        latencyMs: 60_000,
        payload: { durationSeconds: 60 },
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
    ];

    const curriculum = computeCurriculumAnalytics({
      students: [s1, s2, s3],
      standards: [
        {
          id: 'std-1',
          frameworkId: 'fw-1',
          code: 'LIT-01-PHONICS',
          domain: 'Literacy',
          skill: 'Letter & Sound Recognition',
          description: 'Identify letters',
          isActive: true,
        },
      ],
      activityMappings: [{ id: 'map-1', activityId: 'act-1', standardId: 'std-1' }],
      activities: [{ id: 'act-1', code: 'LIT-01', title: 'Phonics Match', type: 'LITERACY' }],
      attempts,
      events,
      plannedAssignmentsCount: 4,
      completedAssignmentsCount: 3,
      schoolSetting: {
        masteredMinPct: 80,
        developingMinPct: 50,
        masteredMinSessions: 2,
        bottleneckThresholdPct: 40,
      },
      periodStart: '2026-12-01',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
    });

    // s1 had 3/4 = 75% independent across 2 sessions -> DEVELOPING
    expect(curriculum.heatmap[0].cells[0].status).toBe('DEVELOPING');
    // s3 had 0 attempts -> NOT_STARTED
    expect(curriculum.heatmap[2].cells[0].status).toBe('NOT_STARTED');
    // card-2 had 2/2 learners needing hints/retries = 100% > 40% -> bottleneck #1
    expect(curriculum.topBottlenecks).toHaveLength(1);
    expect(curriculum.topBottlenecks[0].cardId).toBe('card-2');
    expect(curriculum.topBottlenecks[0].affectedClassPct).toBe(100);

    const behavioral = computeBehavioralTelemetry({
      students: [s1, s2],
      attempts,
      events,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
    });
    expect(behavioral.observationNotice).toBe(TELEMETRY_OBSERVATION_NOTICE);
    expect(behavioral.totals.independentCorrect).toBe(4);
    expect(behavioral.totals.hintAssistedCorrect).toBe(1);
    expect(behavioral.totals.guidedRetries).toBe(1);
    expect(behavioral.totals.rapidTapEvents).toBe(1);
    expect(behavioral.totals.calmCornerBreaks).toBe(1);
    expect(behavioral.totals.avgCalmCornerSeconds).toBe(60);

    // Intervention grouping defaults
    expect(
      classifyInterventionGroup({
        independentRatePct: 90,
        promptDependencyPct: 10,
        rapidTapEvents: 0,
        stalledSessions: 0,
      }).group,
    ).toBe('GROUP_A');
    expect(
      classifyInterventionGroup({
        independentRatePct: 72,
        promptDependencyPct: 28,
        rapidTapEvents: 1,
        stalledSessions: 0,
      }).group,
    ).toBe('GROUP_B');
    expect(
      classifyInterventionGroup({
        independentRatePct: 86,
        promptDependencyPct: 50,
        rapidTapEvents: 0,
        stalledSessions: 0,
      }).group,
    ).toBe('GROUP_C');
  });

  it('generates Report A as EXACTLY 2 A4 pages under 5s p95 and 30-learner Report B under 15s', async () => {
    const insights = buildStrengthsBasedInsights({
      displayName: 'Synthetic Learner 1',
      skillMastery: [
        {
          standardId: 'std-1',
          domain: 'Literacy',
          skill: 'Letter & Sound Recognition',
          sessionsAttempted: 3,
          rawAccuracyPct: 95,
          independentRatePct: 88,
          status: 'MASTERED',
          trend: 'UP',
        },
      ],
      scaffolding: { independentCorrect: 14, hintAssistedCorrect: 2, guidedRetries: 1 },
      calmCornerBreaks: 2,
      completedSessions: 3,
    });

    const baseReportA: IndividualTwoPageReportData = {
      schoolName: 'PPDK Universiti Sains Malaysia (USM)',
      programmeName: 'MindSpark Inclusive Digital Learning Programme',
      studentId: 'synth-stu-001',
      displayName: 'Synthetic Learner Aiman (测试 / தமிழ்)',
      developmentalTier: 'PRIMARY',
      reportingPeriodLabel: 'Last 30 days',
      periodStartDate: '2026-11-27',
      periodEndDate: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedByEducator: 'Cikgu Amina',
      generatedAt: '2026-12-26T04:00:00.000Z',
      activeSensoryAccommodations: DEFAULT_SENSORY_CONFIG,
      strengthsInsights: insights,
      skillMasteryTable: Array.from({ length: 8 }, (_, idx) => ({
        standardId: `std-${idx + 1}`,
        domain: idx % 2 === 0 ? 'Literacy' : 'Numeracy',
        skill: `Skill Benchmark ${idx + 1}`,
        sessionsAttempted: 2 + (idx % 3),
        rawAccuracyPct: 85,
        independentRatePct: 82,
        status: 'MASTERED',
        trend: 'UP',
      })),
      scaffoldingBreakdown: {
        independentCorrect: 14,
        hintAssistedCorrect: 2,
        guidedRetries: 1,
        promptDependencyPct: 17.6,
      },
      optimalLearningWindow: {
        sufficientData: true,
        label: 'Morning (07:00–11:59)',
        sampleCount: 12,
        independentRatePct: 91.7,
      },
      calmCornerSummary: {
        selfInitiatedBreaks: 2,
        totalBreaks: 2,
        avgRecoverySeconds: 75,
      },
      interactionComparison: {
        currentRapidTapCount: 1,
        previousRapidTapCount: 3,
        currentStalledCount: 0,
        previousStalledCount: 1,
      },
      educatorObservations: [
        {
          createdAt: '2026-12-24T02:00:00.000Z',
          assistanceLevel: 'INDEPENDENT',
          text: 'Focused calmly and completed cards independently.',
          educatorName: 'Cikgu Amina',
        },
      ],
      homePracticeActivities: [
        {
          id: 'hp-1',
          code: 'HOME-1',
          title: 'Everyday Object Picture-Word Walk',
          description: 'Point to 3 familiar household items together.',
          domain: 'Literacy',
          estimatedMinutes: 5,
          isActive: true,
        },
        {
          id: 'hp-2',
          code: 'HOME-2',
          title: 'Snack One-to-One Counting',
          description: 'Count 3–6 fruit pieces aloud calmly.',
          domain: 'Numeracy',
          estimatedMinutes: 5,
          isActive: true,
        },
      ],
    };

    const reportATimesMs: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const start = performance.now();
      const bytes = await generateIndividualTwoPagePdf({
        ...baseReportA,
        studentId: `synth-stu-${i + 1}`,
      });
      reportATimesMs.push(performance.now() - start);
      const parsed = await PDFDocument.load(bytes);
      expect(parsed.getPageCount()).toBe(2);
      const { width, height } = parsed.getPage(0).getSize();
      expect(Math.round(width)).toBe(595);
      expect(Math.round(height)).toBe(842);
    }
    const reportAP95 = percentile(reportATimesMs, 95);
    expect(reportAP95).toBeLessThan(5000);

    // 30-learner synthetic cohort report (Report B)
    const learners30 = Array.from({ length: 30 }, (_, idx) => ({
      studentId: `cohort-stu-${idx + 1}`,
      displayName: `Synthetic Learner ${idx + 1}`,
      developmentalTier: (['KINDERGARTEN', 'PRIMARY', 'TEEN'] as const)[idx % 3],
      independentRatePct: 45 + (idx % 55),
      promptDependencyPct: 10 + (idx % 40),
      rapidTapEvents: idx % 4,
      group: (idx % 3 === 0 ? 'GROUP_A' : idx % 3 === 1 ? 'GROUP_B' : 'GROUP_C') as
        'GROUP_A' | 'GROUP_B' | 'GROUP_C',
      placementReason: 'Deterministic benchmark classification.',
    }));

    const cohortData: CohortTeachingReportData = {
      schoolName: 'PPDK Universiti Sains Malaysia (USM)',
      programmeName: 'MindSpark Inclusive Digital Learning Programme',
      reportingPeriodLabel: 'Last 30 days',
      periodStartDate: '2026-11-27',
      periodEndDate: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedByEducator: 'Cikgu Amina',
      generatedAt: '2026-12-26T04:00:00.000Z',
      totalEnrolledLearners: 30,
      weeklyEngagementRatePct: 90,
      avgSessionDurationMinutes: 5.4,
      lessonsCompleted: 96,
      tierDistribution: { KINDERGARTEN: 10, PRIMARY: 10, TEEN: 10 },
      sensoryAccommodationDistribution: [
        { label: 'Theme: soft_cream', count: 18 },
        { label: 'Reduced Motion', count: 24 },
      ],
      curriculumCoverage: [
        {
          activityId: 'act-1',
          activityCode: 'LIT-01',
          activityTitle: 'Letter & Picture Match',
          domain: 'Literacy',
          attemptsCount: 60,
          completedCount: 54,
          averageAccuracyPct: 84,
          independentRatePct: 79,
          completionPct: 90,
          hintOrRetryLearnerPct: 33,
        },
      ],
      averageAccuracyPct: 84,
      independenceRatePct: 79,
      completionPct: 90,
      interventionThresholds: {
        groupAMinIndependentPct: 85,
        groupBMinIndependentPct: 60,
        highPromptDependencyPct: 45,
        rapidTapIndicatorThreshold: 5,
      },
      interventionGroups: {
        GROUP_A: learners30.filter((l) => l.group === 'GROUP_A'),
        GROUP_B: learners30.filter((l) => l.group === 'GROUP_B'),
        GROUP_C: learners30.filter((l) => l.group === 'GROUP_C'),
      },
      topBottlenecks: [],
      educatorReflectionNotes: ['Consistent calm pacing improved Morning window independence.'],
    };

    const cohortStart = performance.now();
    const cohortBytes = await generateCohortTeachingPdf(cohortData);
    const cohortMs = performance.now() - cohortStart;
    const cohortDoc = await PDFDocument.load(cohortBytes);
    // All 30 learners paginate cleanly across continuation pages without silent truncation
    expect(cohortDoc.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(cohortMs).toBeLessThan(15000);
  });

  it('reduces out-of-order telemetry events deterministically without wiping earlier live-state fields', () => {
    const events = [
      {
        eventId: crypto.randomUUID(),
        studentId: 's1',
        sessionId: 'sess-1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-26T04:01:00.000Z',
        clientSeq: 3,
        eventType: 'calm_corner_exit' as const,
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      {
        eventId: crypto.randomUUID(),
        studentId: 's1',
        sessionId: 'sess-1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-26T04:00:05.000Z',
        clientSeq: 1,
        eventType: 'attempt_wrong' as const,
        attemptNumber: 3,
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      {
        eventId: crypto.randomUUID(),
        studentId: 's1',
        sessionId: 'sess-1',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-26T04:00:15.000Z',
        clientSeq: 2,
        eventType: 'calm_corner_enter' as const,
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
    ];

    const reduced = reduceSessionLiveState(events);
    expect(reduced).not.toBeNull();
    expect(reduced!.currentActivityId).toBe('act-1');
    expect(reduced!.currentCardId).toBe('card-2');
    // Retry count from attempt_wrong (attemptNumber: 3) is preserved even though calm_corner_exit came last
    expect(reduced!.currentCardRetries).toBe(3);
    expect(reduced!.inCalmCorner).toBe(false);
    expect(reduced!.calmCornerEnteredAt).toBeNull();
    expect(reduced!.lastHeartbeatAt.toISOString()).toBe('2026-12-26T04:01:00.000Z');
  });

  it('avoids double-counting saved responses vs telemetry events, parses calm durationSeconds without latencyMs, and avoids ungrounded zero-session insights', () => {
    const stu = makeSyntheticStudent('s-rec', 'Reconciled Learner', 'PRIMARY');
    const attempts: AnalyticsAttemptInput[] = [
      {
        id: 'att-rec-1',
        sessionId: 'sess-rec-1',
        studentId: stu.id,
        activityId: 'act-1',
        activityCode: 'LIT-01',
        activityTitle: 'Phonics Match',
        activityType: 'LITERACY',
        status: 'COMPLETED',
        accuracy: 100,
        retries: 1,
        startedAt: '2026-12-21T02:00:00.000Z',
        completedAt: '2026-12-21T02:05:00.000Z',
        responses: [
          {
            questionId: 'card-1',
            isCorrect: true,
            retryCount: 1,
            assistanceType: 'HINT_ASSISTED',
            hintUsed: true,
          },
        ],
      },
    ];
    const events: LearningEventRecord[] = [
      // Duplicate telemetry for the already-saved card-1 -> must NOT double-count
      {
        id: 'ev-r1',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: stu.id,
        sessionId: 'sess-rec-1',
        lessonId: 'act-1',
        cardId: 'card-1',
        timestampUtc: '2026-12-21T02:01:00.000Z',
        receivedAtUtc: '2026-12-21T02:01:01.000Z',
        eventType: 'attempt_wrong',
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      {
        id: 'ev-r2',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: stu.id,
        sessionId: 'sess-rec-1',
        lessonId: 'act-1',
        cardId: 'card-1',
        timestampUtc: '2026-12-21T02:01:10.000Z',
        receivedAtUtc: '2026-12-21T02:01:11.000Z',
        eventType: 'hint_used',
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      // Unsaved in-progress card-2 in a second session -> SHOULD be counted in behavioral telemetry
      {
        id: 'ev-r3',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: stu.id,
        sessionId: 'sess-rec-2',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-21T02:10:00.000Z',
        receivedAtUtc: '2026-12-21T02:10:01.000Z',
        eventType: 'attempt_correct',
        attemptNumber: 1,
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
      // Calm Corner exit with payload.durationSeconds only (no latencyMs)
      {
        id: 'ev-r4',
        eventId: crypto.randomUUID(),
        schemaVersion: 1,
        studentId: stu.id,
        sessionId: 'sess-rec-2',
        lessonId: 'act-1',
        cardId: 'card-2',
        timestampUtc: '2026-12-21T02:12:00.000Z',
        receivedAtUtc: '2026-12-21T02:12:01.000Z',
        eventType: 'calm_corner_exit',
        payload: { durationSeconds: 75 },
        activeSensorySnapshot: DEFAULT_SENSORY_CONFIG,
      },
    ];

    const curr = computeCurriculumAnalytics({
      students: [stu],
      standards: [],
      activityMappings: [],
      activities: [{ id: 'act-1', code: 'LIT-01', title: 'Phonics Match', type: 'LITERACY' }],
      attempts,
      events,
      plannedAssignmentsCount: 1,
      completedAssignmentsCount: 1,
      schoolSetting: {
        masteredMinPct: 80,
        developingMinPct: 50,
        masteredMinSessions: 2,
        bottleneckThresholdPct: 40,
      },
      periodStart: '2026-12-01',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
    });
    expect(curr.thresholds.bottleneckThresholdPct).toBe(40);
    // card-1 had 1 saved retry and 1 saved hint; duplicate telemetry events must not double them
    expect(curr.topBottlenecks[0]?.avgRetries).toBe(1);
    expect(curr.topBottlenecks[0]?.hintUsageCount).toBe(1);

    const beh = computeBehavioralTelemetry({
      students: [stu],
      attempts,
      events,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-26',
      timeZone: 'Asia/Kuala_Lumpur',
      generatedAt: '2026-12-26T04:00:00.000Z',
    });
    expect(beh.byLearner[0].hintAssistedCorrect).toBe(1);
    expect(beh.byLearner[0].independentCorrect).toBe(1); // from unsaved sess-rec-2 card-2
    expect(beh.byLearner[0].guidedRetries).toBe(0); // duplicate attempt_wrong on saved card-1 ignored
    expect(beh.byLearner[0].avgCalmCornerSeconds).toBe(75);

    const zeroInsights = buildStrengthsBasedInsights({
      displayName: 'Zero Sessions Learner',
      skillMastery: [],
      scaffolding: { independentCorrect: 0, hintAssistedCorrect: 0, guidedRetries: 0 },
      calmCornerBreaks: 0,
      completedSessions: 0,
    });
    expect(zeroInsights[2]).toContain('No completed sessions or Calm Corner breaks');
    expect(zeroInsights[2]).not.toContain('without needing');
  });

  it('verifies AES-256-GCM envelope encryption with key rotation, signed asset tokens, and 100% RLS coverage', () => {
    const key1 = crypto.randomBytes(32).toString('base64');
    const key2 = crypto.randomBytes(32).toString('base64');

    const disabledCipher = new FieldEncryptionService();
    expect(disabledCipher.isEnabled()).toBe(false);
    expect(disabledCipher.encrypt('plain-note')).toBe('plain-note');

    const cipherV1 = new FieldEncryptionService({ primaryKeyBase64: key1 });
    expect(cipherV1.isEnabled()).toBe(true);
    const encrypted = cipherV1.encrypt('Sensitive accommodation observation');
    expect(encrypted.startsWith('enc:v1:')).toBe(true);
    expect(encrypted).not.toContain('Sensitive');
    expect(cipherV1.decrypt(encrypted)).toBe('Sensitive accommodation observation');

    // Key rotation: primary=key2, previous=[key1] decrypts old ciphertext seamlessly
    const cipherV2 = new FieldEncryptionService({
      primaryKeyBase64: key2,
      previousKeysBase64: [key1],
    });
    expect(cipherV2.decrypt(encrypted)).toBe('Sensitive accommodation observation');

    // Signed asset URL token security
    const { token, expiresAt } = signAssetUrlToken({
      assetId: 'asset-123',
      actorId: 'edu-1',
    });
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());
    const verified = verifyAssetUrlToken(token);
    expect(verified.assetId).toBe('asset-123');
    expect(() => verifyAssetUrlToken(`${token}tampered`)).toThrow();

    // Asset upload MIME & safe filename sanitization
    expect(ALLOWED_ASSET_MIME_TYPES.PHOTO).toContain('image/png');
    expect(ALLOWED_ASSET_MIME_TYPES.PHOTO).not.toContain('text/html');
    expect(sanitizeStorageSegment('../../etc/passwd <script>')).toBe('etc-passwd-script');

    // Verify 100% of Prisma models have ENABLE ROW LEVEL SECURITY in supabase-rls.sql
    const schemaText = fs.readFileSync(path.resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8');
    const rlsText = fs.readFileSync(path.resolve(process.cwd(), 'prisma/supabase-rls.sql'), 'utf8');
    const modelMatches = Array.from(schemaText.matchAll(/^model\s+(\w+)\s+\{/gm)).map((m) => m[1]);
    expect(modelMatches.length).toBeGreaterThanOrEqual(30);
    for (const modelName of modelMatches) {
      expect(rlsText).toContain(`ALTER TABLE "public"."${modelName}" ENABLE ROW LEVEL SECURITY;`);
    }
  });
});
