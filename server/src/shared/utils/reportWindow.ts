import type { ReportRange } from '../types/report.types.js';

/** Default IANA timezone for PPDK USM (Malaysia, UTC+8). */
export const DEFAULT_REPORT_TIMEZONE = 'Asia/Kuala_Lumpur';

export interface CalendarDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface ParsedIsoWeek {
  week: string; // YYYY-Www
  isoYear: number;
  isoWeek: number;
  monday: CalendarDateParts;
  sunday: CalendarDateParts;
  nextMonday: CalendarDateParts;
}

export interface ResolvedReportWindow {
  kind: 'range' | 'week' | 'custom';
  range: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
  label: string;
  timeZone: string;
  /** Inclusive lower bound (UTC instant), undefined for all-time. */
  start?: Date;
  /** Exclusive upper bound (UTC instant), undefined for all-time. */
  end?: Date;
  /** Inclusive YYYY-MM-DD start date in timeZone. */
  periodStartDate?: string;
  /** Inclusive YYYY-MM-DD end date in timeZone. */
  periodEndDate?: string;
}

const RANGE_DAYS: Record<Exclude<ReportRange, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const RANGE_DISPLAY_LABELS: Record<ReportRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  all: 'All time',
};

const ISO_WEEK_PATTERN = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseCalendarDateString(raw: string): CalendarDateParts | null {
  const match = ISO_DATE_PATTERN.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz?: string): string {
  if (tz && isValidTimeZone(tz)) return tz;
  return DEFAULT_REPORT_TIMEZONE;
}

export function formatCalendarDate(parts: CalendarDateParts): string {
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const d = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addCalendarDays(parts: CalendarDateParts, deltaDays: number): CalendarDateParts {
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

export function getCalendarDateInTimeZone(
  date: Date,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): CalendarDateParts {
  const tz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  let year = date.getUTCFullYear();
  let month = date.getUTCMonth() + 1;
  let day = date.getUTCDate();
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
  }
  return { year, month, day };
}

export function getLocalDateKeyInTimeZone(
  date: Date,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): string {
  return formatCalendarDate(getCalendarDateInTimeZone(date, timeZone));
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    map.year,
    (map.month ?? 1) - 1,
    map.day ?? 1,
    map.hour ?? 0,
    map.minute ?? 0,
    map.second ?? 0,
  );
  // Strip sub-second jitter from date.getTime() so offset is exact to the minute/second.
  const flooredMs = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - flooredMs;
}

function compareCalendarDates(a: CalendarDateParts, b: CalendarDateParts): number {
  const aKey = Date.UTC(a.year, a.month - 1, a.day);
  const bKey = Date.UTC(b.year, b.month - 1, b.day);
  return aKey - bKey;
}

/**
 * Exact UTC instant corresponding to the start of `parts` in `timeZone`.
 * Gap-aware for DST transitions that occur at local midnight:
 * - If 00:00:00 does not exist on that date (spring-forward gap at midnight, e.g. America/Sao_Paulo),
 *   resolves to the first valid instant on `parts` rather than slipping onto the previous local day.
 * - If 00:00:00 occurs twice (fall-back repeat at midnight), resolves to the earliest instant on `parts`.
 */
export function startOfLocalDayUtc(
  parts: CalendarDateParts,
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): Date {
  const tz = normalizeTimeZone(timeZone);
  const utcMidnight = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(utcMidnight), tz);
  const guess1 = utcMidnight - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(guess1), tz);
  const initialMs = utcMidnight - offset2;

  const isOnOrAfterTarget = (ms: number): boolean =>
    compareCalendarDates(getCalendarDateInTimeZone(new Date(ms), tz), parts) >= 0;

  // Fast path: initialMs is on target date and 1ms earlier is on the previous local date.
  if (isOnOrAfterTarget(initialMs) && !isOnOrAfterTarget(initialMs - 1)) {
    return new Date(initialMs);
  }

  // Establish bracket [lo, hi] where lo is strictly before target date and hi is on/after target date.
  const FOUR_HOURS_MS = 4 * 3_600_000;
  let lo = initialMs;
  let hi = initialMs;

  if (isOnOrAfterTarget(initialMs)) {
    lo = initialMs - FOUR_HOURS_MS;
    while (isOnOrAfterTarget(lo)) {
      lo -= FOUR_HOURS_MS;
    }
  } else {
    hi = initialMs + FOUR_HOURS_MS;
    while (!isOnOrAfterTarget(hi)) {
      hi += FOUR_HOURS_MS;
    }
  }

  // Binary search to the exact first millisecond on `parts` in `tz`.
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (isOnOrAfterTarget(mid)) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return new Date(hi);
}

