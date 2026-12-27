/**
 * server/src/service/analytics_service
 * Responsibility: Deterministic server-side analytics for:
 *  - View B: Curriculum & Progress Analytics (Skill Mastery Heatmap, Term Pacing, Top 3 Bottlenecks)
 *  - View C: Behavioral & Sensory Telemetry (Independence/Prompt Dependency, Rapid-Tap, Stalled, Time-of-Day, Sensory Context)
 *  - Report A: Individual 2-Page Progress Report Data Builder
 *  - Report B: Class/Cohort Teaching Report Data Builder (configurable A/B/C intervention grouping)
 *
 * All metrics are calculated from persisted events and attempts using Asia/Kuala_Lumpur for date grouping
 * and strictly neutral, non-clinical language.
 */
import {
  BOTTLENECK_THRESHOLD_PCT,
  classifyInterventionGroup,
  computeMasteryStatus,
  DEFAULT_INTERVENTION_THRESHOLDS,
  DEFAULT_SENSORY_CONFIG,
  deriveAssistanceClassification,
  type ActivityCurriculumMapRecord,
  type CurriculumStandard,
  type DevelopmentalTier,
  type EducatorNote,
  type HomePracticeActivityRecord,
  type InterventionThresholds,
  type LearningEventRecord,
  type SchoolSettingRecord,
  type SkillMasteryCell,
  type Student,
  type UserRole,
} from '@shared/models/index.js';
import type {
  BehavioralTelemetryResponse,
  CohortInterventionLearner,
  CohortTeachingReportData,
  CurriculumAnalyticsResponse,
  IndividualTwoPageReportData,
  LearningBottleneckItem,
  MasteryHeatmapRow,
  ModulePerformanceItem,
  SensoryContextSummaryItem,
  TimeOfDayBucket,
} from '@shared/types/index.js';
import {
  DEFAULT_REPORT_TIMEZONE,
  getLocalDateKeyInTimeZone,
  resolveReportWindow,
} from '@shared/utils/reportWindow.js';
import { countDistinctSessions, weightedPct } from '@shared/utils/reportingMetrics.js';
import type { IActivityRepository, IStudentRepository } from '@data/repositories/index.js';
import { PrismaTelemetryRepository } from '@data/repositories/telemetry.repositories.js';
import {
  PrismaCatalogRepository,
  PrismaCurriculumRepository,
} from '@data/repositories/classroom.repositories.js';
import { prisma } from '@data/database_adapter/index.js';
import { config } from '@infra/configuration/index.js';
import { ForbiddenError, NotFoundError } from '@infra/error_handling/index.js';
import { fieldEncryption } from '@infra/security/encryption.js';

export const TELEMETRY_OBSERVATION_NOTICE =
  'System interaction observations only — these measurements reflect device responses and scaffolding usage, not a clinical diagnosis.';

function round1(val: number): number {
  return Number(val.toFixed(1));
}

function extractCalmDurationSeconds(ev: LearningEventRecord): number {
  const sec = ev.payload?.durationSeconds;
  if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) {
    return sec;
  }
  if (typeof ev.latencyMs === 'number' && Number.isFinite(ev.latencyMs) && ev.latencyMs > 0) {
    return ev.latencyMs / 1000;
  }
  return 0;
}

function getLocalHourInTimeZone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hourPart = parts.find((p) => p.type === 'hour')?.value;
    const h = Number(hourPart);
    return Number.isFinite(h) ? h % 24 : date.getUTCHours();
  } catch {
    return date.getUTCHours();
  }
}

export interface AnalyticsAttemptInput {
  id: string;
  sessionId?: string | null;
  studentId: string;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: string;
  status: string;
  accuracy: number;
  correctCount?: number;
  totalQuestions?: number;
  retries: number;
  startedAt: string;
  completedAt?: string | null;
  responses: Array<{
    questionId: string;
    isCorrect: boolean;
    retryCount: number;
    assistanceType?: string;
    hintUsed?: boolean;
  }>;
}

export interface PureCurriculumAnalyticsInput {
  students: Student[];
  standards: CurriculumStandard[];
  activityMappings: ActivityCurriculumMapRecord[];
  activities: Array<{ id: string; code: string; title: string; type: string }>;
  attempts: AnalyticsAttemptInput[];
  events: LearningEventRecord[];
  plannedAssignmentsCount: number;
  completedAssignmentsCount: number;
  schoolSetting: Pick<
    SchoolSettingRecord,
    'masteredMinPct' | 'developingMinPct' | 'masteredMinSessions' | 'bottleneckThresholdPct'
  >;
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  generatedAt: string;
}

/**
 * Pure deterministic calculator for View B — Curriculum & Progress Analytics.
 */
