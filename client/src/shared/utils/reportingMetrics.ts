import type { ActivityType } from '../models/activity.model.js';
import type { IepGoal } from '../models/classroom.model.js';
import {
  OBSERVATION_CATEGORIES,
  type AssistanceLevel,
  type EducatorNote,
  type ObservationCategory,
  type SessionComparisonEntry,
} from '../models/progress.model.js';
import type { DifficultyLevel } from '../models/student.model.js';
import type {
  HistoricalComparisonGroup,
  IndependenceBreakdown,
  LearningGoalInstructionalChange,
  LearningGoalStatus,
  ProgressClassification,
  ProgressClassificationThresholds,
  SkillProgressSummary,
  TeacherReportComments,
} from '../types/report.types.js';
import { DEFAULT_REPORT_TIMEZONE, getLocalDateKeyInTimeZone } from './reportWindow.js';

export const REPORT_SHARING_GOAL_SENTINEL = '__MINDSPARK_REPORT_SHARING__';
export const TEACHER_COMMENT_GOAL_SENTINEL = '__MINDSPARK_TEACHER_COMMENT__';
export const REPORT_THRESHOLDS_GOAL_SENTINEL = '__MINDSPARK_REPORT_THRESHOLDS__';

export const DEFAULT_CLASSIFICATION_THRESHOLDS: ProgressClassificationThresholds = {
  consistentMinPct: 85,
  developingMinPct: 60,
  minValidResponses: 5,
  minDistinctSessions: 2,
};

export interface ReportResponseSummaryInput {
  totalResponses: number;
  knownAssistanceResponses: number;
  missingAssistanceResponses: number;
  independentResponses: number;
  hintAssistedResponses: number;
  visualPromptResponses?: number;
  verbalPromptResponses?: number;
  gestureAssistanceResponses?: number;
  physicalAssistanceResponses?: number;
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

interface TeacherCommentEnvelope {
  kind: 'mindspark.teacher_comment.v1';
  comments: string;
  nextTeachingSteps: string;
  updatedBy?: string;
  updatedAt?: string;
}

interface ReportThresholdsEnvelope {
  kind: 'mindspark.report_thresholds.v1';
  consistentMinPct: number;
  developingMinPct: number;
  minValidResponses: number;
  minDistinctSessions: number;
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

/** Integer rounded percentage (`Math.round(n/N * 100)`), or `null` when `denominator <= 0`. */
export function weightedRoundedPct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return Math.round((numerator / denominator) * 100);
}

export function formatPercentage(value: number | null | undefined, emptyLabel = 'No Data'): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return emptyLabel;
  }
  return `${Math.round(value)}%`;
}

export function formatFractionLabel(
  numerator: number,
  denominator: number,
  noun = 'correct',
): string {
  if (denominator <= 0) {
    return 'No scored responses recorded';
  }
  return `${numerator} of ${denominator} ${noun}`;
}

export function countDistinctSessions(
  attempts: readonly { sessionId?: string; startedAt: string }[],
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): number {
  const keys = new Set<string>();
  for (const attempt of attempts) {
    keys.add(attempt.sessionId ?? getLocalDateKeyInTimeZone(new Date(attempt.startedAt), timeZone));
  }
  return keys.size;
}

export function normalizeThresholds(
  thresholds?: Partial<ProgressClassificationThresholds>,
): ProgressClassificationThresholds {
  const consistentMinPct = Math.min(
    100,
    Math.max(
      1,
      Math.round(
        thresholds?.consistentMinPct ?? DEFAULT_CLASSIFICATION_THRESHOLDS.consistentMinPct,
      ),
    ),
  );
  const developingMinPct = Math.min(
    consistentMinPct,
    Math.max(
      0,
      Math.round(
        thresholds?.developingMinPct ?? DEFAULT_CLASSIFICATION_THRESHOLDS.developingMinPct,
      ),
    ),
  );
  const minValidResponses = Math.max(
    1,
    Math.round(
      thresholds?.minValidResponses ?? DEFAULT_CLASSIFICATION_THRESHOLDS.minValidResponses,
    ),
  );
  const minDistinctSessions = Math.max(
    1,
    Math.round(
      thresholds?.minDistinctSessions ?? DEFAULT_CLASSIFICATION_THRESHOLDS.minDistinctSessions,
    ),
  );
  return {
    consistentMinPct,
    developingMinPct,
    minValidResponses,
    minDistinctSessions,
  };
}

/**
 * Deterministic, configurable progress classification.
 * Never classifies 1 response or 1 session as Consistent mastery under default thresholds.
 */
