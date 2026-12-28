export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isInRolloverWindow(now: Date, rolloverHour: number): boolean {
  return rolloverHour > 0 && now.getHours() < rolloverHour;
}

export function getLogicalDate(now: Date, rolloverHour: number): string {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (now.getHours() < rolloverHour) {
    base.setDate(base.getDate() - 1);
  }
  return formatLocalDate(base);
}

export function parseLogicalDateUTC(logicalDate: string): Date {
  const parts = logicalDate.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error(`Invalid logical date: ${logicalDate}`);
  }
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUTCDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(logicalDate: string, delta: number): string {
  const dt = parseLogicalDateUTC(logicalDate);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatUTCDate(dt);
}

/** Returns 0 = Sun, 1 = Mon, ..., 6 = Sat */
export function getDayOfWeek(logicalDate: string): number {
  return parseLogicalDateUTC(logicalDate).getUTCDay();
}

/** Returns the Monday (YYYY-MM-DD) of the week containing logicalDate */
export function getWeekStart(logicalDate: string): string {
  const dow = getDayOfWeek(logicalDate);
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  return addDays(logicalDate, diffToMonday);
}

export function getWeekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function formatDisplayDate(logicalDate: string): string {
  const dt = parseLogicalDateUTC(logicalDate);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatShortDate(logicalDate: string): string {
  const dt = parseLogicalDateUTC(logicalDate);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatLocalTimeHHMM(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