export function computeCurriculumAnalytics(
  input: PureCurriculumAnalyticsInput,
): CurriculumAnalyticsResponse {
  const standardsByActivity = new Map<string, CurriculumStandard[]>();
  const standardById = new Map(input.standards.map((s) => [s.id, s]));

  for (const mapping of input.activityMappings) {
    const std = standardById.get(mapping.standardId);
    if (!std) continue;
    const list = standardsByActivity.get(mapping.activityId) ?? [];
    list.push(std);
    standardsByActivity.set(mapping.activityId, list);
  }

  // Fallback synthetic standard columns when DB has activities without mappings
  const columns =
    input.standards.length > 0
      ? input.standards.map((s) => ({
          standardId: s.id,
          code: s.code,
          domain: s.domain,
          skill: s.skill,
        }))
      : [
          { standardId: 'domain:LITERACY', code: 'LIT', domain: 'Literacy', skill: 'Literacy' },
          { standardId: 'domain:NUMERACY', code: 'NUM', domain: 'Numeracy', skill: 'Numeracy' },
          {
            standardId: 'domain:VISUAL_MATCHING',
            code: 'VIS',
            domain: 'Visual Perception',
            skill: 'Visual Matching',
          },
        ];

  const heatmap: MasteryHeatmapRow[] = input.students.map((student) => {
    const stuAttempts = input.attempts
      .filter((a) => a.studentId === student.id)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

    const cells: SkillMasteryCell[] = columns.map((col) => {
      const matchingAttempts = stuAttempts.filter((att) => {
        if (col.standardId.startsWith('domain:')) {
          return `domain:${att.activityType}` === col.standardId;
        }
        const mapped = standardsByActivity.get(att.activityId) ?? [];
        return mapped.some((m) => m.id === col.standardId);
      });

      const distinctSessions = new Set(
        matchingAttempts.map(
          (a) =>
            a.sessionId ??
            `day:${getLocalDateKeyInTimeZone(new Date(a.startedAt), input.timeZone)}`,
        ),
      ).size;

      const allResponses = matchingAttempts.flatMap((a) => a.responses);
      const totalResp = allResponses.length;
      const rawCorrect = allResponses.filter((r) => r.isCorrect).length;
      const independentCorrect = allResponses.filter((r) => {
        if (!r.isCorrect) return false;
        const cls =
          r.assistanceType ?? deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed));
        return cls === 'INDEPENDENT';
      }).length;

      const rawAccuracyPct = totalResp > 0 ? round1((rawCorrect / totalResp) * 100) : null;
      const independentRatePct =
        totalResp > 0 ? round1((independentCorrect / totalResp) * 100) : null;

      let trend: 'UP' | 'FLAT' | 'DOWN' = 'FLAT';
      if (matchingAttempts.length >= 2) {
        const firstAcc = matchingAttempts[0].accuracy;
        const lastAcc = matchingAttempts[matchingAttempts.length - 1].accuracy;
        if (lastAcc - firstAcc >= 5) trend = 'UP';
        else if (firstAcc - lastAcc >= 5) trend = 'DOWN';
      }

      return {
        standardId: col.standardId,
        domain: col.domain,
        skill: col.skill,
        sessionsAttempted: distinctSessions,
        rawAccuracyPct,
        independentRatePct,
        status: computeMasteryStatus(independentRatePct, distinctSessions, {
          masteredMinPct: input.schoolSetting.masteredMinPct,
          developingMinPct: input.schoolSetting.developingMinPct,
          masteredMinSessions: input.schoolSetting.masteredMinSessions,
        }),
        trend,
      };
    });

    return {
      studentId: student.id,
      displayName: student.displayName,
      avatarColor: student.avatarColor,
      developmentalTier: student.developmentalTier ?? 'PRIMARY',
      cells,
    };
  });

  // Module performance & bottleneck detection (> 40% of class requires hints or retries)
  const activityById = new Map(input.activities.map((a) => [a.id, a]));
  const modules: ModulePerformanceItem[] = input.activities.map((act) => {
    const actAttempts = input.attempts.filter((a) => a.activityId === act.id);
    const completed = actAttempts.filter((a) => a.status === 'COMPLETED');
    const allResponses = actAttempts.flatMap((a) => a.responses);
    const independentCount = allResponses.filter(
      (r) =>
        r.isCorrect &&
        (r.assistanceType ??
          deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed))) === 'INDEPENDENT',
    ).length;

    const learnersAttempted = new Set(actAttempts.map((a) => a.studentId));
    const learnersNeedingHelp = new Set(
      actAttempts
        .filter((a) => a.retries > 0 || a.responses.some((r) => r.hintUsed || r.retryCount > 0))
        .map((a) => a.studentId),
    );

    const mappedStd = (standardsByActivity.get(act.id) ?? [])[0];
    const totalCorrect = completed.reduce(
      (s, a) => s + (a.correctCount ?? a.responses.filter((r) => r.isCorrect).length),
      0,
    );
    const totalQuestions = completed.reduce(
      (s, a) => s + (a.totalQuestions ?? a.responses.length),
      0,
    );
    const weightedModuleAcc = weightedPct(totalCorrect, totalQuestions);
    return {
      activityId: act.id,
      activityCode: act.code,
      activityTitle: act.title,
      domain: mappedStd?.domain ?? act.type,
      attemptsCount: actAttempts.length,
      completedCount: completed.length,
      averageAccuracyPct:
        weightedModuleAcc ??
        (completed.length > 0
          ? round1(completed.reduce((s, a) => s + a.accuracy, 0) / completed.length)
          : 0),
      independentRatePct:
        allResponses.length > 0 ? round1((independentCount / allResponses.length) * 100) : 0,
      completionPct:
        actAttempts.length > 0 ? round1((completed.length / actAttempts.length) * 100) : 0,
      hintOrRetryLearnerPct:
        learnersAttempted.size > 0
          ? round1((learnersNeedingHelp.size / learnersAttempted.size) * 100)
          : 0,
    };
  });

  // Card-level bottleneck aggregation reconciling saved responses and telemetry events
  // without double-counting retries/hints already recorded in persisted responses.
  const cardStats = new Map<
    string,
    {
      activityId: string;
      cardId: string;
      learnersAttempted: Set<string>;
      learnersNeedingHelp: Set<string>;
      totalRetries: number;
      hintUsageCount: number;
    }
  >();

  const savedCardCoverage = new Map<string, { retries: number; hintCount: number }>();
  const savedCardCoverageNoSession = new Map<string, { retries: number; hintCount: number }>();

  for (const att of input.attempts) {
    const scopeId =
      att.sessionId ?? `day:${getLocalDateKeyInTimeZone(new Date(att.startedAt), input.timeZone)}`;
    for (const resp of att.responses) {
      const key = `${att.activityId}::${resp.questionId}`;
      let entry = cardStats.get(key);
      if (!entry) {
        entry = {
          activityId: att.activityId,
          cardId: resp.questionId,
          learnersAttempted: new Set(),
          learnersNeedingHelp: new Set(),
          totalRetries: 0,
          hintUsageCount: 0,
        };
        cardStats.set(key, entry);
      }
      entry.learnersAttempted.add(att.studentId);
      entry.totalRetries += resp.retryCount;
      if (resp.hintUsed) entry.hintUsageCount += 1;
      if (resp.retryCount > 0 || resp.hintUsed || !resp.isCorrect) {
        entry.learnersNeedingHelp.add(att.studentId);
      }

      const covKey = `${att.studentId}::${scopeId}::${att.activityId}::${resp.questionId}`;
      const prevCov = savedCardCoverage.get(covKey) ?? { retries: 0, hintCount: 0 };
      savedCardCoverage.set(covKey, {
        retries: prevCov.retries + resp.retryCount,
        hintCount: prevCov.hintCount + (resp.hintUsed ? 1 : 0),
      });

      const looseKey = `${att.studentId}::${att.activityId}::${resp.questionId}`;
      const prevLoose = savedCardCoverageNoSession.get(looseKey) ?? { retries: 0, hintCount: 0 };
      savedCardCoverageNoSession.set(looseKey, {
        retries: prevLoose.retries + resp.retryCount,
        hintCount: prevLoose.hintCount + (resp.hintUsed ? 1 : 0),
      });
    }
  }

  const eventCardAgg = new Map<
    string,
    {
      studentId: string;
      activityId: string;
      cardId: string;
      hasSession: boolean;
      wrongCount: number;
      hintCount: number;
    }
  >();

  for (const ev of input.events) {
    if (
      ev.eventType === 'card_shown' ||
      ev.eventType === 'hint_used' ||
      ev.eventType === 'attempt_wrong' ||
      ev.eventType === 'attempt_correct'
    ) {
      const scopeId =
        ev.sessionId ??
        `day:${getLocalDateKeyInTimeZone(new Date(ev.timestampUtc), input.timeZone)}`;
      const aggKey = `${ev.studentId}::${scopeId}::${ev.lessonId}::${ev.cardId}`;
      let agg = eventCardAgg.get(aggKey);
      if (!agg) {
        agg = {
          studentId: ev.studentId,
          activityId: ev.lessonId,
          cardId: ev.cardId,
          hasSession: Boolean(ev.sessionId),
          wrongCount: 0,
          hintCount: 0,
        };
        eventCardAgg.set(aggKey, agg);
      }
      if (ev.eventType === 'hint_used') agg.hintCount += 1;
      if (ev.eventType === 'attempt_wrong') agg.wrongCount += 1;
    }
  }

  for (const [aggKey, agg] of eventCardAgg.entries()) {
    const key = `${agg.activityId}::${agg.cardId}`;
    let entry = cardStats.get(key);
    if (!entry) {
      entry = {
        activityId: agg.activityId,
        cardId: agg.cardId,
        learnersAttempted: new Set(),
        learnersNeedingHelp: new Set(),
        totalRetries: 0,
        hintUsageCount: 0,
      };
      cardStats.set(key, entry);
    }
    entry.learnersAttempted.add(agg.studentId);
    const saved =
      savedCardCoverage.get(aggKey) ??
      (!agg.hasSession
        ? savedCardCoverageNoSession.get(`${agg.studentId}::${agg.activityId}::${agg.cardId}`)
        : undefined);
    const extraRetries = Math.max(0, agg.wrongCount - (saved?.retries ?? 0));
    const extraHints = Math.max(0, agg.hintCount - (saved?.hintCount ?? 0));
    entry.totalRetries += extraRetries;
    entry.hintUsageCount += extraHints;
    if (agg.wrongCount > 0 || agg.hintCount > 0) {
      entry.learnersNeedingHelp.add(agg.studentId);
    }
  }

  const bottleneckThreshold =
    input.schoolSetting.bottleneckThresholdPct || BOTTLENECK_THRESHOLD_PCT;
  const bottleneckCandidates: Omit<LearningBottleneckItem, 'rank'>[] = [];
  for (const stat of cardStats.values()) {
    const totalLearners = stat.learnersAttempted.size;
    if (totalLearners === 0) continue;
    const affectedPct = round1((stat.learnersNeedingHelp.size / totalLearners) * 100);
    if (affectedPct > bottleneckThreshold) {
      const act = activityById.get(stat.activityId);
      const std = (standardsByActivity.get(stat.activityId) ?? [])[0];
      bottleneckCandidates.push({
        activityId: stat.activityId,
        activityTitle: act?.title ?? stat.activityId,
        cardId: stat.cardId,
        domain: std?.domain ?? act?.type ?? 'General',
        affectedLearnersCount: stat.learnersNeedingHelp.size,
        totalLearnersAttempted: totalLearners,
        affectedClassPct: affectedPct,
        avgRetries: round1(stat.totalRetries / totalLearners),
        hintUsageCount: stat.hintUsageCount,
      });
    }
  }

  const topBottlenecks: LearningBottleneckItem[] = bottleneckCandidates
    .sort((a, b) => b.affectedClassPct - a.affectedClassPct || b.avgRetries - a.avgRetries)
    .slice(0, 3)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  const completionRatePct =
    input.plannedAssignmentsCount > 0
      ? round1((input.completedAssignmentsCount / input.plannedAssignmentsCount) * 100)
      : 0;

  return {
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    timeZone: input.timeZone,
    generatedAt: input.generatedAt,
    thresholds: {
      masteredMinPct: input.schoolSetting.masteredMinPct,
      developingMinPct: input.schoolSetting.developingMinPct,
      masteredMinSessions: input.schoolSetting.masteredMinSessions,
      bottleneckThresholdPct: bottleneckThreshold,
    },
    columns,
    heatmap,
    pacing: {
      plannedModules: input.plannedAssignmentsCount,
      completedModules: input.completedAssignmentsCount,
      completionRatePct,
      onTrack: completionRatePct >= 70 || input.plannedAssignmentsCount === 0,
    },
    modules,
    topBottlenecks,
  };
}

