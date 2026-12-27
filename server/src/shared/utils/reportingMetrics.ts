import type { ActivityType } from '../models/activity.model.js';
import type { HomePracticeActivityRecord, IepGoal } from '../models/classroom.model.js';
import type { AssistanceLevel, EducatorNote } from '../models/progress.model.js';
import { DEFAULT_SENSORY_CONFIG } from '../models/sensory.model.js';
import {
  normalizeLearnerAccommodations,
  type DifficultyLevel,
  type Student,
} from '../models/student.model.js';
import type {
  AccommodationsSummaryItem,
  ApprovedHomePracticeItem,
  AssistanceBreakdownSummary,
  DomainSkillProgressSummary,
  LearningGoalEvidencePoint,
  LearningGoalInstructionalChange,
  LearningGoalProgressSummary,
  LearningGoalStatus,
  ReportNarrativeSummary,
} from '../types/report.types.js';
import { DEFAULT_REPORT_TIMEZONE, getLocalDateKeyInTimeZone } from './reportWindow.js';

export const REPORT_SHARING_GOAL_SENTINEL = '__MINDSPARK_REPORT_SHARING__';

export interface ReportResponseSummaryInput {
  totalResponses: number;
  knownAssistanceResponses: number;
  missingAssistanceResponses: number;
  independentResponses: number;
  hintAssistedResponses: number;
  guidedResponses: number;
  retryResponses: number;
}

export interface ReportMetricAttemptInput {
  id: string;
  sessionId?: string;
  activityId: string;
  activityCode: string;
  activityTitle: string;
  activityType: ActivityType;
  skillCategory?: string;
  subject?: string;
  difficulty: DifficultyLevel;
  status: string;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  retries: number;
  startedAt: string;
  completedAt?: string;
  educatorNotes: EducatorNote[];
  responsesSummary?: ReportResponseSummaryInput;
}

export interface IepGoalMetadataEnvelope {
  kind: 'mindspark.goal.v1';
  learningObjective: string;
  domain?: string;
  baselinePct?: number | null;
  requiredIndependenceLevel?: AssistanceLevel;
  requiredIndependencePct?: number | null;
  measurementMethod?: string;
  observationFrequency?: string;
  masteryCriterion?: string;
  minSessionsRequired?: number;
  minObservationsRequired?: number;
  manualStatus?: LearningGoalStatus;
  parentSharingApproved?: boolean;
  instructionalChanges?: LearningGoalInstructionalChange[];
}

export interface ReportSharingPrefsEnvelope {
  kind: 'mindspark.report_sharing.v1';
  approvedHomePracticeCodes: string[];
  homePracticeApprovedForParents: boolean;
  approvedBy?: string;
  approvedAt?: string;
  customNarrative?: Partial<ReportNarrativeSummary>;
}

const DOMAIN_LABELS: Record<string, string> = {
  LITERACY: 'Literacy',
  NUMERACY: 'Numeracy',
  VISUAL_MATCHING: 'Visual perception',
  COMMUNICATION: 'Communication',
  SOCIAL_COMMUNICATION: 'Social communication',
  EXECUTIVE_FUNCTIONING: 'Executive functioning',
  DAILY_LIVING: 'Daily living',
};

export function round1(value: number): number {
  return Number(value.toFixed(1));
}

/**
 * Response-weighted percentage to 1 decimal place (`n/N * 100`), or `null` when `denominator <= 0`.
 * Never returns 0 when denominator is missing so UI/PDFs never confuse missing data with 0%.
 */
export function weightedPct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return round1((numerator / denominator) * 100);
}

/**
 * Whole-number percentage (`Math.round(n / N * 100)`), or `null` when `denominator <= 0`.
 * Example: 9 / 11 -> 81.818... -> 82.
 */
export function weightedRoundedPct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return Math.round((numerator / denominator) * 100);
}

export function formatRatioWithPct(numerator: number, denominator: number): string {
  const pct = weightedRoundedPct(numerator, denominator);
  if (pct === null) return 'No Data';
  return `${pct}% (${numerator}/${denominator})`;
}

export function getDistinctSessionKey(
  row: { sessionId?: string | null; startedAt: string },
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): string {
  if (row.sessionId && row.sessionId.trim()) {
    return row.sessionId;
  }
  return `day:${getLocalDateKeyInTimeZone(new Date(row.startedAt), timeZone)}`;
}

export function countDistinctSessions(
  rows: ReadonlyArray<{ sessionId?: string | null; startedAt: string }>,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): number {
  const keys = new Set<string>();
  for (const row of rows) {
    keys.add(getDistinctSessionKey(row, timeZone));
  }
  return keys.size;
}