export function classifySkillProgress(
  accuracyPct: number | null,
  totalResponses: number,
  distinctSessions: number,
  thresholds?: Partial<ProgressClassificationThresholds>,
): {
  classification: ProgressClassification;
  classificationLabel: string;
  sufficientEvidence: boolean;
  evidenceNote: string;
} {
  const t = normalizeThresholds(thresholds);
  if (accuracyPct === null || totalResponses <= 0) {
    return {
      classification: 'INSUFFICIENT_DATA',
      classificationLabel: 'Insufficient observations',
      sufficientEvidence: false,
      evidenceNote: 'No scored responses recorded in this period',
    };
  }
  if (totalResponses < t.minValidResponses || distinctSessions < t.minDistinctSessions) {
    return {
      classification: 'INSUFFICIENT_DATA',
      classificationLabel: 'Insufficient observations',
      sufficientEvidence: false,
      evidenceNote: `Requires at least ${t.minValidResponses} responses across ${t.minDistinctSessions} sessions (${totalResponses} responses in ${distinctSessions} ${distinctSessions === 1 ? 'session' : 'sessions'})`,
    };
  }
  if (accuracyPct >= t.consistentMinPct) {
    return {
      classification: 'CONSISTENT',
      classificationLabel: 'Consistent',
      sufficientEvidence: true,
      evidenceNote: `At or above ${t.consistentMinPct}% across ${totalResponses} responses in ${distinctSessions} sessions`,
    };
  }
  if (accuracyPct >= t.developingMinPct) {
    return {
      classification: 'DEVELOPING',
      classificationLabel: 'Developing',
      sufficientEvidence: true,
      evidenceNote: `Between ${t.developingMinPct}% and ${t.consistentMinPct - 1}% across ${totalResponses} responses in ${distinctSessions} sessions`,
    };
  }
  return {
    classification: 'EMERGING',
    classificationLabel: 'Emerging',
    sufficientEvidence: true,
    evidenceNote: `Below ${t.developingMinPct}% across ${totalResponses} responses in ${distinctSessions} sessions`,
  };
}

export function computeCompletionRate(attempts: readonly ReportMetricAttemptInput[]): {
  completed: number;
  total: number;
  ratePct: number | null;
} {
  const total = attempts.length;
  const completed = attempts.filter((a) => a.status === 'COMPLETED').length;
  return {
    completed,
    total,
    ratePct: weightedPct(completed, total),
  };
}

export function computeResponseAccuracy(attempts: readonly ReportMetricAttemptInput[]): {
  correct: number;
  total: number;
  ratePct: number | null;
} {
  const completed = attempts.filter((a) => a.status === 'COMPLETED');
  const correct = completed.reduce((sum, a) => sum + a.correctCount, 0);
  const total = completed.reduce((sum, a) => sum + a.totalQuestions, 0);
  return {
    correct,
    total,
    ratePct: weightedPct(correct, total),
  };
}

/**
 * Computes independence STRICTLY from responses with explicit recorded assistance status.
 * Unrecorded/missing assistance responses are tracked separately and never counted as independent.
 */
export function computeIndependentResponseRate(attempts: readonly ReportMetricAttemptInput[]): {
  independent: number;
  knownAssistance: number;
  missingAssistance: number;
  totalScored: number;
  ratePct: number | null;
} {
  let independent = 0;
  let knownAssistance = 0;
  let missingAssistance = 0;
  let totalScored = 0;

  for (const attempt of attempts) {
    const rs = attempt.responsesSummary;
    if (rs) {
      totalScored += rs.totalResponses;
      knownAssistance += rs.knownAssistanceResponses;
      missingAssistance += rs.missingAssistanceResponses;
      independent += rs.independentResponses;
    } else if (attempt.status === 'COMPLETED') {
      totalScored += attempt.totalQuestions;
      missingAssistance += attempt.totalQuestions;
    }
  }

  return {
    independent,
    knownAssistance,
    missingAssistance,
    totalScored,
    ratePct: weightedPct(independent, knownAssistance),
  };
}

export function computeRetryFrequency(attempts: readonly ReportMetricAttemptInput[]): {
  retryResponses: number;
  totalScored: number;
  totalRetries: number;
  ratePct: number | null;
} {
  let retryResponses = 0;
  let totalScored = 0;
  let totalRetries = 0;

  for (const attempt of attempts) {
    totalRetries += attempt.retries;
    const rs = attempt.responsesSummary;
    if (rs) {
      totalScored += rs.totalResponses;
      retryResponses += rs.retryResponses;
    } else if (attempt.status === 'COMPLETED') {
      totalScored += attempt.totalQuestions;
    }
  }

  return {
    retryResponses,
    totalScored,
    totalRetries,
    ratePct: weightedPct(retryResponses, totalScored),
  };
}