/**
 * Pure deterministic calculator for View C — Behavioral & Sensory Telemetry.
 */
export function computeBehavioralTelemetry(input: {
  students: Student[];
  attempts: AnalyticsAttemptInput[];
  events: LearningEventRecord[];
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  generatedAt: string;
}): BehavioralTelemetryResponse {
  const byLearner = input.students.map((student) => {
    const stuAttempts = input.attempts.filter((a) => a.studentId === student.id);
    const stuEvents = input.events.filter((e) => e.studentId === student.id);

    let independentCorrect = 0;
    let hintAssistedCorrect = 0;
    let guidedRetries = 0;

    // Count from authoritative persisted responses and supplement with telemetry events
    // for any (session/day, lesson, card) not already covered by a saved response.
    const coveredCardKeys = new Set<string>();
    const coveredLooseKeys = new Set<string>();
    for (const att of stuAttempts) {
      const scopeId =
        att.sessionId ??
        `day:${getLocalDateKeyInTimeZone(new Date(att.startedAt), input.timeZone)}`;
      for (const r of att.responses) {
        coveredCardKeys.add(`${scopeId}::${att.activityId}::${r.questionId}`);
        coveredLooseKeys.add(`${att.activityId}::${r.questionId}`);
        const cls =
          r.assistanceType ?? deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed));
        if (r.isCorrect && cls === 'INDEPENDENT') independentCorrect += 1;
        else if (r.isCorrect && cls === 'HINT_ASSISTED') hintAssistedCorrect += 1;
        else guidedRetries += 1;
      }
    }

    for (const ev of stuEvents) {
      if (ev.eventType !== 'attempt_correct' && ev.eventType !== 'attempt_wrong') continue;
      const scopeId =
        ev.sessionId ??
        `day:${getLocalDateKeyInTimeZone(new Date(ev.timestampUtc), input.timeZone)}`;
      const exactKey = `${scopeId}::${ev.lessonId}::${ev.cardId}`;
      const looseKey = `${ev.lessonId}::${ev.cardId}`;
      if (coveredCardKeys.has(exactKey) || (!ev.sessionId && coveredLooseKeys.has(looseKey))) {
        continue;
      }
      if (ev.eventType === 'attempt_correct') {
        const attemptNum = ev.attemptNumber ?? 1;
        const hintUsed = Boolean(ev.payload?.hintUsed);
        const cls = deriveAssistanceClassification(attemptNum, hintUsed);
        if (cls === 'INDEPENDENT') independentCorrect += 1;
        else if (cls === 'HINT_ASSISTED') hintAssistedCorrect += 1;
        else guidedRetries += 1;
      } else {
        guidedRetries += 1;
      }
    }

    const totalResolved = independentCorrect + hintAssistedCorrect + guidedRetries;
    const promptDependencyRatioPct =
      totalResolved > 0 ? round1(((hintAssistedCorrect + guidedRetries) / totalResolved) * 100) : 0;

    const rapidTapEvents = stuEvents.filter((e) => e.eventType === 'rapid_tap_detected').length;
    const stalledSessions = stuAttempts.filter((a) => a.status === 'INCOMPLETE').length;

    const calmEnters = stuEvents.filter((e) => e.eventType === 'calm_corner_enter');
    const calmExits = stuEvents.filter((e) => e.eventType === 'calm_corner_exit');
    const calmDurations = calmExits.map(extractCalmDurationSeconds).filter((d) => d > 0);
    const avgCalmCornerSeconds =
      calmDurations.length > 0
        ? Math.round(calmDurations.reduce((s, d) => s + d, 0) / calmDurations.length)
        : 0;

    return {
      studentId: student.id,
      displayName: student.displayName,
      developmentalTier: student.developmentalTier ?? 'PRIMARY',
      independentCorrect,
      hintAssistedCorrect,
      guidedRetries,
      promptDependencyRatioPct,
      rapidTapEvents,
      stalledSessions,
      calmCornerBreaks: calmEnters.length,
      avgCalmCornerSeconds,
    };
  });

  const totalsIndependent = byLearner.reduce((s, l) => s + l.independentCorrect, 0);
  const totalsHint = byLearner.reduce((s, l) => s + l.hintAssistedCorrect, 0);
  const totalsGuided = byLearner.reduce((s, l) => s + l.guidedRetries, 0);
  const totalResolvedResponses = totalsIndependent + totalsHint + totalsGuided;
  const totalRapidTap = byLearner.reduce((s, l) => s + l.rapidTapEvents, 0);
  const totalStalled = byLearner.reduce((s, l) => s + l.stalledSessions, 0);
  const totalCalmBreaks = byLearner.reduce((s, l) => s + l.calmCornerBreaks, 0);
  const calmExitDurations = input.events
    .filter((e) => e.eventType === 'calm_corner_exit')
    .map(extractCalmDurationSeconds)
    .filter((v) => v > 0);

  // Time-of-day buckets in Asia/Kuala_Lumpur
  const slotMap: Record<'MORNING' | 'MIDDAY' | 'AFTERNOON', TimeOfDayBucket> = {
    MORNING: {
      slot: 'MORNING',
      label: 'Morning (07:00–11:59)',
      totalResponses: 0,
      independentCorrect: 0,
      independentRatePct: null,
      rapidTapCount: 0,
      calmCornerCount: 0,
    },
    MIDDAY: {
      slot: 'MIDDAY',
      label: 'Midday (12:00–14:59)',
      totalResponses: 0,
      independentCorrect: 0,
      independentRatePct: null,
      rapidTapCount: 0,
      calmCornerCount: 0,
    },
    AFTERNOON: {
      slot: 'AFTERNOON',
      label: 'Afternoon (15:00–19:59)',
      totalResponses: 0,
      independentCorrect: 0,
      independentRatePct: null,
      rapidTapCount: 0,
      calmCornerCount: 0,
    },
  };

  function classifySlot(iso: string): 'MORNING' | 'MIDDAY' | 'AFTERNOON' {
    const hour = getLocalHourInTimeZone(new Date(iso), input.timeZone);
    if (hour < 12) return 'MORNING';
    if (hour < 15) return 'MIDDAY';
    return 'AFTERNOON';
  }

  for (const att of input.attempts) {
    const slot = slotMap[classifySlot(att.startedAt)];
    for (const r of att.responses) {
      slot.totalResponses += 1;
      const cls =
        r.assistanceType ?? deriveAssistanceClassification(r.retryCount + 1, Boolean(r.hintUsed));
      if (r.isCorrect && cls === 'INDEPENDENT') {
        slot.independentCorrect += 1;
      }
    }
  }

  for (const ev of input.events) {
    const slot = slotMap[classifySlot(ev.timestampUtc)];
    if (ev.eventType === 'rapid_tap_detected') slot.rapidTapCount += 1;
    if (ev.eventType === 'calm_corner_enter') slot.calmCornerCount += 1;
  }

  const timeOfDay = Object.values(slotMap).map((b) => ({
    ...b,
    independentRatePct:
      b.totalResponses > 0 ? round1((b.independentCorrect / b.totalResponses) * 100) : null,
  }));

  // Sensory context summary from immutable event snapshots
  const sensoryBuckets = new Map<
    string,
    {
      theme: string;
      fontFamily: string;
      reduceMotion: boolean;
      focusMode: boolean;
      eventsCount: number;
      attemptResponses: number;
      independentCorrect: number;
      calmCornerEntries: number;
    }
  >();

  for (const ev of input.events) {
    const v = ev.activeSensorySnapshot.visual;
    const key = `${v.theme}|${v.fontFamily}|${v.reduceMotion}|${v.focusMode}`;
    let bucket = sensoryBuckets.get(key);
    if (!bucket) {
      bucket = {
        theme: v.theme,
        fontFamily: v.fontFamily,
        reduceMotion: v.reduceMotion,
        focusMode: v.focusMode,
        eventsCount: 0,
        attemptResponses: 0,
        independentCorrect: 0,
        calmCornerEntries: 0,
      };
      sensoryBuckets.set(key, bucket);
    }
    bucket.eventsCount += 1;
    if (ev.eventType === 'calm_corner_enter') bucket.calmCornerEntries += 1;
    if (ev.eventType === 'attempt_correct' || ev.eventType === 'attempt_wrong') {
      bucket.attemptResponses += 1;
      if (
        ev.eventType === 'attempt_correct' &&
        (ev.attemptNumber ?? 1) <= 1 &&
        !ev.payload?.hintUsed
      ) {
        bucket.independentCorrect += 1;
      }
    }
  }

  const sensoryContexts: SensoryContextSummaryItem[] = Array.from(sensoryBuckets.values())
    .sort((a, b) => b.eventsCount - a.eventsCount)
    .map((b) => ({
      theme: b.theme,
      fontFamily: b.fontFamily,
      reduceMotion: b.reduceMotion,
      focusMode: b.focusMode,
      eventsCount: b.eventsCount,
      independentRatePct:
        b.attemptResponses > 0 ? round1((b.independentCorrect / b.attemptResponses) * 100) : null,
      calmCornerEntries: b.calmCornerEntries,
    }));

  return {
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    timeZone: input.timeZone,
    generatedAt: input.generatedAt,
    observationNotice: TELEMETRY_OBSERVATION_NOTICE,
    totals: {
      independentCorrect: totalsIndependent,
      hintAssistedCorrect: totalsHint,
      guidedRetries: totalsGuided,
      totalResolvedResponses,
      promptDependencyRatioPct:
        totalResolvedResponses > 0
          ? round1(((totalsHint + totalsGuided) / totalResolvedResponses) * 100)
          : 0,
      rapidTapEvents: totalRapidTap,
      stalledSessions: totalStalled,
      dropOffSessions: totalStalled,
      calmCornerBreaks: totalCalmBreaks,
      avgCalmCornerSeconds:
        calmExitDurations.length > 0
          ? Math.round(calmExitDurations.reduce((s, v) => s + v, 0) / calmExitDurations.length)
          : 0,
    },
    byLearner,
    timeOfDay,
    sensoryContexts,
  };
}

