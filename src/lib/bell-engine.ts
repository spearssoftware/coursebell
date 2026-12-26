import * as Notifications from 'expo-notifications';
import { dateKey, endsAfterStart, isValidTime, parseTime, toMinutes } from './time-utils';
import { resolveDay } from './day-resolver';
import { BELL_SOUND_IDS, DEFAULT_BELL_SOUNDS } from '../types';
import type { BellSound, BellSounds, DateOverride, DaySchedule, DayType, Period, WeekdayChoices } from '../types';

const bellSoundFile = (sound: BellSound): string => `${sound}.wav`;

// Bells are booked days ahead so they still ring when the app isn't opened.
// A full school day uses ~20 slots, so MAX_PENDING usually binds first and
// coverage is closer to 3 school days, so callers must keep rebooking to roll
// the window forward.
const DAYS_AHEAD = 7;
// iOS keeps only the 64 soonest pending local notifications and drops the rest.
const MAX_PENDING = 64;

export async function requestNotificationPermissions(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

type BellType = keyof BellSounds;

interface BellNotification {
  label: string;
  body: string;
  triggerDate: Date;
  bellType: BellType;
  /** The period's own sound (Pro); absent means the Settings sound for bellType. */
  sound?: BellSound;
}

const MAX_EXTRA_WARNING = 15;

function periodSound(period: Period): BellSound | undefined {
  const sound = period.soundOverride;
  return sound !== undefined && (BELL_SOUND_IDS as readonly string[]).includes(sound) ? sound : undefined;
}

function extraWarningOf(period: Period): number | undefined {
  const n = period.extraWarningMinutes;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_EXTRA_WARNING ? n : undefined;
}

const warningBody = (minutes: number, label: string) =>
  `${minutes} minute${minutes === 1 ? '' : 's'} left in ${label}`;

export function computeBellTimes(
  periods: Period[],
  warningMinutes: number,
  now: Date,
  day: Date = now,
): BellNotification[] {
  const notifications: BellNotification[] = [];
  const nowMs = now.getTime();

  for (const period of periods) {
    // Bad times (from an old import or corrupt storage) would otherwise roll
    // over into another hour or day, e.g. "24:20" lands at 12:20 AM tomorrow.
    if (!isValidTime(period.startTime) || !isValidTime(period.endTime)) {
      console.warn(`Skipping bells for "${period.label}": invalid time ${period.startTime}-${period.endTime}`);
      continue;
    }

    const sound = periodSound(period);
    const push = (bell: Omit<BellNotification, 'label' | 'sound'>) =>
      notifications.push({ label: period.label, ...bell, ...(sound ? { sound } : {}) });

    if (period.bellAtStart) {
      const { hours, minutes } = parseTime(period.startTime);
      const d = new Date(day);
      d.setHours(hours, minutes, 0, 0);
      if (d.getTime() > nowMs) {
        push({ body: `${period.label} starting`, triggerDate: d, bellType: 'start' });
      }
    }

    const pushWarning = (minutesLeft: number) => {
      const startMins = toMinutes(period.startTime);
      const warnMins = toMinutes(period.endTime) - minutesLeft;
      if (warnMins <= startMins) return;
      const d = new Date(day);
      d.setHours(Math.floor(warnMins / 60), warnMins % 60, 0, 0);
      if (d.getTime() > nowMs) {
        push({ body: warningBody(minutesLeft, period.label), triggerDate: d, bellType: 'warning' });
      }
    };

    if (period.bellBeforeEnd) pushWarning(warningMinutes);

    // The extra warning rings whether or not "warning before end" is on, but
    // not twice on the same minute as the regular warning.
    const extra = extraWarningOf(period);
    if (extra !== undefined && !(period.bellBeforeEnd && extra === warningMinutes)) pushWarning(extra);

    // An end at or before the start is an AM/PM slip (see endsAfterStart):
    // keep the start bell rather than book the end one at night. The warning
    // above is already skipped by its own after-the-start check.
    if (period.bellAtEnd && endsAfterStart(period.startTime, period.endTime)) {
      const { hours, minutes } = parseTime(period.endTime);
      const d = new Date(day);
      d.setHours(hours, minutes, 0, 0);
      if (d.getTime() > nowMs) {
        push({ body: `${period.label} ended`, triggerDate: d, bellType: 'end' });
      }
    }
  }

  notifications.sort((a, b) => a.triggerDate.getTime() - b.triggerDate.getTime());
  return mergeSimultaneousBells(notifications);
}

// Which sound wins when bells land on the same minute.
const BELL_PRIORITY: Record<BellType, number> = { start: 0, end: 1, warning: 2 };

// Back-to-back periods put one period's end bell and the next one's start bell
// on the same minute. Ring once, with both messages, instead of twice.
function mergeSimultaneousBells(sorted: BellNotification[]): BellNotification[] {
  const merged: BellNotification[] = [];
  for (const bell of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && prev.triggerDate.getTime() === bell.triggerDate.getTime()) {
      // Ended/warning messages read first, then what's starting.
      const [first, second] = BELL_PRIORITY[bell.bellType] > BELL_PRIORITY[prev.bellType]
        ? [bell, prev]
        : [prev, bell];
      // The kept bell type decides the sound, so a merged end-and-start bell
      // rings with the starting period's own sound, if it has one.
      const kept = BELL_PRIORITY[bell.bellType] < BELL_PRIORITY[prev.bellType] ? bell : prev;
      merged[merged.length - 1] = {
        label: second.label,
        body: `${first.body} · ${second.body}`,
        triggerDate: prev.triggerDate,
        bellType: kept.bellType,
        ...(kept.sound ? { sound: kept.sound } : {}),
      };
    } else {
      merged.push(bell);
    }
  }
  return merged;
}

