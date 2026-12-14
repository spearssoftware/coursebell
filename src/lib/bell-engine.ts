import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { dateKey, endsAfterStart, isValidTime, parseTime, toMinutes } from './time-utils';
import { BELL_SOUND_IDS, BELL_SOUND_LABELS, DEFAULT_BELL_SOUNDS, bellSoundFile } from '../types';
import type { BellSound, BellSounds, DaySchedule, Period } from '../types';

// Android 8+ plays the channel's sound, not the notification's, and a channel's
// sound and importance are fixed once it exists, so each sound gets a channel.
// Change the prefix if a sound file changes, or installed apps keep the old sound.
const bellChannelId = (sound: BellSound): string => `bell-${sound}`;

// Bells are booked days ahead so they still ring when the app isn't opened.
// A full school day uses ~20 slots, so MAX_PENDING usually binds first and
// coverage is closer to 3 school days, so callers must keep rebooking to roll
// the window forward.
const DAYS_AHEAD = 7;
// iOS keeps only the 64 soonest pending local notifications and drops the rest.
const MAX_PENDING = 64;

const firstRejection = (results: PromiseSettledResult<unknown>[]) =>
  results.find((r): r is PromiseRejectedResult => r.status === 'rejected');

// Idempotent. Runs before any permission prompt: Android 13+ only shows the
// prompt once the app has a channel. HIGH importance makes a bell pop up and
// sound rather than land silently in the shade. A failed channel only costs
// that sound (its bells fall back to the default channel), so it must not stop
// the rest of the bells being booked.
async function createBellChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const results = await Promise.allSettled(
    BELL_SOUND_IDS.map((sound) =>
      Notifications.setNotificationChannelAsync(bellChannelId(sound), {
        name: `Bell: ${BELL_SOUND_LABELS[sound]}`,
        importance: Notifications.AndroidImportance.HIGH,
        sound: bellSoundFile(sound),
      }),
    ),
  );
  const failed = firstRejection(results);
  if (failed) console.warn('Failed to create bell notification channels', failed.reason);
}

export async function requestNotificationPermissions(): Promise<boolean> {
  await createBellChannels();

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
}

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

    if (period.bellAtStart) {
      const { hours, minutes } = parseTime(period.startTime);
      const d = new Date(day);
      d.setHours(hours, minutes, 0, 0);
      if (d.getTime() > nowMs) {
        notifications.push({
          label: period.label,
          body: `${period.label} starting`,
          triggerDate: d,
          bellType: 'start',
        });
      }
    }

    if (period.bellBeforeEnd) {
      const startMins = toMinutes(period.startTime);
      const endMins = toMinutes(period.endTime);
      const warnMins = endMins - warningMinutes;
      if (warnMins > startMins) {
        const d = new Date(day);
        d.setHours(Math.floor(warnMins / 60), warnMins % 60, 0, 0);
        if (d.getTime() > nowMs) {
          notifications.push({
            label: period.label,
            body: `${warningMinutes} minute${warningMinutes === 1 ? '' : 's'} left in ${period.label}`,
            triggerDate: d,
            bellType: 'warning',
          });
        }
      }
    }

    // An end at or before the start is an AM/PM slip (see endsAfterStart):
    // keep the start bell rather than book the end one at night. The warning
    // above is already skipped by its own after-the-start check.
    if (period.bellAtEnd && endsAfterStart(period.startTime, period.endTime)) {
      const { hours, minutes } = parseTime(period.endTime);
      const d = new Date(day);
      d.setHours(hours, minutes, 0, 0);
      if (d.getTime() > nowMs) {
        notifications.push({
          label: period.label,
          body: `${period.label} ended`,
          triggerDate: d,
          bellType: 'end',
        });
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
      merged[merged.length - 1] = {
        label: second.label,
        body: `${first.body} · ${second.body}`,
        triggerDate: prev.triggerDate,
        bellType: BELL_PRIORITY[bell.bellType] < BELL_PRIORITY[prev.bellType] ? bell.bellType : prev.bellType,
      };
    } else {
      merged.push(bell);
    }
  }
  return merged;
}

export function computeUpcomingBells(
  days: DaySchedule[],
  warningMinutes: number,
  now: Date,
  mutedDate: string | null = null,
): BellNotification[] {
  const bells: BellNotification[] = [];
  for (let offset = 0; offset < DAYS_AHEAD; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (dateKey(day) === mutedDate) continue;
    const schedule = days.find((d) => d.dayOfWeek === day.getDay());
    if (!schedule) continue;
    bells.push(...computeBellTimes(schedule.periods, warningMinutes, now, day));
  }
  return bells.slice(0, MAX_PENDING);
}

export interface BellScheduleInput {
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
}: BellScheduleInput): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();

  if (!notificationsEnabled) return;

  const hasPermission = await requestNotificationPermissions();
  if (!hasPermission) return;

  const bells = computeUpcomingBells(days, warningMinutes, new Date(), mutedDate);

  // allSettled, not all: a rebuild must not finish while its bookings are still
  // in flight, or the next rebuild's cancel could land before them.
  const results = await Promise.allSettled(
    bells.map((bell) => {
      const sound = bellSounds[bell.bellType];
      return Notifications.scheduleNotificationAsync({
        content: {
          title: '\uD83D\uDD14 School Bell',
          body: bell.body,
          sound: bellSoundFile(sound),
          // A bell is useless if a Focus swallows it until after the period ends.
          interruptionLevel: 'timeSensitive',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: bell.triggerDate,
          channelId: bellChannelId(sound),
        },
      });
    }),
  );
  const failed = firstRejection(results);
  if (failed) throw failed.reason;
}