/**
 * Generates exactly 3 evidence-based, strengths-focused insights from measured values only.
 */
export function buildStrengthsBasedInsights(params: {
  displayName: string;
  skillMastery: SkillMasteryCell[];
  scaffolding: {
    independentCorrect: number;
    hintAssistedCorrect: number;
    guidedRetries: number;
  };
  calmCornerBreaks: number;
  completedSessions: number;
}): [string, string, string] {
  const { displayName, skillMastery, scaffolding, calmCornerBreaks, completedSessions } = params;
  const totalResp =
    scaffolding.independentCorrect + scaffolding.hintAssistedCorrect + scaffolding.guidedRetries;
  const indPct = totalResp > 0 ? round1((scaffolding.independentCorrect / totalResp) * 100) : null;

  const strongestSkill = [...skillMastery]
    .filter((s) => s.independentRatePct !== null)
    .sort((a, b) => (b.independentRatePct ?? 0) - (a.independentRatePct ?? 0))[0];

  const insight1 = strongestSkill
    ? `${displayName} showed strongest independence in ${strongestSkill.domain} (${strongestSkill.skill}) at ${strongestSkill.independentRatePct}% independent responses across ${strongestSkill.sessionsAttempted} session(s).`
    : `${displayName} has an individualized profile ready for upcoming guided micro-lessons; baseline observations will populate once sessions are recorded.`;

  const insight2 =
    indPct !== null
      ? `Across ${totalResp} recorded response(s), ${displayName} completed ${scaffolding.independentCorrect} independently (${indPct}%) and responded constructively to ${scaffolding.hintAssistedCorrect} scaffolded hint(s).`
      : `${completedSessions} learning session(s) recorded in this period; continuing predictable, low-stimulation routines will strengthen independent pacing.`;

  const insight3 =
    calmCornerBreaks > 0
      ? `${displayName} used self-regulation tools proactively with ${calmCornerBreaks} Calm Corner break(s), demonstrating healthy self-advocacy during practice.`
      : completedSessions > 0
        ? `No Calm Corner breaks were recorded across ${completedSessions} completed session(s) in this period.`
        : `No completed sessions or Calm Corner breaks were recorded in this period; regulation observations will populate as sessions are completed.`;

  return [insight1, insight2, insight3];
}

