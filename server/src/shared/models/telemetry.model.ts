import type { SensoryConfig } from './sensory.model.js';

export type LearningEventType =
  | 'card_shown'
  | 'hint_used'
  | 'attempt_wrong'
  | 'attempt_correct'
  | 'rapid_tap_detected'
  | 'calm_corner_enter'
  | 'calm_corner_exit'
  | 'session_paused_by_teacher';

export const LEARNING_EVENT_TYPES: readonly LearningEventType[] = [
  'card_shown',
  'hint_used',
  'attempt_wrong',
  'attempt_correct',
  'rapid_tap_detected',
  'calm_corner_enter',
  'calm_corner_exit',
  'session_paused_by_teacher',
] as const;

export type AssistanceClassification = 'INDEPENDENT' | 'HINT_ASSISTED' | 'GUIDED';

export const LEARNING_EVENT_SCHEMA_VERSION = 1 as const;

/** Rapid-tapping: strictly more than 4 taps within 2 seconds (>= 5 taps in <= 2000ms). */
export const RAPID_TAP_WINDOW_MS = 2000;
export const RAPID_TAP_MIN_TAPS = 5;

/** Needs Prompt triggers: idle > 45s OR >= 3 retries on the same card. */
export const NEEDS_PROMPT_IDLE_MS = 45_000;
export const NEEDS_PROMPT_RETRY_THRESHOLD = 3;

/** Bottleneck rule: > 40% of class requires hints or retries for a card/skill. */
export const BOTTLENECK_THRESHOLD_PCT = 40;

export interface LearningEventInput {
  eventId: string; // UUID v4
  studentId: string;
  sessionId?: string;
  lessonId: string;
  cardId: string;
  timestampUtc: string; // ISO-8601 UTC timestamp
  eventType: LearningEventType;
  latencyMs?: number;
  attemptNumber?: number;
  activeSensorySnapshot: SensoryConfig;
  schemaVersion?: number;
  clientSeq?: number;
  deviceId?: string;
  idempotencyKey?: string;
  payload?: Record<string, unknown>;
}

export interface LearningEventRecord extends LearningEventInput {
  id: string;
  schemaVersion: number;
  receivedAtUtc: string;
}

export function deriveAssistanceClassification(
  attemptNumber: number,
  hintUsed: boolean,
): AssistanceClassification {
  if (attemptNumber <= 1 && !hintUsed) {
    return 'INDEPENDENT';
  }
  if (hintUsed || attemptNumber === 2) {
    return 'HINT_ASSISTED';
  }
  return 'GUIDED';
}

export type MasteryStatus = 'NOT_STARTED' | 'EMERGING' | 'DEVELOPING' | 'MASTERED';

export interface MasteryStatusMeta {
  status: MasteryStatus;
  label: string;
  symbol: string;
  ariaLabel: string;
}

export const MASTERY_STATUS_META: Record<MasteryStatus, MasteryStatusMeta> = {
  NOT_STARTED: {
    status: 'NOT_STARTED',
    label: 'Not Started',
    symbol: '○',
    ariaLabel: 'Not started',
  },
  EMERGING: {
    status: 'EMERGING',
    label: 'Emerging',
    symbol: '◔',
    ariaLabel: 'Emerging — below 50 percent independent',
  },
  DEVELOPING: {
    status: 'DEVELOPING',
    label: 'Developing',
    symbol: '◑',
    ariaLabel:
      'Developing — 50 to 79 percent independent, or at least 80 percent in a single session',
  },
  MASTERED: {
    status: 'MASTERED',
    label: 'Mastered',
    symbol: '★',
    ariaLabel: 'Mastered — at least 80 percent independent across 2 or more sessions',
  },
};

/**
 * Computes mastery status from deterministic independent response rate and distinct session count:
 * - NOT_STARTED: 0 attempts / sessions
 * - EMERGING: < 50% independent
 * - DEVELOPING: 50-79% independent (or >= 80% with < 2 distinct sessions)
 * - MASTERED: >= 80% independent across >= 2 separate sessions
 */