/** The Pro data that decides which periods ring on a date. */
export interface ProScheduleContext {
  dayTypes: DayType[];
  weekdayChoices: WeekdayChoices;
  overrides: DateOverride[];
  isPro: boolean;
}

export const FREE_CONTEXT: ProScheduleContext = {
  dayTypes: [],
  weekdayChoices: {},
  overrides: [],
  isPro: false,
};

export function computeUpcomingBells(
  days: DaySchedule[],
  warningMinutes: number,
  now: Date,
  mutedDate: string | null = null,
  context: ProScheduleContext = FREE_CONTEXT,
): BellNotification[] {
  const bells: BellNotification[] = [];
  for (let offset = 0; offset < DAYS_AHEAD; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (dateKey(day) === mutedDate) continue;
    const { periods } = resolveDay(day, { days, ...context });
    bells.push(...computeBellTimes(periods, warningMinutes, now, day));
  }
  return bells.slice(0, MAX_PENDING);
}

export interface BellScheduleInput extends Partial<ProScheduleContext> {
  days: DaySchedule[];
  warningMinutes: number;
  notificationsEnabled?: boolean;
  bellSounds?: BellSounds;
  mutedDate?: string | null;
}

// Each rebuild cancels every pending bell before rebooking, so two must never
// interleave. One runs at a time; calls made meanwhile collapse into a single
// follow-up rebuild with the latest input.
let running: Promise<void> | null = null;
let latest: BellScheduleInput | null = null;

export function scheduleBellNotifications(input: BellScheduleInput): Promise<void> {
  latest = input;
  running ??= drain();
  return running;
}

async function drain(): Promise<void> {
  while (latest) {
    const input = latest;
    latest = null;
    try {
      await rescheduleBells(input);
    } catch (e) {
      console.warn('Failed to schedule bell notifications', e);
    }
  }
  running = null;
}

async function rescheduleBells({
  days,
  warningMinutes,
  notificationsEnabled = true,
  bellSounds = DEFAULT_BELL_SOUNDS,
  mutedDate = null,
  dayTypes = FREE_CONTEXT.dayTypes,
  weekdayChoices = FREE_CONTEXT.weekdayChoices,
  overrides = FREE_CONTEXT.overrides,
  isPro = FREE_CONTEXT.isPro,
}: BellScheduleInput): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();

  if (!notificationsEnabled) return;

  const hasPermission = await requestNotificationPermissions();
  if (!hasPermission) return;

  const bells = computeUpcomingBells(days, warningMinutes, new Date(), mutedDate, {
    dayTypes,
    weekdayChoices,
    overrides,
    isPro,
  });

  // allSettled, not all: a rebuild must not finish while its bookings are still
  // in flight, or the next rebuild's cancel could land before them.
  const results = await Promise.allSettled(
    bells.map((bell) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title: '\uD83D\uDD14 School Bell',
          body: bell.body,
          // A period's own sound (Pro) wins over the Settings sound.
          sound: bellSoundFile(bell.sound ?? bellSounds[bell.bellType]),
          // A bell is useless if a Focus swallows it until after the period ends.
          interruptionLevel: 'timeSensitive',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: bell.triggerDate,
        },
      }),
    ),
  );
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
}
