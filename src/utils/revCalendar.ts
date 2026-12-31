/**
 * The month calendar on a profile's Revs tab. Days are the viewer's local
 * days, so a Rev posted at 23:30 sits on the day it was posted where you are.
 */
import type { RevRow } from './revQdn';

export interface CalendarMonth {
  year: number;
  /** 0 is January. */
  month: number;
}

export interface CalendarDay {
  date: Date;
  /** `YYYY-MM-DD`, local time. */
  key: string;
  /** Part of the month shown, not of the month either side. */
  inMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
}

type Dated = Pick<RevRow, 'created'>;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function keyOf(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The local day a time falls on, as `YYYY-MM-DD`. */
export function dayKey(time: number | Date): string {
  return keyOf(time instanceof Date ? time : new Date(time));
}

export function monthOf(time: number | Date): CalendarMonth {
  const date = time instanceof Date ? time : new Date(time);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/** Months counted from year 0, for comparing two months. */
export function monthIndex({ year, month }: CalendarMonth): number {
  return year * 12 + month;
}

export function sameMonth(a: CalendarMonth, b: CalendarMonth): boolean {
  return monthIndex(a) === monthIndex(b);
}

export function addMonths(
  { year, month }: CalendarMonth,
  count: number
): CalendarMonth {
  return monthOf(new Date(year, month + count, 1));
}

export function clampMonth(
  value: CalendarMonth,
  first: CalendarMonth,
  last: CalendarMonth
): CalendarMonth {
  if (monthIndex(value) < monthIndex(first)) return first;
  if (monthIndex(value) > monthIndex(last)) return last;
  return value;
}

/** Where a month starts (inclusive) and ends (exclusive), in ms. */
export function monthRange(
  year: number,
  month: number
): { start: number; end: number } {
  return {
    start: new Date(year, month, 1).getTime(),
    end: new Date(year, month + 1, 1).getTime(),
  };
}

type WeekInfo = { firstDay?: number };
type LocaleWithWeekInfo = Intl.Locale & {
  weekInfo?: WeekInfo;
  getWeekInfo?: () => WeekInfo;
};

/**
 * The day the locale starts its week on: 0 is Sunday, 1 Monday … 6 Saturday.
 * Monday when the browser can't say.
 */
export function localeWeekStart(locale?: string): number {
  try {
    const tag =
      locale ||
      (typeof navigator !== 'undefined' && navigator.language) ||
      'en';
    const intl = new Intl.Locale(tag) as LocaleWithWeekInfo;
    // Newer engines have getWeekInfo(); older ones the weekInfo getter.
    const info =
      typeof intl.getWeekInfo === 'function'
        ? intl.getWeekInfo()
        : intl.weekInfo;
    const firstDay = info?.firstDay;
    // Intl counts 1 for Monday through 7 for Sunday.
    if (typeof firstDay === 'number' && firstDay >= 1 && firstDay <= 7) {
      return firstDay % 7;
    }
  } catch {
    // An unknown locale, or no Intl.Locale.
  }
  return 1;
}

/**
 * A month as whole weeks of 7 days from `weekStart`. The first and last
 * weeks are filled out with days of the months either side.
 */
export function buildMonthGrid(
  year: number,
  month: number,
  weekStart: number,
  now: number | Date = Date.now()
): CalendarDay[][] {
  const first = new Date(year, month, 1);
  const shown = monthOf(first);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const length = new Date(shown.year, shown.month + 1, 0).getDate();
  const today = dayKey(now);
  const weeks: CalendarDay[][] = [];
  const count = Math.ceil((lead + length) / 7) * 7;
  for (let index = 0; index < count; index += 1) {
    const date = new Date(shown.year, shown.month, 1 - lead + index);
    const key = keyOf(date);
    if (index % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push({
      date,
      key,
      inMonth: date.getMonth() === shown.month,
      isToday: key === today,
      // Keys sort as dates do.
      isFuture: key > today,
    });
  }
  return weeks;
}

/**
 * Revs by local day. Each day keeps the order the rows came in: newest first
 * from `sortRevRows`, so a set shared together stays in its order.
 */
export function groupRevsByDay<T extends Dated>(
  rows: readonly T[]
): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const row of rows) {
    const key = dayKey(row.created);
    const list = days.get(key);
    if (list) list.push(row);
    else days.set(key, [row]);
  }
  return days;
}

/** The Revs posted in one month, in the order they came. */
export function revsInMonth<T extends Dated>(
  rows: readonly T[],
  year: number,
  month: number
): T[] {
  const { start, end } = monthRange(year, month);
  return rows.filter((row) => row.created >= start && row.created < end);
}

/**
 * The months a person's calendar pages through: from the month of their
 * first Rev up to this month.
 */
export function archiveMonthBounds(
  rows: readonly Dated[],
  now: number = Date.now()
): { first: CalendarMonth; last: CalendarMonth } {
  const last = monthOf(now);
  let oldest = Infinity;
  for (const row of rows) oldest = Math.min(oldest, row.created);
  const first = Number.isFinite(oldest) ? monthOf(oldest) : last;
  return { first: clampMonth(first, first, last), last };
}

/** The month of the newest Rev, so the calendar opens on something to see. */
export function newestRevMonth(
  rows: readonly Dated[],
  now: number = Date.now()
): CalendarMonth {
  let newest = -Infinity;
  for (const row of rows) {
    if (row.created <= now) newest = Math.max(newest, row.created);
  }
  return monthOf(Number.isFinite(newest) ? newest : now);
}

/** Weekday headings in the order the calendar shows them. */
export function weekdayLabels(
  weekStart: number,
  style: 'narrow' | 'short' | 'long' = 'short',
  locale?: string
): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: style });
  // 1 January 2023 was a Sunday.
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(2023, 0, 1 + ((weekStart + index) % 7)))
  );
}

/** "March" and "2026", for the calendar heading. */
export function monthTitle(
  year: number,
  month: number,
  locale?: string
): { month: string; short: string; year: string } {
  const date = new Date(year, month, 1);
  // Some languages write month names in lower case.
  const name = (style: 'long' | 'short') => {
    const text = new Intl.DateTimeFormat(locale, { month: style }).format(date);
    return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  };
  return {
    month: name('long'),
    /** For a narrow calendar, such as "Nov". */
    short: name('short'),
    year: new Intl.DateTimeFormat(locale, { year: 'numeric' }).format(date),
  };
}

/** "12 Revs · 5 days", or "No Revs this month". */
export function revMonthSummary(revs: number, days: number): string {
  if (revs <= 0) return 'No Revs this month';
  return `${revs} ${revs === 1 ? 'Rev' : 'Revs'} · ${days} ${days === 1 ? 'day' : 'days'}`;
}