export function computeMasteryStatus(
  independentRatePct: number | null,
  distinctSessionsCount: number,
  thresholds?: { masteredMinPct?: number; developingMinPct?: number; masteredMinSessions?: number },
): MasteryStatus {
  if (independentRatePct === null || distinctSessionsCount <= 0) {
    return 'NOT_STARTED';
  }
  const masteredMinPct = thresholds?.masteredMinPct ?? 80;
  const developingMinPct = thresholds?.developingMinPct ?? 50;
  const masteredMinSessions = thresholds?.masteredMinSessions ?? 2;

  if (independentRatePct >= masteredMinPct && distinctSessionsCount >= masteredMinSessions) {
    return 'MASTERED';
  }
  if (independentRatePct >= developingMinPct) {
    return 'DEVELOPING';
  }
  return 'EMERGING';
}

export type InterventionGroupCode = 'GROUP_A' | 'GROUP_B' | 'GROUP_C';

export interface InterventionThresholds {
  groupAMinIndependentPct: number; // default 85
  groupBMinIndependentPct: number; // default 60
  highPromptDependencyPct: number; // default 45
  rapidTapIndicatorThreshold: number; // default 5
}

export const DEFAULT_INTERVENTION_THRESHOLDS: InterventionThresholds = {
  groupAMinIndependentPct: 85,
  groupBMinIndependentPct: 60,
  highPromptDependencyPct: 45,
  rapidTapIndicatorThreshold: 5,
};

export interface InterventionPlacement {
  group: InterventionGroupCode;
  label: string;
  reason: string;
}

export function classifyInterventionGroup(
  metrics: {
    independentRatePct: number | null;
    promptDependencyPct: number;
    rapidTapEvents: number;
    stalledSessions: number;
  },
  thresholds: InterventionThresholds = DEFAULT_INTERVENTION_THRESHOLDS,
): InterventionPlacement {
  if (metrics.independentRatePct === null) {
    return {
      group: 'GROUP_C',
      label: 'Group C — Targeted Support',
      reason: 'No completed independent responses recorded in the selected period.',
    };
  }

  const hasHighPromptDependency = metrics.promptDependencyPct >= thresholds.highPromptDependencyPct;
  const hasHighRapidTap = metrics.rapidTapEvents >= thresholds.rapidTapIndicatorThreshold;
  const hasStalledIndicator = metrics.stalledSessions >= 2;

  if (
    metrics.independentRatePct < thresholds.groupBMinIndependentPct ||
    hasHighPromptDependency ||
    hasHighRapidTap ||
    hasStalledIndicator
  ) {
    const reasons: string[] = [];
    if (metrics.independentRatePct < thresholds.groupBMinIndependentPct) {
      reasons.push(
        `Independent mastery ${metrics.independentRatePct.toFixed(1)}% is below ${thresholds.groupBMinIndependentPct}%`,
      );
    }
    if (hasHighPromptDependency) {
      reasons.push(
        `Prompt dependency ${metrics.promptDependencyPct.toFixed(1)}% ≥ ${thresholds.highPromptDependencyPct}%`,
      );
    }
    if (hasHighRapidTap) {
      reasons.push(
        `${metrics.rapidTapEvents} rapid-tap events (≥ ${thresholds.rapidTapIndicatorThreshold})`,
      );
    }
    if (hasStalledIndicator) {
      reasons.push(`${metrics.stalledSessions} stalled sessions observed`);
    }
    return {
      group: 'GROUP_C',
      label: 'Group C — Targeted Support',
      reason: reasons.join('; '),
    };
  }

  if (metrics.independentRatePct >= thresholds.groupAMinIndependentPct) {
    return {
      group: 'GROUP_A',
      label: 'Group A — Ready for Extension',
      reason: `Independent mastery ${metrics.independentRatePct.toFixed(1)}% meets ≥ ${thresholds.groupAMinIndependentPct}% with low prompt dependency.`,
    };
  }

  return {
    group: 'GROUP_B',
    label: 'Group B — Guided Practice',
    reason: `Independent mastery ${metrics.independentRatePct.toFixed(1)}% is within ${thresholds.groupBMinIndependentPct}–${thresholds.groupAMinIndependentPct - 1}%.`,
  };
}

/**
 * Pure sliding-window rapid-tap detector (> 4 taps within 2 seconds).
 */
export function detectRapidTap(
  tapTimestampsMs: number[],
  nowMs: number,
): {
  triggered: boolean;
  recentTaps: number[];
} {
  const cutoff = nowMs - RAPID_TAP_WINDOW_MS;
  const recentTaps = [...tapTimestampsMs.filter((ts) => ts >= cutoff), nowMs];
  return {
    triggered: recentTaps.length >= RAPID_TAP_MIN_TAPS,
    recentTaps,
  };
}