/** Returns ISO-8601 week identifier (YYYY-Www, Mon–Sun) for a calendar date. */
export function calendarDateToIsoWeek(parts: CalendarDateParts): string {
  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  // ISO weekday: Monday = 1 .. Sunday = 7
  const dayNum = target.getUTCDay() || 7;
  // Move to nearest Thursday (ISO week-year is the year of that Thursday)
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${String(isoYear).padStart(4, '0')}-W${String(isoWeek).padStart(2, '0')}`;
}

export function formatIsoWeek(
  date: Date = new Date(),
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): string {
  return calendarDateToIsoWeek(getCalendarDateInTimeZone(date, timeZone));
}

/** Parses an ISO-8601 week string (YYYY-Www) into Mon–Sun calendar boundaries, or null if invalid. */
export function parseIsoWeek(week: string): ParsedIsoWeek | null {
  const match = ISO_WEEK_PATTERN.exec(week.trim());
  if (!match) return null;
  const isoYear = Number(match[1]);
  const isoWeek = Number(match[2]);

  // Jan 4 is always in ISO week 1.
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7; // Mon=1..Sun=7
  const week1Monday = new Date(Date.UTC(isoYear, 0, 4 - (jan4Day - 1)));
  const mondayDt = new Date(week1Monday.getTime() + (isoWeek - 1) * 7 * 86_400_000);
  const monday: CalendarDateParts = {
    year: mondayDt.getUTCFullYear(),
    month: mondayDt.getUTCMonth() + 1,
    day: mondayDt.getUTCDate(),
  };

  // Validate week 53 actually belongs to `isoYear` (not week 1 of next year)
  const canonical = calendarDateToIsoWeek(monday);
  const expected = `${String(isoYear).padStart(4, '0')}-W${String(isoWeek).padStart(2, '0')}`;
  if (canonical !== expected) return null;

  return {
    week: expected,
    isoYear,
    isoWeek,
    monday,
    sunday: addCalendarDays(monday, 6),
    nextMonday: addCalendarDays(monday, 7),
  };
}

function formatReadableShortDate(parts: CalendarDateParts): string {
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  return dt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function resolveReportWindow(options: {
  range?: ReportRange;
  week?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  now?: Date;
}): ResolvedReportWindow {
  const tz = normalizeTimeZone(options.timeZone);
  const now = options.now ?? new Date();

  if (options.startDate || options.endDate) {
    if (!options.startDate || !options.endDate) {
      throw new Error('Both startDate and endDate are required for a custom reporting period.');
    }
    const parsedStart = parseCalendarDateString(options.startDate);
    const parsedEnd = parseCalendarDateString(options.endDate);
    if (!parsedStart || !parsedEnd) {
      throw new Error('Invalid custom date format. Expected YYYY-MM-DD.');
    }
    if (compareCalendarDates(parsedStart, parsedEnd) > 0) {
      throw new Error('Start date must be on or before end date.');
    }
    const periodStartDate = formatCalendarDate(parsedStart);
    const periodEndDate = formatCalendarDate(parsedEnd);
    const nextDayAfterEnd = addCalendarDays(parsedEnd, 1);
    return {
      kind: 'custom',
      range: options.range ?? 'all',
      startDate: periodStartDate,
      endDate: periodEndDate,
      label: `${formatReadableShortDate(parsedStart)} – ${formatReadableShortDate(parsedEnd)}`,
      timeZone: tz,
      start: startOfLocalDayUtc(parsedStart, tz),
      end: startOfLocalDayUtc(nextDayAfterEnd, tz),
      periodStartDate,
      periodEndDate,
    };
  }

  if (options.week) {
    const parsed = parseIsoWeek(options.week);
    if (!parsed) {
      throw new Error(`Invalid ISO week "${options.week}". Expected YYYY-Www (e.g. 2026-W50).`);
    }
    const start = startOfLocalDayUtc(parsed.monday, tz);
    const end = startOfLocalDayUtc(parsed.nextMonday, tz);
    const periodStartDate = formatCalendarDate(parsed.monday);
    const periodEndDate = formatCalendarDate(parsed.sunday);
    return {
      kind: 'week',
      range: '7d',
      week: parsed.week,
      label: `Week ${parsed.week} (${formatReadableShortDate(parsed.monday)} – ${formatReadableShortDate(parsed.sunday)})`,
      timeZone: tz,
      start,
      end,
      periodStartDate,
      periodEndDate,
    };
  }

  const range: ReportRange = options.range ?? '30d';
  if (range === 'all') {
    return {
      kind: 'range',
      range: 'all',
      label: RANGE_DISPLAY_LABELS.all,
      timeZone: tz,
    };
  }

  const today = getCalendarDateInTimeZone(now, tz);
  const startDate = addCalendarDays(today, -(RANGE_DAYS[range] - 1));
  const tomorrow = addCalendarDays(today, 1);

  return {
    kind: 'range',
    range,
    label: RANGE_DISPLAY_LABELS[range],
    timeZone: tz,
    start: startOfLocalDayUtc(startDate, tz),
    end: startOfLocalDayUtc(tomorrow, tz),
    periodStartDate: formatCalendarDate(startDate),
    periodEndDate: formatCalendarDate(today),
  };
}

export interface IsoWeekOption {
  week: string;
  label: string;
  startDate: string;
  endDate: string;
}

export function listRecentIsoWeeks(
  count = 12,
  now: Date = new Date(),
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): IsoWeekOption[] {
  const tz = normalizeTimeZone(timeZone);
  const currentWeek = formatIsoWeek(now, tz);
  const parsedCurrent = parseIsoWeek(currentWeek);
  if (!parsedCurrent) return [];

  const options: IsoWeekOption[] = [];
  for (let i = 0; i < count; i += 1) {
    const mon = addCalendarDays(parsedCurrent.monday, -7 * i);
    const week = calendarDateToIsoWeek(mon);
    const sun = addCalendarDays(mon, 6);
    const prefix = i === 0 ? 'This week · ' : i === 1 ? 'Last week · ' : '';
    options.push({
      week,
      label: `${prefix}${week} (${formatReadableShortDate(mon)} – ${formatReadableShortDate(sun)})`,
      startDate: formatCalendarDate(mon),
      endDate: formatCalendarDate(sun),
    });
  }
  return options;
}

export function slugifyLearnerName(displayName: string): string {
  const slug = displayName
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'learner';
}