export function computeAssistanceDistribution(
  attempts: readonly ReportMetricAttemptInput[],
  notes: readonly EducatorNote[],
): IndependenceBreakdown {
  const accuracy = computeResponseAccuracy(attempts);
  const ind = computeIndependentResponseRate(attempts);
  const retry = computeRetryFrequency(attempts);

  let visualPromptResponses = 0;
  let verbalPromptResponses = 0;
  let gestureAssistanceResponses = 0;
  let physicalAssistanceResponses = 0;
  let guidedRetryResponses = 0;

  for (const attempt of attempts) {
    const rs = attempt.responsesSummary;
    if (!rs) continue;
    visualPromptResponses += rs.visualPromptResponses ?? rs.hintAssistedResponses;
    verbalPromptResponses += rs.verbalPromptResponses ?? 0;
    gestureAssistanceResponses += rs.gestureAssistanceResponses ?? 0;
    physicalAssistanceResponses += rs.physicalAssistanceResponses ?? 0;
    guidedRetryResponses += rs.guidedResponses;
  }

  const byCategory: Record<string, number> = {};
  let independentNotes = 0;
  let verbalPromptNotes = 0;
  let physicalGuidanceNotes = 0;
  let fullAssistanceNotes = 0;

  for (const note of notes) {
    if (note.assistanceLevel === 'INDEPENDENT') independentNotes += 1;
    else if (note.assistanceLevel === 'VERBAL_PROMPT') verbalPromptNotes += 1;
    else if (note.assistanceLevel === 'PHYSICAL_GUIDANCE') physicalGuidanceNotes += 1;
    else if (note.assistanceLevel === 'FULL_ASSISTANCE') fullAssistanceNotes += 1;

    if (note.category) {
      byCategory[note.category] = (byCategory[note.category] ?? 0) + 1;
    }
  }

  return {
    totalScoredResponses: Math.max(accuracy.total, ind.totalScored),
    correctResponses: accuracy.correct,
    accuracyPct: accuracy.ratePct,
    knownAssistanceResponses: ind.knownAssistance,
    missingAssistanceResponses: ind.missingAssistance,
    independentResponses: ind.independent,
    independentRatePct: ind.ratePct,
    visualPromptResponses,
    verbalPromptResponses,
    gestureAssistanceResponses,
    physicalAssistanceResponses,
    guidedRetryResponses,
    retryResponses: retry.retryResponses,
    totalRetries: retry.totalRetries,
    retryRatePct: retry.ratePct,
    educatorObservationCounts: {
      totalNotes: notes.length,
      independent: independentNotes,
      verbalPrompt: verbalPromptNotes,
      physicalGuidance: physicalGuidanceNotes,
      fullAssistance: fullAssistanceNotes,
      byCategory,
    },
  };
}

function toSessionEntry(attempt: ReportMetricAttemptInput): SessionComparisonEntry {
  return {
    attemptId: attempt.id,
    sessionId: attempt.sessionId,
    activityId: attempt.activityId,
    activityCode: attempt.activityCode,
    activityTitle: attempt.activityTitle,
    activityType: attempt.activityType,
    skillCategory: attempt.skillCategory,
    subject: attempt.subject,
    difficulty: attempt.difficulty,
    status: attempt.status as SessionComparisonEntry['status'],
    accuracy: round1(attempt.accuracy),
    correctCount: attempt.correctCount,
    totalQuestions: attempt.totalQuestions,
    retries: attempt.retries,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt ?? attempt.startedAt,
    educatorNotes: attempt.educatorNotes,
  };
}

/**
 * Groups COMPLETED attempts strictly by identical `activityId + difficulty`
 * so unrelated activities or difficulty tiers are never compared directly.
 */
