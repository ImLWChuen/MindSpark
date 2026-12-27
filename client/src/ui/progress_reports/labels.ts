import type {
  ActivityType,
  AssistanceLevel,
  AttemptStatus,
  DifficultyLevel,
} from '@shared/models/index.js';
import type { LearningGoalStatus, ReportRange } from '@shared/types/index.js';

export const RANGE_LABELS: Record<ReportRange, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  all: 'All time',
};

export const GOAL_STATUS_INFO: Record<
  LearningGoalStatus,
  { label: string; labelMs: string; tone: 'muted' | 'amber' | 'blue' | 'purple' | 'green' }
> = {
  NOT_STARTED: { label: 'Not Started', labelMs: 'Belum Dimulakan', tone: 'muted' },
  INSUFFICIENT_DATA: { label: 'Insufficient Data', labelMs: 'Data Tidak Mencukupi', tone: 'muted' },
  DEVELOPING: { label: 'Developing', labelMs: 'Sedang Dibangunkan', tone: 'amber' },
  MAKING_PROGRESS: { label: 'Making Progress', labelMs: 'Menunjukkan Kemajuan', tone: 'blue' },
  GOAL_ACHIEVED: { label: 'Goal Achieved', labelMs: 'Matlamat Dicapai', tone: 'green' },
  NEEDS_REVIEW: { label: 'Needs Review', labelMs: 'Perlu Semakan', tone: 'purple' },
};

export const GOAL_DOMAINS = [
  'Literacy',
  'Numeracy',
  'Visual perception',
  'Communication',
  'Social communication',
  'Executive functioning',
  'Daily living',
] as const;

export const ASSISTANCE_INFO: Record<AssistanceLevel, { label: string; description: string }> = {
  INDEPENDENT: { label: 'Independent', description: 'Completed without help.' },
  VERBAL_PROMPT: {
    label: 'Verbal prompt',
    description: 'Spoken cues, reminders or encouragement.',
  },
  PHYSICAL_GUIDANCE: {
    label: 'Gesture or light physical help',
    description: 'Pointing, modelling or a guiding touch.',
  },
  FULL_ASSISTANCE: {
    label: 'Hand-over-hand',
    description: 'Educator guided the hand or completed most steps.',
  },
};

/** Quick context tags educators can attach in one tap. */
export const CONTEXT_TAGS = [
  'Tired',
  'Distracted',
  'Schedule change',
  'Unwell',
  'Unsettled',
  'New environment',
  'Different educator',
  'Very engaged',
] as const;

export const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};

export const CATEGORY_LABELS: Record<ActivityType, string> = {
  LITERACY: 'Literacy',
  NUMERACY: 'Numeracy',
  VISUAL_MATCHING: 'Visual matching',
};

export const STATUS_LABELS: Record<AttemptStatus, string> = {
  COMPLETED: 'Completed',
  INCOMPLETE: 'Stopped early',
  IN_PROGRESS: 'In progress',
};

export function scoreLabel(correct: number, total: number): string {
  return `${correct} of ${total} correct`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Describes a percentage-point change in words and a symbol, so it never relies on colour. */
export function trendLabel(delta: number): {
  symbol: string;
  text: string;
  tone: 'up' | 'down' | 'flat';
} {
  if (delta > 0) return { symbol: '▲', text: `Up ${Math.round(delta)} pts`, tone: 'up' };
  if (delta < 0)
    return { symbol: '▼', text: `Down ${Math.abs(Math.round(delta))} pts`, tone: 'down' };
  return { symbol: '=', text: 'No change', tone: 'flat' };
}

/**
 * Chart axis labels: the short date, or the time when the same date appears more than once
 * (e.g. several sessions on one day), so neighbouring labels stay distinguishable.
 */
export function axisLabels(isoDates: string[]): string[] {
  const dates = isoDates.map(formatShortDate);
  return isoDates.map((iso, i) =>
    dates.filter((d) => d === dates[i]).length > 1 ? `${dates[i]}, ${formatTime(iso)}` : dates[i],
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
