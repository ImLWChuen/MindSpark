export type DashboardWidgetId =
  'banner' | 'profile' | 'sessions' | 'pulse' | 'calendar' | 'assignments' | 'agenda';

export type WidgetColSpan = 4 | 6 | 8 | 12;
export type WidgetRowSpan = 1 | 2;

export interface WidgetSize {
  cols: WidgetColSpan;
  rows: WidgetRowSpan;
}

export type DashboardLayoutMap = Record<DashboardWidgetId, WidgetSize>;

export const WIDGET_COL_OPTIONS: readonly WidgetColSpan[] = [4, 6, 8, 12] as const;

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayoutMap = {
  banner: { cols: 8, rows: 1 },
  profile: { cols: 4, rows: 1 },
  sessions: { cols: 4, rows: 1 },
  pulse: { cols: 4, rows: 1 },
  calendar: { cols: 4, rows: 1 },
  assignments: { cols: 8, rows: 1 },
  agenda: { cols: 4, rows: 1 },
};

function layoutStorageKey(userId: string): string {
  return `ms_dashboard_layout_v1_${userId}`;
}

function isValidColSpan(value: unknown): value is WidgetColSpan {
  return value === 4 || value === 6 || value === 8 || value === 12;
}

function isValidRowSpan(value: unknown): value is WidgetRowSpan {
  return value === 1 || value === 2;
}

export function cloneDefaultDashboardLayout(): DashboardLayoutMap {
  return {
    banner: { ...DEFAULT_DASHBOARD_LAYOUT.banner },
    profile: { ...DEFAULT_DASHBOARD_LAYOUT.profile },
    sessions: { ...DEFAULT_DASHBOARD_LAYOUT.sessions },
    pulse: { ...DEFAULT_DASHBOARD_LAYOUT.pulse },
    calendar: { ...DEFAULT_DASHBOARD_LAYOUT.calendar },
    assignments: { ...DEFAULT_DASHBOARD_LAYOUT.assignments },
    agenda: { ...DEFAULT_DASHBOARD_LAYOUT.agenda },
  };
}

export function loadDashboardLayout(userId: string): DashboardLayoutMap {
  const base = cloneDefaultDashboardLayout();
  try {
    const raw = globalThis.localStorage?.getItem(layoutStorageKey(userId));
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return base;
    for (const id of Object.keys(base) as DashboardWidgetId[]) {
      const entry = parsed[id];
      if (entry && typeof entry === 'object') {
        const candidate = entry as { cols?: unknown; rows?: unknown };
        if (isValidColSpan(candidate.cols) && isValidRowSpan(candidate.rows)) {
          base[id] = { cols: candidate.cols, rows: candidate.rows };
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return base;
}

export function saveDashboardLayout(userId: string, layout: DashboardLayoutMap): void {
  try {
    globalThis.localStorage?.setItem(layoutStorageKey(userId), JSON.stringify(layout));
  } catch {
    // Ignore storage errors
  }
}

export function clearDashboardLayout(userId: string): void {
  try {
    globalThis.localStorage?.removeItem(layoutStorageKey(userId));
  } catch {
    // Ignore storage errors
  }
}

export function isDefaultDashboardLayout(layout: DashboardLayoutMap): boolean {
  for (const id of Object.keys(DEFAULT_DASHBOARD_LAYOUT) as DashboardWidgetId[]) {
    const def = DEFAULT_DASHBOARD_LAYOUT[id];
    const cur = layout[id];
    if (!cur || cur.cols !== def.cols || cur.rows !== def.rows) {
      return false;
    }
  }
  return true;
}

export function snapColSpanFromDelta(
  startCols: WidgetColSpan,
  deltaX: number,
  colWidthPx: number,
): WidgetColSpan {
  const safeColWidth = Math.max(48, colWidthPx);
  const target = startCols + deltaX / safeColWidth;
  let best: WidgetColSpan = startCols;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const opt of WIDGET_COL_OPTIONS) {
    const dist = Math.abs(opt - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = opt;
    }
  }
  return best;
}

export function snapRowSpanFromDelta(startRows: WidgetRowSpan, deltaY: number): WidgetRowSpan {
  if (startRows === 1 && deltaY > 72) return 2;
  if (startRows === 2 && deltaY < -72) return 1;
  return startRows;
}

export function cycleWidgetColSpan(current: WidgetColSpan): WidgetColSpan {
  const idx = WIDGET_COL_OPTIONS.indexOf(current);
  return WIDGET_COL_OPTIONS[(idx + 1) % WIDGET_COL_OPTIONS.length];
}