export function computeComparableHistoryGroups(
  attempts: readonly ReportMetricAttemptInput[],
): HistoricalComparisonGroup[] {
  const byKey = new Map<string, ReportMetricAttemptInput[]>();
  for (const attempt of attempts) {
    const key = `${attempt.activityId}::${attempt.difficulty}`;
    const list = byKey.get(key) ?? [];
    list.push(attempt);
    byKey.set(key, list);
  }

  const groups: HistoricalComparisonGroup[] = [];
  for (const list of byKey.values()) {
    const ordered = [...list].sort(
      (a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
    );
    const completed = ordered.filter((a) => a.status === 'COMPLETED' && a.totalQuestions > 0);
    if (completed.length === 0) continue;

    const first = completed[0];
    const latest = completed[completed.length - 1];
    const firstAccuracyPct =
      weightedPct(first.correctCount, first.totalQuestions) ?? round1(first.accuracy);
    const latestAccuracyPct =
      weightedPct(latest.correctCount, latest.totalQuestions) ?? round1(latest.accuracy);
    const accuracyDeltaPts =
      completed.length >= 2 ? round1(latestAccuracyPct - firstAccuracyPct) : 0;

    groups.push({
      activityId: first.activityId,
      activityCode: first.activityCode,
      activityTitle: first.activityTitle,
      activityType: first.activityType,
      difficulty: first.difficulty,
      attemptsCount: ordered.length,
      completedCount: completed.length,
      firstAccuracyPct,
      latestAccuracyPct,
      accuracyDeltaPts,
      sessions: completed.map(toSessionEntry),
    });
  }

  return groups.sort((a, b) => {
    const aLatest = a.sessions[a.sessions.length - 1]?.startedAt ?? '';
    const bLatest = b.sessions[b.sessions.length - 1]?.startedAt ?? '';
    return new Date(bLatest).getTime() - new Date(aLatest).getTime();
  });
}

function resolveSkillLabel(attempt: ReportMetricAttemptInput): string {
  const raw = attempt.skillCategory?.trim();
  if (raw) return raw;
  return DOMAIN_LABELS[attempt.activityType] ?? attempt.activityType;
}

export function computeSkillProgressList(
  attempts: readonly ReportMetricAttemptInput[],
  thresholds?: Partial<ProgressClassificationThresholds>,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): SkillProgressSummary[] {
  const bySkill = new Map<string, { label: string; attempts: ReportMetricAttemptInput[] }>();
  for (const attempt of attempts) {
    const label = resolveSkillLabel(attempt);
    const key = label.toLowerCase();
    const bucket = bySkill.get(key) ?? { label, attempts: [] };
    bucket.attempts.push(attempt);
    bySkill.set(key, bucket);
  }

  const allComparisons = computeComparableHistoryGroups(attempts);
  const results: SkillProgressSummary[] = [];

  for (const [skillKey, bucket] of bySkill.entries()) {
    const completed = bucket.attempts.filter((a) => a.status === 'COMPLETED');
    const totalCorrect = completed.reduce((sum, a) => sum + a.correctCount, 0);
    const totalQuestions = completed.reduce((sum, a) => sum + a.totalQuestions, 0);
    const sessionsCount = countDistinctSessions(completed.length > 0 ? completed : [], timeZone);
    const accuracyPct = weightedPct(totalCorrect, totalQuestions);
    const verdict = classifySkillProgress(accuracyPct, totalQuestions, sessionsCount, thresholds);

    // Check like-for-like history within this skill without blending different activities
    const matchingGroups = allComparisons.filter((g) => {
      const sample = bucket.attempts.find(
        (a) => a.activityId === g.activityId && a.difficulty === g.difficulty,
      );
      return Boolean(sample);
    });
    const comparableGroups = matchingGroups.filter((g) => g.completedCount >= 2);
    const comparableDeltaPts =
      comparableGroups.length === 1 ? comparableGroups[0].accuracyDeltaPts : null;
    const comparableSessionsCount = comparableGroups.reduce(
      (max, g) => Math.max(max, g.completedCount),
      0,
    );

    results.push({
      skillKey,
      skillName: bucket.label,
      attemptsCount: bucket.attempts.length,
      completedCount: completed.length,
      sessionsCount,
      totalCorrect,
      totalQuestions,
      accuracyPct,
      classification: verdict.classification,
      classificationLabel: verdict.classificationLabel,
      sufficientEvidence: verdict.sufficientEvidence,
      evidenceNote: verdict.evidenceNote,
      comparableDeltaPts,
      comparableSessionsCount,
    });
  }

  return results.sort((a, b) => {
    if (b.totalQuestions !== a.totalQuestions) return b.totalQuestions - a.totalQuestions;
    return a.skillName.localeCompare(b.skillName);
  });
}

const CATEGORY_PREFIX_RE = /^\[Category:\s*([^\]]+)\]\s*\n?/;

export function composeObservationText(text: string, category?: ObservationCategory): string {
  const cleanText = text.replace(CATEGORY_PREFIX_RE, '').trim();
  if (!category) return cleanText;
  return `[Category: ${category}]\n${cleanText}`;
}

