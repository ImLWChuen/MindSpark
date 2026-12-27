export type ReminderImportance = 'low' | 'medium' | 'high';

export interface CalendarReminder {
  id: string;
  dateKey: string; // YYYY-MM-DD
  title: string;
  time?: string; // HH:mm optional
  importance: ReminderImportance;
  createdAt: string;
}

export const REMINDER_IMPORTANCE_META: Record<
  ReminderImportance,
  { label: string; color: string; softBg: string; border: string }
> = {
  low: {
    label: 'Low',
    color: '#10B981',
    softBg: '#ECFDF5',
    border: '#A7F3D0',
  },
  medium: {
    label: 'Medium',
    color: '#EAB308',
    softBg: '#FEFCE8',
    border: '#FDE047',
  },
  high: {
    label: 'High',
    color: '#EF4444',
    softBg: '#FEF2F2',
    border: '#FECACA',
  },
};

function storageKey(userId: string): string {
  return `ms_calendar_reminders_v1_${userId}`;
}

export function loadCalendarReminders(userId: string): CalendarReminder[] {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CalendarReminder =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.dateKey === 'string' &&
        typeof item.title === 'string' &&
        (item.importance === 'low' || item.importance === 'medium' || item.importance === 'high'),
    );
  } catch {
    return [];
  }
}

export function saveCalendarReminders(userId: string, reminders: CalendarReminder[]): void {
  try {
    globalThis.localStorage?.setItem(storageKey(userId), JSON.stringify(reminders));
  } catch {
    // Ignore storage errors
  }
}

export function createCalendarReminder(input: {
  dateKey: string;
  title: string;
  time?: string;
  importance: ReminderImportance;
}): CalendarReminder {
  const id =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    dateKey: input.dateKey,
    title: input.title.trim(),
    time: input.time?.trim() || undefined,
    importance: input.importance,
    createdAt: new Date().toISOString(),
  };
}
