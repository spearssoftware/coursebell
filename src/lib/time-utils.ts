import type { Period } from '../types';

/** Parse "HH:MM" into { hours, minutes } */
export function parseTime(time: string): { hours: number; minutes: number } {
  const [h, m] = time.split(':').map(Number);
  return { hours: h, minutes: m };
}

/** Convert hours + minutes to total minutes since midnight */
export function toMinutes(time: string): number {
  const { hours, minutes } = parseTime(time);
  return hours * 60 + minutes;
}

/** Check if timeA < timeB (both "HH:MM") */
export function isTimeBefore(a: string, b: string): boolean {
  return toMinutes(a) < toMinutes(b);
}

/** Check if timeA >= timeB (both "HH:MM") */
export function isTimeAfterOrEqual(a: string, b: string): boolean {
  return toMinutes(a) >= toMinutes(b);
}

/** Format "HH:MM" to "8:00 AM" style */
export function formatTimeDisplay(time: string): string {
  const { hours, minutes } = parseTime(time);
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${period}`;
}

/** Get current time as "HH:MM" */
export function getCurrentTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Get seconds remaining from now until target "HH:MM" */
export function getSecondsUntil(targetTime: string): number {
  const now = new Date();
  const { hours, minutes } = parseTime(targetTime);
  const target = new Date();
  target.setHours(hours, minutes, 0, 0);
  return Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
}

/** Format seconds as "1h 23m" or "12:34" */
export function formatCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Validate "HH:MM" format */
export function isValidTime(time: string): boolean {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return false;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/** Local calendar date as YYYY-MM-DD. */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Local midnight of a YYYY-MM-DD key. Never `new Date('YYYY-MM-DD')`, which is
 * UTC midnight and lands on the previous day west of Greenwich.
 */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The same local time `n` calendar days later; steps by date, not 24 hours, so DST changes don't shift it. */
export function addDays(date: Date, n: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + n);
  return result;
}

/** Milliseconds from now until the next local midnight */
export function msUntilNextMidnight(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime();
}

/**
 * Whether a period ends after it starts. A school period that doesn't is an
 * AM/PM slip in the picker (1:50 AM for 1:50 PM), not one that runs past
 * midnight, so callers drop its end bell rather than book it at night.
 */
export function endsAfterStart(startTime: string, endTime: string): boolean {
  return isTimeBefore(startTime, endTime);
}

export const MAX_EXTRA_WARNING = 15;

/** A period's extra warning (Pro) in whole minutes, or undefined when off or not a valid 1–15. */
export function extraWarningMinutesOf(period: Pick<Period, 'extraWarningMinutes'>): number | undefined {
  const n = period.extraWarningMinutes;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_EXTRA_WARNING ? n : undefined;
}

// Before this, a bell is almost always an AM/PM slip in the picker (say
// 1:20 AM for 1:20 PM), which rings in the middle of the night.
const EARLIEST_LIKELY_BELL = 5 * 60;

export type PeriodTimeIssue =
  | { kind: 'endBeforeStart' }
  | { kind: 'nightBell'; time: string };

/** Valid times that are almost certainly not what the teacher meant. */
export function periodTimeIssue(
  period: Pick<Period, 'startTime' | 'endTime' | 'bellAtStart' | 'bellAtEnd' | 'bellBeforeEnd' | 'extraWarningMinutes'>,
  warningMinutes: number,
): PeriodTimeIssue | null {
  const { startTime, endTime } = period;
  if (!isValidTime(startTime) || !isValidTime(endTime)) return null;
  if (!endsAfterStart(startTime, endTime)) return { kind: 'endBeforeStart' };
  const startMins = toMinutes(startTime);
  const endMins = toMinutes(endTime);
  // Same rule as the engine: a warning only rings after the period starts.
  const warnMins = endMins - warningMinutes;
  const extra = extraWarningMinutesOf(period);
  const extraMins = extra === undefined ? undefined : endMins - extra;
  const ringing = [
    period.bellAtStart && startMins,
    period.bellBeforeEnd && warnMins > startMins && warnMins,
    extraMins !== undefined && extraMins > startMins && extraMins,
    period.bellAtEnd && endMins,
  ];
  const night = ringing.filter((m): m is number => m !== false && m < EARLIEST_LIKELY_BELL);
  if (night.length === 0) return null;
  const early = Math.min(...night);
  const time = `${String(Math.floor(early / 60)).padStart(2, '0')}:${String(early % 60).padStart(2, '0')}`;
  return { kind: 'nightBell', time };
}
