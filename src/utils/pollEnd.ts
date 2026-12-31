import {
  POLL_END_MINUTE_STEP,
  POLL_MAX_DURATION_DAYS,
  POLL_MIN_DURATION_MS,
} from '../constants/polls';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const POLL_END_PRESETS = [
  { label: '1 hour', ms: HOUR_MS },
  { label: '1 day', ms: DAY_MS },
  { label: '3 days', ms: 3 * DAY_MS },
  { label: '1 week', ms: 7 * DAY_MS },
] as const;

export const POLL_END_MINUTES = Array.from(
  { length: 60 / POLL_END_MINUTE_STEP },
  (_, index) => index * POLL_END_MINUTE_STEP
);

function startOfDay(time: number): number {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** Round up to the next step on the clock, with seconds cleared. */
export function snapUpToStep(time: number): number {
  const date = new Date(time);
  const hasSeconds = date.getSeconds() > 0 || date.getMilliseconds() > 0;
  date.setSeconds(0, 0);
  const minutes = date.getMinutes() + (hasSeconds ? 1 : 0);
  const snapped =
    Math.ceil(minutes / POLL_END_MINUTE_STEP) * POLL_END_MINUTE_STEP;
  date.setMinutes(snapped);
  return date.getTime();
}

export function pollEndBounds(now: number): { min: number; max: number } {
  const last = new Date(startOfDay(now));
  last.setDate(last.getDate() + POLL_MAX_DURATION_DAYS);
  last.setHours(23, 60 - POLL_END_MINUTE_STEP, 0, 0);
  return {
    min: snapUpToStep(now + POLL_MIN_DURATION_MS),
    max: last.getTime(),
  };
}

export function clampPollEnd(time: number, now: number): number {
  const { min, max } = pollEndBounds(now);
  return Math.min(max, Math.max(min, snapUpToStep(time)));
}

/** Where an end time sits on the wheels: days from today, hour, minute row. */
export function pollEndParts(time: number, now: number) {
  const date = new Date(time);
  return {
    day: Math.round((startOfDay(time) - startOfDay(now)) / DAY_MS),
    hour: date.getHours(),
    minute: Math.floor(date.getMinutes() / POLL_END_MINUTE_STEP),
  };
}

export function pollEndFromParts(
  parts: { day: number; hour: number; minute: number },
  now: number
): number {
  const date = new Date(startOfDay(now));
  date.setDate(date.getDate() + parts.day);
  date.setHours(parts.hour, POLL_END_MINUTES[parts.minute] ?? 0, 0, 0);
  return date.getTime();
}

/** The reader's clock: 12-hour with AM/PM, or 24-hour. */
export function usesTwelveHourClock(): boolean {
  try {
    return Boolean(
      new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions()
        .hour12
    );
  } catch {
    return false;
  }
}

export function pollEndDayLabel(day: number, now: number): string {
  if (day === 0) return 'Today';
  if (day === 1) return 'Tomorrow';
  const date = new Date(startOfDay(now));
  date.setDate(date.getDate() + day);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/** "Fri, 3 Oct, 14:30" in the reader's own format. */
export function formatPollEnd(time: number): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(time));
}

function countOf(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/** "1 day 2 hours", "3 hours 15 minutes", "45 minutes". */
export function formatPollDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / MINUTE_MS));
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const rest = minutes % 60;
  if (days > 0) {
    return hours > 0
      ? `${countOf(days, 'day')} ${countOf(hours, 'hour')}`
      : countOf(days, 'day');
  }
  if (hours > 0) {
    return rest > 0
      ? `${countOf(hours, 'hour')} ${countOf(rest, 'minute')}`
      : countOf(hours, 'hour');
  }
  return countOf(rest, 'minute');
}