export class AnalyticsService {
  private readonly telemetryRepo = new PrismaTelemetryRepository();
  private readonly curriculumRepo = new PrismaCurriculumRepository();
  private readonly catalogRepo = new PrismaCatalogRepository();

  constructor(
    private readonly studentRepo: IStudentRepository,
    private readonly activityRepo: IActivityRepository,
  ) {}

  private async getScopedStudents(actorId: string, actorRole: UserRole): Promise<Student[]> {
    const all =
      actorRole === 'ADMIN'
        ? await this.studentRepo.listAll()
        : await this.studentRepo.listByEducator(actorId);
    return all.filter((s) => s.isActive);
  }

  private async fetchAttemptsWithResponses(
    studentIds: string[],
    start?: Date,
    end?: Date,
    endExclusive = true,
  ): Promise<AnalyticsAttemptInput[]> {
    if (studentIds.length === 0) return [];
    const rows = await prisma.attempt.findMany({
      where: {
        studentId: { in: studentIds },
        ...(start || end
          ? {
              startedAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? (endExclusive ? { lt: end } : { lte: end }) : {}),
              },
            }
          : {}),
      },
      include: {
        activity: { select: { code: true, title: true, type: true } },
        responses: true,
      },
      orderBy: { startedAt: 'asc' },
    });

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      studentId: r.studentId,
      activityId: r.activityId,
      activityCode: r.activity.code,
      activityTitle: r.activity.title,
      activityType: r.activity.type,
      status: r.status,
      accuracy: r.accuracy,
      correctCount: r.correctCount,
      totalQuestions: r.totalQuestions,
      retries: r.retries,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      responses: r.responses.map((resp) => ({
        questionId: resp.questionId,
        isCorrect: resp.isCorrect,
        retryCount: resp.retryCount,
        assistanceType: resp.assistanceType,
        hintUsed: resp.hintUsed,
      })),
    }));
  }

  async getCurriculumAnalytics(
    actorId: string,
    actorRole: UserRole,
    options: { range?: '7d' | '30d' | '90d' | 'all'; week?: string; timeZone?: string } = {},
  ): Promise<CurriculumAnalyticsResponse> {
    const timeZone = options.timeZone || config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const window = resolveReportWindow({
      range: options.range ?? '30d',
      week: options.week,
      timeZone,
    });

    const [students, standards, activityMappings, activities, schoolSetting] = await Promise.all([
      this.getScopedStudents(actorId, actorRole),
      this.curriculumRepo.listStandards(),
      this.curriculumRepo.listActivityMappings(),
      this.activityRepo.list(),
      this.catalogRepo.getSchoolSetting(),
    ]);

    const studentIds = students.map((s) => s.id);
    const [attempts, events, assignments] = await Promise.all([
      this.fetchAttemptsWithResponses(studentIds, window.start, window.end, true),
      this.telemetryRepo.listEventsForStudents(studentIds, {
        start: window.start,
        end: window.end,
        endExclusive: true,
      }),
      studentIds.length > 0
        ? prisma.assignment.findMany({
            where: { studentId: { in: studentIds } },
            select: { status: true },
          })
        : Promise.resolve([]),
    ]);

    return computeCurriculumAnalytics({
      students,
      standards,
      activityMappings,
      activities,
      attempts,
      events,
      plannedAssignmentsCount: assignments.length,
      completedAssignmentsCount: assignments.filter((a) => a.status === 'COMPLETED').length,
      schoolSetting,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });
  }

  async getBehavioralTelemetry(
    actorId: string,
    actorRole: UserRole,
    options: { range?: '7d' | '30d' | '90d' | 'all'; week?: string; timeZone?: string } = {},
  ): Promise<BehavioralTelemetryResponse> {
    const timeZone = options.timeZone || config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const window = resolveReportWindow({
      range: options.range ?? '30d',
      week: options.week,
      timeZone,
    });

    const students = await this.getScopedStudents(actorId, actorRole);
    const studentIds = students.map((s) => s.id);
    const [attempts, events] = await Promise.all([
      this.fetchAttemptsWithResponses(studentIds, window.start, window.end, true),
      this.telemetryRepo.listEventsForStudents(studentIds, {
        start: window.start,
        end: window.end,
        endExclusive: true,
      }),
    ]);

    return computeBehavioralTelemetry({
      students,
      attempts,
      events,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });
  }

  async buildIndividualTwoPageReportData(
    actorId: string,
    actorRole: UserRole,
    studentId: string,
    educatorName: string,
    options: { range?: '7d' | '30d' | '90d' | 'all'; week?: string; timeZone?: string } = {},
  ): Promise<IndividualTwoPageReportData> {
    const student = await this.studentRepo.findById(studentId);
    if (!student) throw new NotFoundError('Learner not found.');
    if (actorRole !== 'ADMIN') {
      const assigned = await this.studentRepo.isEducatorAssigned(actorId, studentId);
      if (!assigned) throw new ForbiddenError('You are not assigned to this learner.');
    }

    const timeZone = options.timeZone || config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const window = resolveReportWindow({
      range: options.range ?? '30d',
      week: options.week,
      timeZone,
    });

    // Previous comparison window of equal duration [prevStart, prevEnd)
    let prevStart: Date | undefined;
    let prevEnd: Date | undefined;
    if (window.start && window.end) {
      const durationMs = window.end.getTime() - window.start.getTime();
      prevEnd = new Date(window.start.getTime());
      prevStart = new Date(window.start.getTime() - durationMs);
    }

    const [
      schoolSetting,
      standards,
      activityMappings,
      activities,
      attempts,
      events,
      prevEvents,
      prevAttempts,
      notesRows,
      homePractice,
    ] = await Promise.all([
      this.catalogRepo.getSchoolSetting(),
      this.curriculumRepo.listStandards(),
      this.curriculumRepo.listActivityMappings(),
      this.activityRepo.list(),
      this.fetchAttemptsWithResponses([studentId], window.start, window.end, true),
      this.telemetryRepo.listEventsByStudent(studentId, {
        start: window.start,
        end: window.end,
        endExclusive: true,
      }),
      prevStart && prevEnd
        ? this.telemetryRepo.listEventsByStudent(studentId, {
            start: prevStart,
            end: prevEnd,
            endExclusive: true,
          })
        : Promise.resolve([]),
      prevStart && prevEnd
        ? this.fetchAttemptsWithResponses([studentId], prevStart, prevEnd, true)
        : Promise.resolve([]),
      prisma.educatorNote.findMany({
        where: {
          studentId,
          ...(window.start || window.end
            ? {
                createdAt: {
                  ...(window.start ? { gte: window.start } : {}),
                  ...(window.end ? { lt: window.end } : {}),
                },
              }
            : {}),
        },
        include: { educator: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      this.catalogRepo.listHomePracticeActivities(student.developmentalTier),
    ]);

    const curriculum = computeCurriculumAnalytics({
      students: [student],
      standards,
      activityMappings,
      activities,
      attempts,
      events,
      plannedAssignmentsCount: 0,
      completedAssignmentsCount: 0,
      schoolSetting,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });

    const behavioral = computeBehavioralTelemetry({
      students: [student],
      attempts,
      events,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });

    const skillMasteryTable = curriculum.heatmap[0]?.cells ?? [];
    const bestSlot = [...behavioral.timeOfDay]
      .filter((s) => s.totalResponses >= 4 && s.independentRatePct !== null)
      .sort((a, b) => (b.independentRatePct ?? 0) - (a.independentRatePct ?? 0))[0];

    const selfInitiatedCalm = events.filter(
      (e) => e.eventType === 'calm_corner_enter' && e.payload?.initiatedBy !== 'educator',
    ).length;

    const distinctSessionsCount = countDistinctSessions(attempts, timeZone);
    const strengthsInsights = buildStrengthsBasedInsights({
      displayName: student.displayName,
      skillMastery: skillMasteryTable,
      scaffolding: {
        independentCorrect: behavioral.totals.independentCorrect,
        hintAssistedCorrect: behavioral.totals.hintAssistedCorrect,
        guidedRetries: behavioral.totals.guidedRetries,
      },
      calmCornerBreaks: behavioral.totals.calmCornerBreaks,
      completedSessions: distinctSessionsCount,
    });

    const educatorObservations: Array<{
      createdAt: string;
      assistanceLevel: string;
      text: string;
      educatorName?: string;
    }> = notesRows.map((n) => ({
      createdAt: n.createdAt.toISOString(),
      assistanceLevel: n.assistanceLevel,
      text: fieldEncryption.decrypt(n.text),
      educatorName: n.educator?.fullName,
    }));

    const selectedPractice: HomePracticeActivityRecord[] =
      homePractice.length >= 2
        ? homePractice.slice(0, 3)
        : (await this.catalogRepo.listHomePracticeActivities()).slice(0, 3);

    return {
      schoolName: schoolSetting.schoolName,
      programmeName: schoolSetting.programmeName,
      studentId: student.id,
      displayName: student.displayName,
      developmentalTier: student.developmentalTier ?? 'PRIMARY',
      reportingPeriodLabel: window.label,
      periodStartDate: window.periodStartDate ?? '',
      periodEndDate: window.periodEndDate ?? '',
      timeZone,
      generatedByEducator: educatorName,
      generatedAt: new Date().toISOString(),
      activeSensoryAccommodations: student.preferences.sensoryConfig ?? DEFAULT_SENSORY_CONFIG,
      thresholds: curriculum.thresholds,
      strengthsInsights,
      skillMasteryTable,
      scaffoldingBreakdown: {
        independentCorrect: behavioral.totals.independentCorrect,
        hintAssistedCorrect: behavioral.totals.hintAssistedCorrect,
        guidedRetries: behavioral.totals.guidedRetries,
        promptDependencyPct: behavioral.totals.promptDependencyRatioPct,
      },
      optimalLearningWindow: bestSlot
        ? {
            sufficientData: true,
            label: `${bestSlot.label} (exploratory sample)`,
            sampleCount: bestSlot.totalResponses,
            independentRatePct: bestSlot.independentRatePct,
          }
        : {
            sufficientData: false,
            label: 'Insufficient evidence (minimum 4 responses in a time window required)',
            sampleCount: behavioral.totals.totalResolvedResponses,
            independentRatePct: null,
          },
      calmCornerSummary: {
        selfInitiatedBreaks: selfInitiatedCalm,
        totalBreaks: behavioral.totals.calmCornerBreaks,
        avgRecoverySeconds: behavioral.totals.avgCalmCornerSeconds,
      },
      interactionComparison: {
        currentRapidTapCount: behavioral.totals.rapidTapEvents,
        previousRapidTapCount: prevEvents.filter((e) => e.eventType === 'rapid_tap_detected')
          .length,
        currentStalledCount: behavioral.totals.stalledSessions,
        previousStalledCount: prevAttempts.filter((a) => a.status === 'INCOMPLETE').length,
      },
      educatorObservations,
      homePracticeActivities: selectedPractice,
    };
  }

  async buildCohortTeachingReportData(
    actorId: string,
    actorRole: UserRole,
    educatorName: string,
    options: {
      range?: '7d' | '30d' | '90d' | 'all';
      week?: string;
      timeZone?: string;
      thresholds?: Partial<InterventionThresholds>;
      reflectionNotes?: string[];
    } = {},
  ): Promise<CohortTeachingReportData> {
    const timeZone = options.timeZone || config.APP_TIMEZONE || DEFAULT_REPORT_TIMEZONE;
    const window = resolveReportWindow({
      range: options.range ?? '30d',
      week: options.week,
      timeZone,
    });

    const [students, schoolSetting, standards, activityMappings, activities] = await Promise.all([
      this.getScopedStudents(actorId, actorRole),
      this.catalogRepo.getSchoolSetting(),
      this.curriculumRepo.listStandards(),
      this.curriculumRepo.listActivityMappings(),
      this.activityRepo.list(),
    ]);

    const studentIds = students.map((s) => s.id);
    const [attempts, events, sessions, assignments, recentNotes] = await Promise.all([
      this.fetchAttemptsWithResponses(studentIds, window.start, window.end, true),
      this.telemetryRepo.listEventsForStudents(studentIds, {
        start: window.start,
        end: window.end,
        endExclusive: true,
      }),
      studentIds.length > 0
        ? prisma.session.findMany({
            where: {
              studentId: { in: studentIds },
              ...(window.start || window.end
                ? {
                    startedAt: {
                      ...(window.start ? { gte: window.start } : {}),
                      ...(window.end ? { lt: window.end } : {}),
                    },
                  }
                : {}),
            },
            select: { studentId: true, startedAt: true, endedAt: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? prisma.assignment.findMany({
            where: { studentId: { in: studentIds } },
            select: { status: true },
          })
        : Promise.resolve([]),
      studentIds.length > 0
        ? prisma.educatorNote.findMany({
            where: { studentId: { in: studentIds } },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { text: true },
          })
        : Promise.resolve([]),
    ]);

    const curriculum = computeCurriculumAnalytics({
      students,
      standards,
      activityMappings,
      activities,
      attempts,
      events,
      plannedAssignmentsCount: assignments.length,
      completedAssignmentsCount: assignments.filter((a) => a.status === 'COMPLETED').length,
      schoolSetting,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });

    const behavioral = computeBehavioralTelemetry({
      students,
      attempts,
      events,
      periodStart: window.periodStartDate ?? '',
      periodEnd: window.periodEndDate ?? '',
      timeZone,
      generatedAt: new Date().toISOString(),
    });

    const thresholds: InterventionThresholds = {
      groupAMinIndependentPct:
        options.thresholds?.groupAMinIndependentPct ??
        schoolSetting.groupAMinIndependentPct ??
        DEFAULT_INTERVENTION_THRESHOLDS.groupAMinIndependentPct,
      groupBMinIndependentPct:
        options.thresholds?.groupBMinIndependentPct ??
        schoolSetting.groupBMinIndependentPct ??
        DEFAULT_INTERVENTION_THRESHOLDS.groupBMinIndependentPct,
      highPromptDependencyPct:
        options.thresholds?.highPromptDependencyPct ??
        DEFAULT_INTERVENTION_THRESHOLDS.highPromptDependencyPct,
      rapidTapIndicatorThreshold:
        options.thresholds?.rapidTapIndicatorThreshold ??
        DEFAULT_INTERVENTION_THRESHOLDS.rapidTapIndicatorThreshold,
    };

    const tierDistribution: Record<DevelopmentalTier, number> = {
      KINDERGARTEN: 0,
      PRIMARY: 0,
      TEEN: 0,
    };
    const sensoryCounts = new Map<string, number>();

    for (const s of students) {
      const tier = s.developmentalTier ?? 'PRIMARY';
      tierDistribution[tier] += 1;
      const cfg = s.preferences.sensoryConfig ?? DEFAULT_SENSORY_CONFIG;
      const themeLabel = `Theme: ${cfg.visual.theme}`;
      sensoryCounts.set(themeLabel, (sensoryCounts.get(themeLabel) ?? 0) + 1);
      if (cfg.visual.reduceMotion) {
        sensoryCounts.set('Reduced Motion', (sensoryCounts.get('Reduced Motion') ?? 0) + 1);
      }
      if (cfg.audio.toneProfile === 'mute') {
        sensoryCounts.set('Muted Audio/SFX', (sensoryCounts.get('Muted Audio/SFX') ?? 0) + 1);
      }
      if (cfg.motor.inputMode === 'tap_only') {
        sensoryCounts.set(
          'Tap-Only Motor Mode',
          (sensoryCounts.get('Tap-Only Motor Mode') ?? 0) + 1,
        );
      }
    }

    const activeLearnerIds = new Set(attempts.map((a) => a.studentId));
    const sessionDurationsMin = sessions
      .filter((s) => s.endedAt)
      .map((s) => Math.max(0.5, (s.endedAt!.getTime() - s.startedAt.getTime()) / 60_000));

    const completedAttempts = attempts.filter((a) => a.status === 'COMPLETED');
    const cohortTotalCorrect = completedAttempts.reduce(
      (s, a) => s + (a.correctCount ?? a.responses.filter((r) => r.isCorrect).length),
      0,
    );
    const cohortTotalQuestions = completedAttempts.reduce(
      (s, a) => s + (a.totalQuestions ?? a.responses.length),
      0,
    );
    const cohortWeightedAcc = weightedPct(cohortTotalCorrect, cohortTotalQuestions);
    const independentTotal = behavioral.totals.independentCorrect;
    const totalResolved = behavioral.totals.totalResolvedResponses;

    const interventionGroups: CohortTeachingReportData['interventionGroups'] = {
      GROUP_A: [],
      GROUP_B: [],
      GROUP_C: [],
    };

    for (const learnerStats of behavioral.byLearner) {
      const totalL =
        learnerStats.independentCorrect +
        learnerStats.hintAssistedCorrect +
        learnerStats.guidedRetries;
      const indPct = totalL > 0 ? round1((learnerStats.independentCorrect / totalL) * 100) : null;
      const placement = classifyInterventionGroup(
        {
          independentRatePct: indPct,
          promptDependencyPct: learnerStats.promptDependencyRatioPct,
          rapidTapEvents: learnerStats.rapidTapEvents,
          stalledSessions: learnerStats.stalledSessions,
        },
        thresholds,
      );

      const entry: CohortInterventionLearner = {
        studentId: learnerStats.studentId,
        displayName: learnerStats.displayName,
        developmentalTier: learnerStats.developmentalTier,
        independentRatePct: indPct,
        promptDependencyPct: learnerStats.promptDependencyRatioPct,
        rapidTapEvents: learnerStats.rapidTapEvents,
        group: placement.group,
        placementReason: placement.reason,
      };
      interventionGroups[placement.group].push(entry);
    }

    const reflectionNotes =
      options.reflectionNotes && options.reflectionNotes.length > 0
        ? options.reflectionNotes
        : recentNotes.map((n) => fieldEncryption.decrypt(n.text)).filter(Boolean);

    return {
      schoolName: schoolSetting.schoolName,
      programmeName: schoolSetting.programmeName,
      reportingPeriodLabel: window.label,
      periodStartDate: window.periodStartDate ?? '',
      periodEndDate: window.periodEndDate ?? '',
      timeZone,
      generatedByEducator: educatorName,
      generatedAt: new Date().toISOString(),
      totalEnrolledLearners: students.length,
      weeklyEngagementRatePct:
        students.length > 0 ? round1((activeLearnerIds.size / students.length) * 100) : 0,
      avgSessionDurationMinutes:
        sessionDurationsMin.length > 0
          ? round1(sessionDurationsMin.reduce((s, d) => s + d, 0) / sessionDurationsMin.length)
          : 0,
      lessonsCompleted: completedAttempts.length,
      tierDistribution,
      sensoryAccommodationDistribution: Array.from(sensoryCounts.entries()).map(
        ([label, count]) => ({ label, count }),
      ),
      curriculumCoverage: curriculum.modules,
      averageAccuracyPct:
        cohortWeightedAcc ??
        (completedAttempts.length > 0
          ? round1(completedAttempts.reduce((s, a) => s + a.accuracy, 0) / completedAttempts.length)
          : 0),
      independenceRatePct: totalResolved > 0 ? round1((independentTotal / totalResolved) * 100) : 0,
      completionPct:
        attempts.length > 0 ? round1((completedAttempts.length / attempts.length) * 100) : 0,
      interventionThresholds: thresholds,
      thresholds: curriculum.thresholds,
      interventionGroups,
      topBottlenecks: curriculum.topBottlenecks,
      educatorReflectionNotes: reflectionNotes,
    };
  }
}

export type { EducatorNote };