export function normalizeDomainKey(raw?: string | null, fallbackType?: ActivityType): string {
  const text = (raw ?? fallbackType ?? '').trim();
  if (!text) return 'GENERAL';
  const upper = text.toUpperCase().replace(/[\s-]+/g, '_');
  if (upper.includes('VISUAL')) return 'VISUAL_MATCHING';
  if (upper.includes('NUMER') || upper.includes('MATH') || upper.includes('MONEY'))
    return 'NUMERACY';
  if (upper.includes('LITER') || upper.includes('PHONIC') || upper.includes('READ')) {
    return 'LITERACY';
  }
  if (upper.includes('SOCIAL')) return 'SOCIAL_COMMUNICATION';
  if (upper.includes('COMMUN')) return 'COMMUNICATION';
  if (upper.includes('EXEC') || upper.includes('PLAN') || upper.includes('TIME')) {
    return 'EXECUTIVE_FUNCTIONING';
  }
  if (upper.includes('DAILY') || upper.includes('INDEPENDENT') || upper.includes('VOCAT')) {
    return 'DAILY_LIVING';
  }
  return upper;
}

export function formatDomainLabel(domainKey: string, rawFallback?: string): string {
  if (DOMAIN_LABELS[domainKey]) return DOMAIN_LABELS[domainKey];
  if (rawFallback && rawFallback.trim()) return rawFallback.trim();
  return domainKey
    .toLowerCase()
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function parseIepGoalMetadata(
  goal: Pick<IepGoal, 'title' | 'description' | 'targetMasteryPct'>,
): {
  learningObjective: string;
  domain: string;
  baselinePct: number | null;
  requiredIndependenceLevel: AssistanceLevel;
  requiredIndependencePct: number | null;
  measurementMethod: string;
  observationFrequency: string;
  masteryCriterion: string;
  minSessionsRequired: number;
  minObservationsRequired: number;
  manualStatus?: LearningGoalStatus;
  parentSharingApproved: boolean;
  instructionalChanges: LearningGoalInstructionalChange[];
} {
  try {
    const parsed = JSON.parse(goal.description) as Partial<IepGoalMetadataEnvelope>;
    if (parsed && parsed.kind === 'mindspark.goal.v1') {
      const targetPct = goal.targetMasteryPct || 80;
      const minSess = Math.max(2, Math.min(10, parsed.minSessionsRequired ?? 3));
      const minObs = Math.max(0, Math.min(10, parsed.minObservationsRequired ?? 1));
      return {
        learningObjective: parsed.learningObjective || goal.title,
        domain: parsed.domain || 'Literacy',
        baselinePct: typeof parsed.baselinePct === 'number' ? parsed.baselinePct : null,
        requiredIndependenceLevel: parsed.requiredIndependenceLevel ?? 'INDEPENDENT',
        requiredIndependencePct:
          typeof parsed.requiredIndependencePct === 'number' ? parsed.requiredIndependencePct : 80,
        measurementMethod: parsed.measurementMethod || 'Scored activity responses across sessions',
        observationFrequency: parsed.observationFrequency || 'Weekly review across sessions',
        masteryCriterion:
          parsed.masteryCriterion ||
          `>=${targetPct}% response accuracy across at least ${minSess} distinct sessions`,
        minSessionsRequired: minSess,
        minObservationsRequired: minObs,
        manualStatus: parsed.manualStatus,
        parentSharingApproved: parsed.parentSharingApproved !== false,
        instructionalChanges: Array.isArray(parsed.instructionalChanges)
          ? parsed.instructionalChanges
          : [],
      };
    }
  } catch {
    // Plain-text legacy IepGoal description
  }

  return {
    learningObjective: goal.description || goal.title,
    domain: inferDomainFromText(`${goal.title} ${goal.description}`),
    baselinePct: null,
    requiredIndependenceLevel: 'INDEPENDENT',
    requiredIndependencePct: 80,
    measurementMethod: 'Scored activity responses across sessions',
    observationFrequency: 'Weekly review across sessions',
    masteryCriterion: `>=${goal.targetMasteryPct || 80}% response accuracy across at least 3 distinct sessions`,
    minSessionsRequired: 3,
    minObservationsRequired: 1,
    parentSharingApproved: true,
    instructionalChanges: [],
  };
}

export function serializeIepGoalMetadata(meta: Omit<IepGoalMetadataEnvelope, 'kind'>): string {
  const envelope: IepGoalMetadataEnvelope = {
    kind: 'mindspark.goal.v1',
    ...meta,
  };
  return JSON.stringify(envelope);
}

export function parseReportSharingEnvelope(raw?: string | null): ReportSharingPrefsEnvelope {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<ReportSharingPrefsEnvelope>;
      if (parsed && parsed.kind === 'mindspark.report_sharing.v1') {
        return {
          kind: 'mindspark.report_sharing.v1',
          approvedHomePracticeCodes: Array.isArray(parsed.approvedHomePracticeCodes)
            ? parsed.approvedHomePracticeCodes.filter((c): c is string => typeof c === 'string')
            : [],
          homePracticeApprovedForParents: Boolean(parsed.homePracticeApprovedForParents),
          approvedBy: parsed.approvedBy,
          approvedAt: parsed.approvedAt,
          customNarrative: parsed.customNarrative,
        };
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  return {
    kind: 'mindspark.report_sharing.v1',
    approvedHomePracticeCodes: [],
    homePracticeApprovedForParents: false,
  };
}

export function serializeReportSharingEnvelope(
  data: Omit<ReportSharingPrefsEnvelope, 'kind'>,
): string {
  const envelope: ReportSharingPrefsEnvelope = {
    kind: 'mindspark.report_sharing.v1',
    ...data,
  };
  return JSON.stringify(envelope);
}

function inferDomainFromText(text: string): string {
  const lower = text.toLowerCase();
  if (
    lower.includes('count') ||
    lower.includes('math') ||
    lower.includes('money') ||
    lower.includes('number')
  ) {
    return 'Numeracy';
  }
  if (
    lower.includes('visual') ||
    lower.includes('shape') ||
    lower.includes('pattern') ||
    lower.includes('colour')
  ) {
    return 'Visual perception';
  }
  if (lower.includes('emotion') || lower.includes('social')) {
    return 'Social communication';
  }
  if (lower.includes('commun') || lower.includes('express') || lower.includes('aac')) {
    return 'Communication';
  }
  if (lower.includes('daily') || lower.includes('routine') || lower.includes('living')) {
    return 'Daily living';
  }
  return 'Literacy';
}

export function computeAssistanceBreakdown(
  rows: ReadonlyArray<ReportMetricAttemptInput>,
): AssistanceBreakdownSummary {
  const completed = rows.filter((r) => r.status === 'COMPLETED');
  const totalScoredResponses = completed.reduce((s, r) => s + r.totalQuestions, 0);
  const correctResponses = completed.reduce((s, r) => s + r.correctCount, 0);

  let knownAssistanceResponses = 0;
  let missingAssistanceResponses = 0;
  let independentResponses = 0;
  let hintOrVisualPromptResponses = 0;
  let guidedRetryResponses = 0;
  let retryResponses = 0;

  for (const row of completed) {
    if (row.responsesSummary) {
      knownAssistanceResponses += row.responsesSummary.knownAssistanceResponses;
      missingAssistanceResponses += row.responsesSummary.missingAssistanceResponses;
      independentResponses += row.responsesSummary.independentResponses;
      hintOrVisualPromptResponses += row.responsesSummary.hintAssistedResponses;
      guidedRetryResponses += row.responsesSummary.guidedResponses;
      retryResponses += row.responsesSummary.retryResponses;
    } else {
      // Missing response-level assistance rows remain unclassified (never treated as independent)
      missingAssistanceResponses += row.totalQuestions;
    }
  }

  let totalNotes = 0;
  let independentNotes = 0;
  let verbalPromptNotes = 0;
  let physicalGuidanceNotes = 0;
  let fullAssistanceNotes = 0;

  for (const row of rows) {
    for (const note of row.educatorNotes) {
      totalNotes += 1;
      if (note.assistanceLevel === 'INDEPENDENT') independentNotes += 1;
      else if (note.assistanceLevel === 'VERBAL_PROMPT') verbalPromptNotes += 1;
      else if (note.assistanceLevel === 'PHYSICAL_GUIDANCE') physicalGuidanceNotes += 1;
      else if (note.assistanceLevel === 'FULL_ASSISTANCE') fullAssistanceNotes += 1;
    }
  }

  return {
    totalScoredResponses,
    correctResponses,
    weightedAccuracyPct: weightedPct(correctResponses, totalScoredResponses),
    knownAssistanceResponses,
    missingAssistanceResponses,
    independentResponses,
    independentRatePct: weightedPct(independentResponses, knownAssistanceResponses),
    hintOrVisualPromptResponses,
    guidedRetryResponses,
    retryResponses,
    retryRatePct: weightedPct(retryResponses, totalScoredResponses),
    educatorObservedCounts: {
      totalNotes,
      independent: independentNotes,
      verbalPrompt: verbalPromptNotes,
      physicalGuidance: physicalGuidanceNotes,
      fullAssistance: fullAssistanceNotes,
    },
  };
}

export function summarizeSkillDomains(
  rows: ReadonlyArray<ReportMetricAttemptInput>,
  goals: ReadonlyArray<LearningGoalProgressSummary>,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): DomainSkillProgressSummary[] {
  const domainMap = new Map<string, { label: string; rows: ReportMetricAttemptInput[] }>();

  for (const row of rows) {
    const key = normalizeDomainKey(row.skillCategory ?? row.subject, row.activityType);
    const label = formatDomainLabel(key);
    const entry = domainMap.get(key) ?? { label, rows: [] };
    entry.rows.push(row);
    domainMap.set(key, entry);
  }

  for (const goal of goals) {
    const key = normalizeDomainKey(goal.domain);
    if (!domainMap.has(key)) {
      domainMap.set(key, { label: formatDomainLabel(key, goal.domain), rows: [] });
    }
  }

  const summaries: DomainSkillProgressSummary[] = [];
  for (const [domainKey, entry] of domainMap.entries()) {
    const completed = [...entry.rows]
      .filter((r) => r.status === 'COMPLETED')
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const sessionsCount = countDistinctSessions(entry.rows, timeZone);
    const observationsCount = entry.rows.reduce((s, r) => s + r.educatorNotes.length, 0);
    const totalCorrect = completed.reduce((s, r) => s + r.correctCount, 0);
    const totalQuestions = completed.reduce((s, r) => s + r.totalQuestions, 0);

    let independentResponses = 0;
    let knownAssistanceResponses = 0;
    for (const r of completed) {
      if (r.responsesSummary) {
        independentResponses += r.responsesSummary.independentResponses;
        knownAssistanceResponses += r.responsesSummary.knownAssistanceResponses;
      }
    }

    const difficulties = new Set(completed.map((r) => r.difficulty));
    let baselinePct: number | null = null;
    let latestPct: number | null = null;
    let changeDelta: number | null = null;
    let sufficientTrendData = false;
    let trendNotice = '';

    if (completed.length === 0) {
      trendNotice = 'No completed attempts recorded in this domain yet.';
    } else if (completed.length < 2 || sessionsCount < 2) {
      latestPct = weightedPct(
        completed[completed.length - 1].correctCount,
        completed[completed.length - 1].totalQuestions,
      );
      trendNotice = `${formatDomainLabel(domainKey)} has ${completed.length} recorded attempt (${totalQuestions} response(s)). Collect additional sessions for a reliable trend.`;
    } else if (difficulties.size > 1) {
      latestPct = weightedPct(totalCorrect, totalQuestions);
      trendNotice =
        'Attempts span multiple difficulty levels; compare like-for-like activities before concluding mastery.';
    } else {
      // Comparable baseline vs latest across repeated sessions at same difficulty
      const baselineSlice = completed.slice(0, Math.min(3, Math.floor(completed.length / 2) || 1));
      const baseCorrect = baselineSlice.reduce((s, r) => s + r.correctCount, 0);
      const baseTotal = baselineSlice.reduce((s, r) => s + r.totalQuestions, 0);
      baselinePct = weightedPct(baseCorrect, baseTotal);
      const latest = completed[completed.length - 1];
      latestPct = weightedPct(latest.correctCount, latest.totalQuestions);
      if (baselinePct !== null && latestPct !== null) {
        changeDelta = round1(latestPct - baselinePct);
      }
      sufficientTrendData = sessionsCount >= 3;
      trendNotice =
        sessionsCount >= 3
          ? 'Multiple comparable sessions recorded.'
          : '2 sessions recorded. A third observation strengthens trend reliability.';
    }

    summaries.push({
      domainKey,
      domainLabel: entry.label,
      attemptsCount: entry.rows.length,
      completedCount: completed.length,
      sessionsCount,
      observationsCount,
      totalCorrect,
      totalQuestions,
      weightedAccuracyPct: weightedPct(totalCorrect, totalQuestions),
      independentResponses,
      knownAssistanceResponses,
      independentRatePct: weightedPct(independentResponses, knownAssistanceResponses),
      baselinePct,
      latestPct,
      changeDelta,
      sufficientTrendData,
      trendNotice,
      comparableDifficultiesCount: difficulties.size,
    });
  }

  return summaries.sort(
    (a, b) => b.attemptsCount - a.attemptsCount || a.domainLabel.localeCompare(b.domainLabel),
  );
}

export function evaluateLearningGoals(
  goals: ReadonlyArray<IepGoal>,
  rows: ReadonlyArray<ReportMetricAttemptInput>,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): LearningGoalProgressSummary[] {
  const activeGoals = goals.filter(
    (g) => g.title !== REPORT_SHARING_GOAL_SENTINEL && g.status !== 'ARCHIVED',
  );

  return activeGoals.map((goal) => {
    const meta = parseIepGoalMetadata(goal);
    const goalDomainKey = normalizeDomainKey(meta.domain);
    const matching = [...rows]
      .filter(
        (r) =>
          normalizeDomainKey(r.skillCategory ?? r.subject, r.activityType) === goalDomainKey ||
          goalDomainKey === 'GENERAL',
      )
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

    const completed = matching.filter((r) => r.status === 'COMPLETED');
    const sessionsCount = countDistinctSessions(matching, timeZone);
    const observationsCount = matching.reduce((s, r) => s + r.educatorNotes.length, 0);
    const totalCorrect = completed.reduce((s, r) => s + r.correctCount, 0);
    const totalQuestions = completed.reduce((s, r) => s + r.totalQuestions, 0);

    let independentCount = 0;
    let knownAssistanceCount = 0;
    for (const r of completed) {
      if (r.responsesSummary) {
        independentCount += r.responsesSummary.independentResponses;
        knownAssistanceCount += r.responsesSummary.knownAssistanceResponses;
      }
    }

    const latest = completed[completed.length - 1];
    const latestAccuracyPct = latest
      ? weightedPct(latest.correctCount, latest.totalQuestions)
      : null;
    const weightedOverallPct = weightedPct(totalCorrect, totalQuestions);
    const independenceRatePct = weightedPct(independentCount, knownAssistanceCount);

    let baselinePct = meta.baselinePct;
    if (baselinePct === null && completed.length >= 2) {
      const firstSlice = completed.slice(0, Math.min(3, Math.floor(completed.length / 2) || 1));
      baselinePct = weightedPct(
        firstSlice.reduce((s, r) => s + r.correctCount, 0),
        firstSlice.reduce((s, r) => s + r.totalQuestions, 0),
      );
    }

    const changeOverTimeDelta =
      baselinePct !== null && latestAccuracyPct !== null
        ? round1(latestAccuracyPct - baselinePct)
        : null;

    const evidencePoints: LearningGoalEvidencePoint[] = completed.map((att) => ({
      date: att.completedAt ?? att.startedAt,
      label: getLocalDateKeyInTimeZone(new Date(att.completedAt ?? att.startedAt), timeZone),
      accuracyPct: Math.round(weightedPct(att.correctCount, att.totalQuestions) ?? 0),
      independentPct: att.responsesSummary
        ? weightedRoundedPct(
            att.responsesSummary.independentResponses,
            att.responsesSummary.knownAssistanceResponses,
          )
        : null,
      correctCount: att.correctCount,
      totalQuestions: att.totalQuestions,
      difficulty: att.difficulty,
    }));

    // Individualised goal status evaluation (never marks Goal Achieved from 1 attempt)
    let status: LearningGoalStatus = 'NOT_STARTED';
    let statusReason = 'No activity attempts linked to this goal yet.';

    if (meta.manualStatus) {
      status = meta.manualStatus;
      statusReason = 'Educator-verified goal status.';
    } else if (goal.status === 'ACHIEVED' && sessionsCount >= meta.minSessionsRequired) {
      status = 'GOAL_ACHIEVED';
      statusReason = 'Marked achieved by educator with repeated session evidence.';
    } else if (matching.length === 0) {
      status = 'NOT_STARTED';
      statusReason = 'No sessions recorded in this skill domain during the selected period.';
    } else if (sessionsCount < 2 || totalQuestions < 3) {
      status = 'INSUFFICIENT_DATA';
      statusReason = `Only ${sessionsCount} session (${totalQuestions} scored responses). Repeated observations across multiple sessions are needed.`;
    } else {
      const targetAcc = goal.targetMasteryPct || 80;
      const meetsAcc = weightedOverallPct !== null && weightedOverallPct >= targetAcc;
      const meetsSessions = sessionsCount >= meta.minSessionsRequired;
      const meetsObs = observationsCount >= meta.minObservationsRequired;
      const meetsInd =
        meta.requiredIndependencePct === null ||
        independenceRatePct === null ||
        independenceRatePct >= meta.requiredIndependencePct;

      if (meetsAcc && meetsSessions && meetsObs && meetsInd) {
        status = 'GOAL_ACHIEVED';
        statusReason = `Met ${targetAcc}% target (${totalCorrect}/${totalQuestions}) across ${sessionsCount} sessions.`;
      } else if (changeOverTimeDelta !== null && changeOverTimeDelta < -10) {
        status = 'NEEDS_REVIEW';
        statusReason =
          'Recent accuracy decreased relative to baseline; review support and task difficulty.';
      } else if (
        (changeOverTimeDelta !== null && changeOverTimeDelta >= 5) ||
        (weightedOverallPct !== null && weightedOverallPct >= Math.max(50, targetAcc - 15))
      ) {
        status = 'MAKING_PROGRESS';
        statusReason = meetsSessions
          ? `Progressing towards ${targetAcc}% target (${totalCorrect}/${totalQuestions} correct).`
          : `${sessionsCount} of ${meta.minSessionsRequired} sessions completed towards goal verification.`;
      } else {
        status = 'DEVELOPING';
        statusReason = 'Building foundational consistency with educator guidance.';
      }
    }

    return {
      id: goal.id,
      title: goal.title,
      domain: formatDomainLabel(goalDomainKey, meta.domain),
      learningObjective: meta.learningObjective,
      standardId: goal.standardId,
      baselinePct,
      latestAccuracyPct,
      latestCorrectCount: latest?.correctCount ?? 0,
      latestTotalQuestions: latest?.totalQuestions ?? 0,
      targetMasteryPct: goal.targetMasteryPct || 80,
      requiredIndependenceLevel: meta.requiredIndependenceLevel,
      requiredIndependencePct: meta.requiredIndependencePct,
      measurementMethod: meta.measurementMethod,
      observationFrequency: meta.observationFrequency,
      masteryCriterion: meta.masteryCriterion,
      minSessionsRequired: meta.minSessionsRequired,
      minObservationsRequired: meta.minObservationsRequired,
      targetDate: goal.targetDate,
      observationsCount,
      sessionsCount,
      totalCorrect,
      totalQuestions,
      independenceRatePct,
      independentCount,
      knownAssistanceCount,
      changeOverTimeDelta,
      status,
      statusReason,
      parentSharingApproved: meta.parentSharingApproved,
      instructionalChanges: meta.instructionalChanges,
      evidencePoints,
    };
  });
}

export function summarizeStudentAccommodations(student: Student): AccommodationsSummaryItem[] {
  const sensory = student.preferences.sensoryConfig ?? DEFAULT_SENSORY_CONFIG;
  const acc = normalizeLearnerAccommodations(
    student.accommodations,
    Boolean(student.audioCuesRequired),
  );
  const items: AccommodationsSummaryItem[] = [];

  if (student.audioCuesRequired || acc.spokenInstructions || sensory.audio.narrationVol > 0) {
    items.push({
      key: 'spoken-instructions',
      category: 'audio',
      labelEn: student.audioCuesRequired
        ? 'Spoken instructions required before starting'
        : 'Spoken instructions enabled',
      labelMs: student.audioCuesRequired
        ? 'Arahan suara diperlukan sebelum mula'
        : 'Arahan suara diaktifkan',
      technicalDetail: `Narration=${sensory.audio.narrationVol}%, AudioCuesRequired=${Boolean(student.audioCuesRequired)}`,
    });
  } else {
    items.push({
      key: 'visual-only-audio',
      category: 'audio',
      labelEn: 'Visual-first instructions (narration muted)',
      labelMs: 'Arahan visual sahaja (suara disenyapkan)',
      technicalDetail: `Narration=0%, Tone=${sensory.audio.toneProfile}`,
    });
  }

  const themeLabels: Record<string, { en: string; ms: string }> = {
    soft_cream: { en: 'Soft cream low-glare background', ms: 'Latar krim lembut kurang silau' },
    dark_slate: { en: 'Dark slate calm display', ms: 'Paparan gelap tenang' },
    high_contrast: { en: 'High-contrast display', ms: 'Paparan kontras tinggi' },
    protanopia: { en: 'Protanopia colour-safe palette', ms: 'Palet selamat warna Protanopia' },
    deuteranopia: {
      en: 'Deuteranopia colour-safe palette',
      ms: 'Palet selamat warna Deuteranopia',
    },
    tritanopia: { en: 'Tritanopia colour-safe palette', ms: 'Palet selamat warna Tritanopia' },
  };
  const themeCopy = themeLabels[sensory.visual.theme] ?? themeLabels.soft_cream;
  items.push({
    key: 'visual-theme',
    category: 'visual',
    labelEn: themeCopy.en,
    labelMs: themeCopy.ms,
    technicalDetail: `Theme=${sensory.visual.theme}`,
  });

  if (sensory.visual.fontScale > 1.05 || sensory.visual.fontFamily !== 'Atkinson') {
    items.push({
      key: 'typography',
      category: 'visual',
      labelEn:
        sensory.visual.fontScale > 1.05
          ? `Larger readable text (${sensory.visual.fontScale.toFixed(1)}x · ${sensory.visual.fontFamily})`
          : `${sensory.visual.fontFamily} readable typeface`,
      labelMs:
        sensory.visual.fontScale > 1.05
          ? `Teks lebih besar (${sensory.visual.fontScale.toFixed(1)}x · ${sensory.visual.fontFamily})`
          : `Fon mudah baca ${sensory.visual.fontFamily}`,
      technicalDetail: `Font=${sensory.visual.fontFamily} (${sensory.visual.fontScale}x)`,
    });
  }

  if (sensory.visual.reduceMotion) {
    items.push({
      key: 'reduce-motion',
      category: 'visual',
      labelEn: 'Reduced screen motion and gentle transitions',
      labelMs: 'Pergerakan skrin dikurangkan',
      technicalDetail: 'ReduceMotion=On',
    });
  }

  if (sensory.visual.focusMode) {
    items.push({
      key: 'focus-mode',
      category: 'visual',
      labelEn: 'Focus mode enabled to reduce distractions',
      labelMs: 'Mod fokus diaktifkan untuk kurangkan gangguan',
      technicalDetail: 'FocusMode=On',
    });
  }

  items.push({
    key: 'motor-interaction',
    category: 'motor',
    labelEn:
      sensory.motor.inputMode === 'tap_only' || acc.tapOnlyInteraction
        ? 'Tap-based interaction (no drag required)'
        : 'Tap and optional drag interaction',
    labelMs:
      sensory.motor.inputMode === 'tap_only' || acc.tapOnlyInteraction
        ? 'Interaksi sentuhan sahaja (tanpa seretan)'
        : 'Interaksi sentuhan dan seretan pilihan',
    technicalDetail: `Input=${sensory.motor.inputMode}, Debounce=${sensory.motor.tapDebounceMs}ms`,
  });

  if (acc.additionalResponseTimeMs > 0) {
    const sec = Math.round(acc.additionalResponseTimeMs / 1000);
    items.push({
      key: 'extra-time',
      category: 'learning',
      labelEn: `Additional response time (+${sec}s)`,
      labelMs: `Masa tindak balas tambahan (+${sec}s)`,
      technicalDetail: `AdditionalResponseTimeMs=${acc.additionalResponseTimeMs}`,
    });
  }

  if (acc.reducedAnswerChoices) {
    items.push({
      key: 'reduced-choices',
      category: 'learning',
      labelEn: 'Fewer answer choices shown per question',
      labelMs: 'Pilihan jawapan dikurangkan setiap soalan',
      technicalDetail: 'ReducedAnswerChoices=true',
    });
  }

  if (acc.simplifiedWording) {
    items.push({
      key: 'simplified-wording',
      category: 'learning',
      labelEn: 'Simplified step-by-step wording',
      labelMs: 'Ayat arahan ringkas langkah demi langkah',
      technicalDetail: 'SimplifiedWording=true',
    });
  }

  return items;
}

export function buildDeterministicNarrativeSummary(params: {
  displayName: string;
  sessionsCount: number;
  completedAttempts: number;
  totalAttempts: number;
  totalCorrect: number;
  totalQuestions: number;
  assistance: AssistanceBreakdownSummary;
  domains: DomainSkillProgressSummary[];
  goals: LearningGoalProgressSummary[];
}): ReportNarrativeSummary {
  const {
    displayName,
    sessionsCount,
    completedAttempts,
    totalAttempts,
    totalCorrect,
    totalQuestions,
    assistance,
    domains,
    goals,
  } = params;

  if (completedAttempts === 0) {
    return {
      strengths: `${displayName} has ${totalAttempts} recorded attempt(s) in this period with ${sessionsCount} distinct session(s). Evidence-based highlights will populate once activities are completed.`,
      emergingSkills: 'Insufficient completed activity evidence in this reporting period.',
      continuedPractice:
        'Continue introducing short, predictable activities with familiar sensory accommodations.',
      nextTeachingFocus:
        'Complete 2 to 3 comparable activities across separate sessions to establish a reliable baseline.',
    };
  }

  const accPct = weightedRoundedPct(totalCorrect, totalQuestions);
  const strongestDomain = [...domains]
    .filter((d) => d.weightedAccuracyPct !== null && d.totalQuestions > 0)
    .sort((a, b) => (b.weightedAccuracyPct ?? 0) - (a.weightedAccuracyPct ?? 0))[0];

  const indClause =
    assistance.knownAssistanceResponses > 0 && assistance.independentRatePct !== null
      ? ` ${displayName} completed ${assistance.independentResponses} of ${assistance.knownAssistanceResponses} responses independently (${Math.round(assistance.independentRatePct)}%) where assistance was recorded.`
      : '';

  const strengths = strongestDomain
    ? `${displayName} completed ${completedAttempts} of ${totalAttempts} activities across ${sessionsCount} session(s) (${totalCorrect}/${totalQuestions} correct, ${accPct ?? 0}%), with highest consistency in ${strongestDomain.domainLabel} (${strongestDomain.totalCorrect}/${strongestDomain.totalQuestions}).${indClause}`
    : `${displayName} completed ${completedAttempts} of ${totalAttempts} activities across ${sessionsCount} session(s) (${totalCorrect}/${totalQuestions} correct).${indClause}`;

  const smallSampleDomains = domains.filter((d) => d.completedCount > 0 && d.sessionsCount < 2);
  const emergingDomains = domains.filter(
    (d) => d.completedCount > 0 && (d.weightedAccuracyPct ?? 100) < 80 && d.sessionsCount >= 2,
  );
  const emergingSkills =
    emergingDomains.length > 0
      ? `Developing consistency in ${emergingDomains.map((d) => `${d.domainLabel} (${d.totalCorrect}/${d.totalQuestions})`).join(', ')}.`
      : smallSampleDomains.length > 0
        ? `${smallSampleDomains.map((d) => `${d.domainLabel} (${d.totalCorrect}/${d.totalQuestions})`).join(', ')} has limited session data; collect additional observations before judging trend.`
        : 'All active skill domains show steady engagement across recorded sessions.';

  const needsReviewGoals = goals.filter(
    (g) => g.status === 'NEEDS_REVIEW' || g.status === 'DEVELOPING',
  );
  const continuedPractice =
    needsReviewGoals.length > 0
      ? `Continue structured practice for ${needsReviewGoals.map((g) => g.title).join(', ')} using current scaffolding supports.`
      : assistance.hintOrVisualPromptResponses + assistance.guidedRetryResponses > 0
        ? `Recorded ${assistance.hintOrVisualPromptResponses} prompt-assisted and ${assistance.guidedRetryResponses} guided responses; gradually fade prompts as confidence grows.`
        : 'Maintain consistent practice routines and capture educator assistance notes after each session.';

  const lowEvidenceDomain = domains.find((d) => d.sessionsCount < 2);
  const nextTeachingFocus = needsReviewGoals[0]
    ? `Focus next teaching sessions on "${needsReviewGoals[0].title}" (${needsReviewGoals[0].domain}) while tracking independence.`
    : lowEvidenceDomain
      ? `Continue strengths in ${strongestDomain?.domainLabel ?? 'active skills'} and gather more observations in ${lowEvidenceDomain.domainLabel}.`
      : `Advance or consolidate ${strongestDomain?.domainLabel ?? 'core skills'} across another independent session and review individual goal targets.`;

  return {
    strengths,
    emergingSkills,
    continuedPractice,
    nextTeachingFocus,
  };
}

export function buildHomePracticeRecommendations(
  catalog: ReadonlyArray<HomePracticeActivityRecord>,
  approvedCodes: ReadonlyArray<string>,
  approvedForParents: boolean,
): ApprovedHomePracticeItem[] {
  const approvedSet = new Set(approvedCodes);
  return catalog.map((item) => {
    const isMath = item.domain.toLowerCase().includes('numer');
    const isLiteracy = item.domain.toLowerCase().includes('liter');
    return {
      code: item.code,
      title: item.title,
      domain: item.domain,
      skillPractised: item.domain,
      estimatedMinutes: item.estimatedMinutes,
      description: item.description,
      materialsNeeded: isMath
        ? 'Everyday household items (fruit pieces, spoons, or cups)'
        : isLiteracy
          ? 'Picture cards or labelled household objects'
          : 'Quiet table space and familiar everyday objects',
      adultSupportLevel:
        item.tierScope === 'KINDERGARTEN'
          ? 'Stay beside the learner and model one example first'
          : 'Offer short verbal prompts only if the learner pauses',
      approvedForParents:
        approvedForParents && (approvedSet.size === 0 || approvedSet.has(item.code)),
    };
  });
}