export function parseObservationText(rawText: string): {
  category?: ObservationCategory;
  text: string;
} {
  const match = rawText.match(CATEGORY_PREFIX_RE);
  if (!match) {
    return { text: rawText };
  }
  const candidate = match[1].trim();
  const validCategory = OBSERVATION_CATEGORIES.find(
    (c) => c.toLowerCase() === candidate.toLowerCase(),
  );
  if (!validCategory) {
    return { text: rawText };
  }
  return {
    category: validCategory,
    text: rawText.slice(match[0].length).trim(),
  };
}

export function serializeTeacherCommentEnvelope(input: TeacherReportComments): string {
  const payload: TeacherCommentEnvelope = {
    kind: 'mindspark.teacher_comment.v1',
    comments: input.comments,
    nextTeachingSteps: input.nextTeachingSteps,
    updatedBy: input.updatedBy,
    updatedAt: input.updatedAt,
  };
  return JSON.stringify(payload);
}

export function parseTeacherCommentEnvelope(rawDescription: string): TeacherReportComments | null {
  try {
    const parsed = JSON.parse(rawDescription) as Partial<TeacherCommentEnvelope>;
    if (parsed && parsed.kind === 'mindspark.teacher_comment.v1') {
      return {
        comments: typeof parsed.comments === 'string' ? parsed.comments : '',
        nextTeachingSteps:
          typeof parsed.nextTeachingSteps === 'string' ? parsed.nextTeachingSteps : '',
        updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : undefined,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      };
    }
  } catch {
    // ignore invalid payload
  }
  return null;
}

export function serializeThresholdsEnvelope(thresholds: ProgressClassificationThresholds): string {
  const normalized = normalizeThresholds(thresholds);
  const payload: ReportThresholdsEnvelope = {
    kind: 'mindspark.report_thresholds.v1',
    ...normalized,
  };
  return JSON.stringify(payload);
}

export function parseThresholdsEnvelope(
  rawDescription: string,
): ProgressClassificationThresholds | null {
  try {
    const parsed = JSON.parse(rawDescription) as Partial<ReportThresholdsEnvelope>;
    if (parsed && parsed.kind === 'mindspark.report_thresholds.v1') {
      return normalizeThresholds(parsed);
    }
  } catch {
    // ignore invalid payload
  }
  return null;
}

/**
 * Legacy metadata parser preserved solely for `curriculum_service` IEP goal CRUD.
 */
export function parseIepGoalMetadata(
  goal: Pick<IepGoal, 'title' | 'description' | 'targetMasteryPct'>,
): {
  learningObjective: string;
  domain?: string;
  baselinePct?: number | null;
  requiredIndependenceLevel?: AssistanceLevel;
  requiredIndependencePct?: number | null;
  measurementMethod?: string;
  observationFrequency?: string;
  masteryCriterion?: string;
  minSessionsRequired: number;
  minObservationsRequired: number;
  manualStatus?: LearningGoalStatus;
  parentSharingApproved: boolean;
  instructionalChanges: LearningGoalInstructionalChange[];
} {
  try {
    const parsed = JSON.parse(goal.description) as Partial<IepGoalMetadataEnvelope>;
    if (parsed && parsed.kind === 'mindspark.goal.v1') {
      return {
        learningObjective: parsed.learningObjective ?? goal.title,
        domain: parsed.domain,
        baselinePct: parsed.baselinePct ?? null,
        requiredIndependenceLevel: parsed.requiredIndependenceLevel,
        requiredIndependencePct: parsed.requiredIndependencePct ?? null,
        measurementMethod: parsed.measurementMethod,
        observationFrequency: parsed.observationFrequency,
        masteryCriterion:
          parsed.masteryCriterion ?? `${goal.targetMasteryPct}% accuracy across 2 sessions`,
        minSessionsRequired:
          typeof parsed.minSessionsRequired === 'number' && parsed.minSessionsRequired >= 1
            ? parsed.minSessionsRequired
            : 2,
        minObservationsRequired:
          typeof parsed.minObservationsRequired === 'number' && parsed.minObservationsRequired >= 1
            ? parsed.minObservationsRequired
            : 3,
        manualStatus: parsed.manualStatus,
        parentSharingApproved: Boolean(parsed.parentSharingApproved),
        instructionalChanges: Array.isArray(parsed.instructionalChanges)
          ? parsed.instructionalChanges
          : [],
      };
    }
  } catch {
    // Plain-text goal description
  }
  return {
    learningObjective: goal.description || goal.title,
    baselinePct: null,
    masteryCriterion: `${goal.targetMasteryPct}% accuracy`,
    minSessionsRequired: 2,
    minObservationsRequired: 3,
    parentSharingApproved: false,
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
