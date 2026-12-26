import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { computeBellTimes, computeUpcomingBells, scheduleBellNotifications } from '../bell-engine';
import type { DaySchedule, Period } from '../../types';

const mockSchedule = Notifications.scheduleNotificationAsync as jest.Mock;
const mockCancel = Notifications.cancelAllScheduledNotificationsAsync as jest.Mock;
const mockGetPerms = Notifications.getPermissionsAsync as jest.Mock;
const mockRequestPerms = Notifications.requestPermissionsAsync as jest.Mock;
const mockSetChannel = Notifications.setNotificationChannelAsync as jest.Mock;

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGetPerms.mockResolvedValue({ status: 'granted' });
  mockRequestPerms.mockResolvedValue({ status: 'granted' });
});

const periods: Period[] = [
  { id: 'p-1', label: 'Period 1', startTime: '08:00', endTime: '08:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true },
  { id: 'p-2', label: 'Lunch', startTime: '08:50', endTime: '09:10', sortOrder: 1, bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false },
  { id: 'p-3', label: 'Period 2', startTime: '09:10', endTime: '10:00', sortOrder: 2, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
  { id: 'p-4', label: 'Period 3', startTime: '13:00', endTime: '13:50', sortOrder: 3, bellAtStart: true, bellAtEnd: false, bellBeforeEnd: true },
];

function makeDays(todayPeriods: Period[]): DaySchedule[] {
  const today = new Date().getDay();
  return Array.from({ length: 7 }, (_, i) => ({
    dayOfWeek: i,
    periods: i === today ? todayPeriods : [],
  }));
}

describe('computeBellTimes', () => {
  it('generates start, warning, and end notifications for a period', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([periods[0]], 2, now);

    expect(bells).toHaveLength(3);
    expect(bells[0].body).toBe('Period 1 starting');
    expect(bells[1].body).toBe('2 minutes left in Period 1');
    expect(bells[2].body).toBe('Period 1 ended');
  });

  it('skips bells for periods with all bells disabled', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([periods[1]], 2, now);

    expect(bells).toHaveLength(0);
  });

  it('only generates enabled bell types', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([periods[2]], 2, now);

    expect(bells).toHaveLength(2);
    expect(bells[0].body).toBe('Period 2 starting');
    expect(bells[1].body).toBe('Period 2 ended');
  });

  it('skips notifications in the past', () => {
    const now = new Date(2026, 1, 16, 10, 1, 0);
    const bells = computeBellTimes(periods, 2, now);

    const labels = bells.map((b) => b.body);
    expect(labels.every((l) => !l.includes('Period 1'))).toBe(true);
    expect(labels.every((l) => !l.includes('Period 2'))).toBe(true);
    expect(labels.some((l) => l.includes('Period 3'))).toBe(true);
  });

  it('sorts notifications by time', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes(periods, 2, now);

    for (let i = 1; i < bells.length; i++) {
      expect(bells[i].triggerDate.getTime()).toBeGreaterThanOrEqual(
        bells[i - 1].triggerDate.getTime(),
      );
    }
  });

  it('handles warningMinutes longer than period', () => {
    const shortPeriod: Period = {
      id: 'x', label: 'Short', startTime: '08:00', endTime: '08:01',
      sortOrder: 0, bellAtStart: false, bellAtEnd: false, bellBeforeEnd: true,
    };
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([shortPeriod], 5, now);

    expect(bells).toHaveLength(0);
  });

  it('uses singular "minute" for warningMinutes=1', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([periods[0]], 1, now);
    const warning = bells.find((b) => b.body.includes('left'));
    expect(warning?.body).toBe('1 minute left in Period 1');
  });
});

describe('computeBellTimes — invalid times', () => {
  const make = (startTime: string, endTime: string): Period => ({
    id: 'x', label: 'Bad', startTime, endTime, sortOrder: 0,
    bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true,
  });

  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));

  it.each([
    ['24:20', '25:10'],
    ['23:30', '24:20'],
    [' Room 12', '08:00'],
    ['', ''],
    ['8:60', '09:00'],
  ])('skips a period running %s-%s instead of rolling into another time', (start, end) => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    expect(computeBellTimes([make(start, end)], 2, now)).toEqual([]);
  });

  it('still books the valid periods around a bad one', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes([make('24:20', '25:10'), periods[0]], 2, now);
    expect(bells.map((b) => b.body)).toEqual([
      'Period 1 starting',
      '2 minutes left in Period 1',
      'Period 1 ended',
    ]);
  });
});

describe('computeBellTimes — end before start', () => {
  const now = new Date(2026, 1, 16, 7, 0, 0); // Monday
  const slip: Period = {
    id: 'pm', label: 'Period 5', startTime: '13:00', endTime: '01:50', sortOrder: 0,
    bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true,
  };

  it('keeps the start bell but skips end-side bells when the end was set to AM by mistake', () => {
    const bells = computeBellTimes([slip], 2, now);
    expect(bells.map((b) => b.body)).toEqual(['Period 5 starting']);
    expect(bells[0].triggerDate.getHours()).toBe(13);
  });

  it('keeps the start bell when the end equals the start', () => {
    const same = { ...slip, label: 'Zero', startTime: '09:00', endTime: '09:00' };
    expect(computeBellTimes([same], 2, now).map((b) => b.body)).toEqual(['Zero starting']);
  });

  it('drops the end bell on every day it books', () => {
    const week = [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, periods: [slip] }));
    const bells = computeUpcomingBells(week, 2, now);
    expect(bells).toHaveLength(5);
    expect(bells.every((b) => b.triggerDate.getHours() === 13)).toBe(true);
  });
});

describe('computeBellTimes — back-to-back periods', () => {
  const backToBack: Period[] = [
    { id: 'a', label: 'Period 1', startTime: '08:00', endTime: '08:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
    { id: 'b', label: 'Period 2', startTime: '08:50', endTime: '09:40', sortOrder: 1, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
  ];

  it('rings once where one period ends and the next starts', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes(backToBack, 2, now);

    expect(bells.map((b) => b.body)).toEqual([
      'Period 1 starting',
      'Period 1 ended · Period 2 starting',
      'Period 2 ended',
    ]);
    // The start sound wins, since that's the bell students act on.
    expect(bells[1].bellType).toBe('start');
  });

  it('merges a warning that lands on the next start', () => {
    const now = new Date(2026, 1, 16, 7, 0, 0);
    const bells = computeBellTimes(
      [
        { ...backToBack[0], bellAtEnd: false, bellBeforeEnd: true, endTime: '08:52' },
        backToBack[1],
      ],
      2,
      now,
    );
    expect(bells[1].body).toBe('2 minutes left in Period 1 · Period 2 starting');
    expect(bells[1].bellType).toBe('start');
  });
});

describe('scheduleBellNotifications', () => {
  it('cancels all existing notifications first', async () => {
    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  it('schedules notifications for future bell-enabled periods', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });

    expect(mockSchedule.mock.calls.length).toBeGreaterThan(0);

    const bodies = mockSchedule.mock.calls.map(
      (call: [{ content: { body: string } }]) => call[0].content.body,
    );
    expect(bodies).toContain('Period 1 starting');
    expect(bodies).toContain('Period 1 ended');
    expect(bodies).toContain('2 minutes left in Period 1');

    jest.useRealTimers();
  });

  it('does nothing when no day has periods', async () => {
    const emptyDays = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      periods: [] as Period[],
    }));

    await scheduleBellNotifications({ days: emptyDays, warningMinutes: 2 });

    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('does nothing when permission denied', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    mockGetPerms.mockResolvedValue({ status: 'denied' });
    mockRequestPerms.mockResolvedValue({ status: 'denied' });

    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });

    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockSchedule).not.toHaveBeenCalled();

    jest.useRealTimers();
  });

  it('asks for permission on iOS when it has not been decided yet', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    mockGetPerms.mockResolvedValue({ status: 'undetermined' });
    mockRequestPerms.mockResolvedValue({ status: 'granted' });

    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
    expect(mockSchedule).toHaveBeenCalled();

    jest.useRealTimers();
  });
});

describe('scheduleBellNotifications — muted', () => {
  it('cancels existing notifications but schedules nothing when muted', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2, notificationsEnabled: false });

    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockSchedule).not.toHaveBeenCalled();

    jest.useRealTimers();
  });
});

describe('scheduleBellNotifications — custom sounds', () => {
  it('uses the specified bell sound for each notification type', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    await scheduleBellNotifications({
      days: makeDays([periods[0]]),
      warningMinutes: 2,
      bellSounds: { start: 'dinner-bell', warning: 'double-beep', end: 'chime' },
    });

    const sounds = mockSchedule.mock.calls.map(
      (call: [{ content: { sound: string } }]) => call[0].content.sound,
    );
    expect(sounds).toContain('dinner_bell.wav');
    expect(sounds).toContain('double_beep.wav');
    expect(sounds).toContain('chime.wav');

    jest.useRealTimers();
  });

  it('marks bells time sensitive so a Focus does not swallow them', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2 });

    const levels = mockSchedule.mock.calls.map(
      (call: [{ content: { interruptionLevel?: string } }]) => call[0].content.interruptionLevel,
    );
    expect(levels.length).toBeGreaterThan(0);
    expect(levels.every((l) => l === 'timeSensitive')).toBe(true);

    jest.useRealTimers();
  });
});

describe('scheduleBellNotifications — Android channels', () => {
  const bellSounds = { start: 'dinner-bell', warning: 'double-beep', end: 'dinner-bell' } as const;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates one channel per sound in use and books each bell on its sound\'s channel', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds });

    expect(mockSetChannel.mock.calls.map((call) => [call[0], call[1].sound]).sort()).toEqual([
      ['bell-dinner-bell', 'dinner_bell.wav'],
      ['bell-double-beep', 'double_beep.wav'],
    ]);
    const channels = mockSchedule.mock.calls.map(
      (call: [{ trigger: { channelId?: string } }]) => call[0].trigger.channelId,
    );
    expect(channels).toEqual(['bell-dinner-bell', 'bell-double-beep', 'bell-dinner-bell']);
  });

  it('books a period with its own sound on that sound\'s channel', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const whistling = { ...periods[0], bellBeforeEnd: false, soundOverride: 'whistle' as const };

    await scheduleBellNotifications({ days: makeDays([whistling]), warningMinutes: 2, bellSounds, isPro: true });

    expect(mockSetChannel.mock.calls.map((call) => [call[0], call[1].sound]).sort()).toEqual([
      ['bell-dinner-bell', 'dinner_bell.wav'],
      ['bell-double-beep', 'double_beep.wav'],
      ['bell-whistle', 'whistle.wav'],
    ]);
    const booked = mockSchedule.mock.calls.map(
      (call: [{ content: { sound?: string }; trigger: { channelId?: string } }]) => [
        call[0].content.sound,
        call[0].trigger.channelId,
      ],
    );
    expect(booked).toEqual([
      ['whistle.wav', 'bell-whistle'],
      ['whistle.wav', 'bell-whistle'],
    ]);
  });

  it('creates no channel for a Pro Settings sound that rings the default without Pro', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await scheduleBellNotifications({
      days: makeDays([periods[0]]),
      warningMinutes: 2,
      bellSounds: { ...bellSounds, start: 'church_bell' },
      isPro: false,
    });

    expect(mockSetChannel.mock.calls.map((call) => call[0]).sort()).toEqual([
      'bell-dinner-bell',
      'bell-double-beep',
      'bell-school-bell',
    ]);
    const channels = mockSchedule.mock.calls.map(
      (call: [{ trigger: { channelId?: string } }]) => call[0].trigger.channelId,
    );
    expect(channels).toEqual(['bell-school-bell', 'bell-double-beep', 'bell-dinner-bell']);
  });

  it('checks the permission without asking, so a denial cannot loop', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockGetPerms.mockResolvedValue({ status: 'denied' });

    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds });

    expect(mockRequestPerms).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('still books the bells when a channel cannot be created', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockSetChannel.mockRejectedValueOnce(new Error('channel refused'));

    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds });

    expect(mockSchedule).toHaveBeenCalledTimes(3);
  });

  it('leaves channels alone on iOS', async () => {
    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds });

    expect(mockSetChannel).not.toHaveBeenCalled();
    const channels = mockSchedule.mock.calls.map(
      (call: [{ trigger: { channelId?: string } }]) => call[0].trigger.channelId,
    );
    expect(channels).toEqual([undefined, undefined, undefined]);
  });
});

describe('computeUpcomingBells', () => {
  // Monday 2026-02-16, after the last bell of the day.
  const mondayEvening = new Date(2026, 1, 16, 18, 0, 0);
  const weekdays: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
    dayOfWeek: i,
    periods: i >= 1 && i <= 5 ? [periods[0]] : [],
  }));

  it('books following days when today has no bells left', () => {
    const bells = computeUpcomingBells(weekdays, 2, mondayEvening);

    const dates = new Set(bells.map((b) => b.triggerDate.getDate()));
    expect([...dates]).toEqual([17, 18, 19, 20]);
    expect(bells[0].triggerDate).toEqual(new Date(2026, 1, 17, 8, 0, 0));
  });

  it('skips only the muted date', () => {
    const bells = computeUpcomingBells(weekdays, 2, mondayEvening, '2026-02-17');

    const dates = new Set(bells.map((b) => b.triggerDate.getDate()));
    expect(dates.has(17)).toBe(false);
    expect(dates.has(18)).toBe(true);
  });

  it('keeps only the soonest 64 bells', () => {
    const busy: Period[] = Array.from({ length: 12 }, (_, i) => {
      const hh = String(8 + i).padStart(2, '0');
      return { ...periods[0], id: `b-${i}`, label: `P${i}`, startTime: `${hh}:00`, endTime: `${hh}:50`, sortOrder: i };
    });
    const everyDay = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: busy }));

    const bells = computeUpcomingBells(everyDay, 2, new Date(2026, 1, 16, 0, 0, 0));

    expect(bells).toHaveLength(64);
    const times = bells.map((b) => b.triggerDate.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

describe('scheduleBellNotifications — overlapping calls', () => {
  it('collapses calls made during a rebuild into one rebuild with the latest arguments', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));

    scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });
    scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 3 });
    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 5 });

    expect(mockCancel).toHaveBeenCalledTimes(2);
    const bodies = mockSchedule.mock.calls.map(
      (call: [{ content: { body: string } }]) => call[0].content.body,
    );
    expect(bodies.some((b) => b.startsWith('3 minutes'))).toBe(false);
    expect(bodies).toContain('5 minutes left in Period 1');

    jest.useRealTimers();
  });

  it('waits for every booking before the next rebuild cancels', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const events: string[] = [];
    mockSchedule
      .mockImplementationOnce(() => Promise.reject(new Error('boom')))
      .mockImplementation(
        () => new Promise((resolve) => setTimeout(() => { events.push('booked'); resolve('id'); }, 5)),
      );
    mockCancel.mockImplementation(() => { events.push('cancel'); return Promise.resolve(); });

    const days = makeDays([periods[0]]).map((d) => ({ ...d, periods: [periods[0]] }));
    scheduleBellNotifications({ days, warningMinutes: 2 });
    await scheduleBellNotifications({ days, warningMinutes: 2 });

    const secondCancel = events.lastIndexOf('cancel');
    expect(events.indexOf('booked')).toBeLessThan(secondCancel);
    expect(events.slice(1, secondCancel).every((e) => e === 'booked')).toBe(true);
  });

  it('keeps working after a failed rebuild', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockCancel.mockRejectedValueOnce(new Error('boom'));

    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });
    await scheduleBellNotifications({ days: makeDays(periods), warningMinutes: 2 });

    expect(mockCancel).toHaveBeenCalledTimes(2);
  });
});


describe('computeUpcomingBells — Pro date resolution', () => {
  // Monday 2026-02-16, before school.
  const mondayMorning = new Date(2026, 1, 16, 6, 0, 0);
  const weekdays: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
    dayOfWeek: i,
    periods: i >= 1 && i <= 5 ? [periods[0]] : [],
  }));
  const early = {
    id: 'early',
    name: 'Early Release',
    periods: [{ ...periods[0], id: 'e', label: 'Early', startTime: '07:30', endTime: '07:50', bellBeforeEnd: false }],
  };
  const bodiesOn = (bells: ReturnType<typeof computeUpcomingBells>, date: number) =>
    bells.filter((b) => b.triggerDate.getDate() === date).map((b) => b.body);

  it('rings a weekday’s day type and a date’s override for a Pro user', () => {
    const bells = computeUpcomingBells(weekdays, 2, mondayMorning, null, {
      dayTypes: [early],
      weekdayChoices: { 2: 'early' },
      overrides: [{ date: '2026-02-18', kind: 'no-school', source: 'holiday' }],
      isPro: true,
    });

    expect(bodiesOn(bells, 16)).toEqual(['Period 1 starting', '2 minutes left in Period 1', 'Period 1 ended']);
    expect(bodiesOn(bells, 17)).toEqual(['Early starting', 'Early ended']);
    expect(bodiesOn(bells, 18)).toEqual([]);
  });

  it('ignores stored Pro data without Pro', () => {
    const context = {
      dayTypes: [early],
      weekdayChoices: { 2: 'early' } as const,
      overrides: [{ date: '2026-02-18', kind: 'no-school' as const, source: 'holiday' as const }],
    };

    expect(computeUpcomingBells(weekdays, 2, mondayMorning, null, { ...context, isPro: false }))
      .toEqual(computeUpcomingBells(weekdays, 2, mondayMorning));
  });
});

describe('scheduleBellNotifications — Pro date overrides (AC 20)', () => {
  const early = {
    id: 'early',
    name: 'Early Release',
    periods: [{ ...periods[0], id: 'e', label: 'Early', startTime: '07:30', endTime: '07:50', bellBeforeEnd: false }],
  };

  beforeEach(() => {
    // An earlier test leaves bookings resolving on a real timer.
    mockSchedule.mockReset().mockResolvedValue('id');
    mockCancel.mockReset().mockResolvedValue(undefined);
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const todayBodies = () =>
    mockSchedule.mock.calls
      .map((call: [{ content: { body: string }; trigger: { date: Date } }]) => call[0])
      .filter((c) => c.trigger.date.getDate() === 16)
      .map((c) => c.content.body);

  it('books the day type’s bells on a date with a day-type override', async () => {
    await scheduleBellNotifications({
      days: makeDays(periods),
      warningMinutes: 2,
      dayTypes: [early],
      weekdayChoices: {},
      overrides: [{ date: '2026-02-16', kind: 'day-type', dayTypeId: 'early', source: 'manual' }],
      isPro: true,
    });

    expect(todayBodies()).toEqual(['Early starting', 'Early ended']);
  });

  it('books nothing today on a no-school date', async () => {
    await scheduleBellNotifications({
      days: makeDays(periods),
      warningMinutes: 2,
      dayTypes: [early],
      weekdayChoices: {},
      overrides: [{ date: '2026-02-16', kind: 'no-school', source: 'manual' }],
      isPro: true,
    });

    expect(todayBodies()).toEqual([]);
  });

  it('books the weekday’s own bells when the user is not Pro', async () => {
    await scheduleBellNotifications({
      days: makeDays(periods),
      warningMinutes: 2,
      dayTypes: [early],
      weekdayChoices: {},
      overrides: [{ date: '2026-02-16', kind: 'no-school', source: 'manual' }],
      isPro: false,
    });

    expect(todayBodies()).toContain('Period 1 starting');
  });
});

describe('computeBellTimes — per-period sound (AC 7)', () => {
  const now = new Date(2026, 1, 16, 7, 0, 0);

  it('gives every bell of a period with its own sound that sound', () => {
    const bells = computeBellTimes([{ ...periods[0], soundOverride: 'whistle' }], 2, now);

    expect(bells.map((b) => b.bellType)).toEqual(['start', 'warning', 'end']);
    expect(bells.every((b) => b.sound === 'whistle')).toBe(true);
  });

  it('leaves the sound unset without an override', () => {
    const bells = computeBellTimes([periods[0]], 2, now);

    expect(bells.every((b) => !('sound' in b))).toBe(true);
  });

  it('ignores a stored sound that is not a known id', () => {
    const bad = { ...periods[0], soundOverride: 'nope' as Period['soundOverride'] };

    expect(computeBellTimes([bad], 2, now).every((b) => !('sound' in b))).toBe(true);
  });

  it('rings a merged end-and-start bell with the starting period’s sound', () => {
    const bells = computeBellTimes(
      [
        { ...periods[0], bellBeforeEnd: false, soundOverride: 'whistle' },
        { ...periods[0], id: 'next', label: 'Next', startTime: '08:50', endTime: '09:40', soundOverride: 'chime' },
      ],
      2,
      now,
    );

    const merged = bells.find((b) => b.body === 'Period 1 ended · Next starting');
    expect(merged).toMatchObject({ bellType: 'start', sound: 'chime' });
  });

  it('keeps the starting period’s sound whichever period is listed first', () => {
    const bells = computeBellTimes(
      [
        { ...periods[0], id: 'next', label: 'Next', startTime: '08:50', endTime: '09:40', soundOverride: 'chime' },
        { ...periods[0], bellBeforeEnd: false, soundOverride: 'whistle' },
      ],
      2,
      now,
    );

    expect(bells.find((b) => b.body === 'Period 1 ended · Next starting')).toMatchObject({ bellType: 'start', sound: 'chime' });
  });

  it.each([false, true])('rings a merged bell with the ending period’s sound when only it has one (reversed: %p)', (reversed) => {
    const pair: Period[] = [
      { ...periods[0], bellBeforeEnd: false, soundOverride: 'whistle' },
      { ...periods[0], id: 'next', label: 'Next', startTime: '08:50', endTime: '09:40' },
    ];
    const bells = computeBellTimes(reversed ? [pair[1], pair[0]] : pair, 2, now);

    expect(bells.find((b) => b.body === 'Period 1 ended · Next starting')).toMatchObject({ bellType: 'start', sound: 'whistle' });
  });

  it('rings a merged bell with the Settings sound when neither period has its own', () => {
    const bells = computeBellTimes(
      [
        { ...periods[0], bellBeforeEnd: false },
        { ...periods[0], id: 'next', label: 'Next', startTime: '08:50', endTime: '09:40' },
      ],
      2,
      now,
    );

    const merged = bells.find((b) => b.body === 'Period 1 ended · Next starting');
    expect(merged && 'sound' in merged).toBe(false);
  });

  it.each([false, true])('keeps a sound when two periods end on the same minute (reversed: %p)', (reversed) => {
    const pair: Period[] = [
      { ...periods[0], bellAtStart: false, bellBeforeEnd: false },
      { ...periods[0], id: 'b', label: 'Lab', bellAtStart: false, bellBeforeEnd: false, soundOverride: 'chime' },
    ];
    const bells = computeBellTimes(reversed ? [pair[1], pair[0]] : pair, 2, now);

    expect(bells).toHaveLength(1);
    expect(bells[0]).toMatchObject({ bellType: 'end', sound: 'chime' });
  });
});

describe('computeBellTimes — extra warning (AC 8)', () => {
  const now = new Date(2026, 1, 16, 7, 0, 0);
  // 08:00–08:50, a 50-minute period.
  const warnings = (p: Period, warningMinutes = 2) =>
    computeBellTimes([p], warningMinutes, now)
      .filter((b) => b.bellType === 'warning')
      .map((b) => [b.triggerDate.getHours() * 60 + b.triggerDate.getMinutes(), b.body]);

  it('rings at 10 and 2 minutes before the end with "warning before end" on', () => {
    expect(warnings({ ...periods[0], extraWarningMinutes: 10 })).toEqual([
      [8 * 60 + 40, '10 minutes left in Period 1'],
      [8 * 60 + 48, '2 minutes left in Period 1'],
    ]);
  });

  it('rings only the extra warning with "warning before end" off', () => {
    expect(warnings({ ...periods[0], bellBeforeEnd: false, extraWarningMinutes: 10 })).toEqual([
      [8 * 60 + 40, '10 minutes left in Period 1'],
    ]);
  });

  it('rings once when the extra warning equals the global warning and the switch is on', () => {
    expect(warnings({ ...periods[0], extraWarningMinutes: 2 })).toEqual([[8 * 60 + 48, '2 minutes left in Period 1']]);
  });

  it('rings an extra warning equal to the global warning when the switch is off', () => {
    expect(warnings({ ...periods[0], bellBeforeEnd: false, extraWarningMinutes: 2 })).toEqual([
      [8 * 60 + 48, '2 minutes left in Period 1'],
    ]);
  });

  it('uses the singular for one minute', () => {
    expect(warnings({ ...periods[0], bellBeforeEnd: false, extraWarningMinutes: 1 })).toEqual([
      [8 * 60 + 49, '1 minute left in Period 1'],
    ]);
  });

  it('skips an extra warning that is not shorter than the period', () => {
    const short = { ...periods[0], endTime: '08:10', bellBeforeEnd: false };

    expect(warnings({ ...short, extraWarningMinutes: 10 })).toEqual([]);
    expect(warnings({ ...short, extraWarningMinutes: 9 })).toEqual([[8 * 60 + 1, '9 minutes left in Period 1']]);
  });

  it('skips an extra warning on a period whose end is before its start', () => {
    expect(warnings({ ...periods[0], endTime: '07:00', bellBeforeEnd: false, extraWarningMinutes: 5 })).toEqual([]);
  });

  it('skips an extra warning that has already passed', () => {
    const late = new Date(2026, 1, 16, 8, 41, 0);
    const bells = computeBellTimes([{ ...periods[0], extraWarningMinutes: 10 }], 2, late);

    expect(bells.map((b) => b.body)).toEqual(['2 minutes left in Period 1', 'Period 1 ended']);
  });

  it.each([0, 16, 2.5, -3, Number.NaN])('ignores a stored extra warning of %p', (n) => {
    expect(warnings({ ...periods[0], bellBeforeEnd: false, extraWarningMinutes: n })).toEqual([]);
  });

  it('gives the extra warning the period’s own sound', () => {
    const bells = computeBellTimes(
      [{ ...periods[0], bellBeforeEnd: false, extraWarningMinutes: 10, soundOverride: 'whistle' }],
      2,
      now,
    );

    expect(bells.find((b) => b.bellType === 'warning')?.sound).toBe('whistle');
  });
});

describe('scheduleBellNotifications — per-period options', () => {
  beforeEach(() => {
    mockSchedule.mockReset().mockResolvedValue('id');
    mockCancel.mockReset().mockResolvedValue(undefined);
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 1, 16, 7, 0, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const todayBookings = () =>
    mockSchedule.mock.calls
      .map((call: [{ content: { body: string; sound: string }; trigger: { date: Date } }]) => call[0])
      .filter((c) => c.trigger.date.getDate() === 16)
      .map((c) => [c.content.body, c.content.sound]);

  const optioned = { ...periods[0], soundOverride: 'whistle' as const, extraWarningMinutes: 10 };
  const bellSounds = { start: 'dinner-bell', warning: 'double-beep', end: 'chime' } as const;

  it('books a Pro user’s period with its own sound and extra warning', async () => {
    await scheduleBellNotifications({ days: makeDays([optioned]), warningMinutes: 2, bellSounds, isPro: true });

    expect(todayBookings()).toEqual([
      ['Period 1 starting', 'whistle.wav'],
      ['10 minutes left in Period 1', 'whistle.wav'],
      ['2 minutes left in Period 1', 'whistle.wav'],
      ['Period 1 ended', 'whistle.wav'],
    ]);
  });

  it('rings the default in place of a Pro Settings sound once Pro is gone (AC 19)', async () => {
    const proSounds = { start: 'church_bell', warning: 'buzzer', end: 'chime' } as const;

    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds: proSounds, isPro: false });
    expect(todayBookings()).toEqual([
      ['Period 1 starting', 'school_bell.wav'],
      ['2 minutes left in Period 1', 'double_beep.wav'],
      ['Period 1 ended', 'chime.wav'],
    ]);

    mockSchedule.mockClear();
    await scheduleBellNotifications({ days: makeDays([periods[0]]), warningMinutes: 2, bellSounds: proSounds, isPro: true });
    expect(todayBookings()).toEqual([
      ['Period 1 starting', 'church_bell.wav'],
      ['2 minutes left in Period 1', 'buzzer.wav'],
      ['Period 1 ended', 'chime.wav'],
    ]);
  });

  it('books the Settings sounds and no extra warning without Pro', async () => {
    await scheduleBellNotifications({ days: makeDays([optioned]), warningMinutes: 2, bellSounds, isPro: false });

    expect(todayBookings()).toEqual([
      ['Period 1 starting', 'dinner_bell.wav'],
      ['2 minutes left in Period 1', 'double_beep.wav'],
      ['Period 1 ended', 'chime.wav'],
    ]);
  });
});

describe('computeUpcomingBells — pending limit with extra warnings', () => {
  // Monday 2026-02-16, before school.
  const monday = new Date(2026, 1, 16, 6, 0, 0);
  // `count` back-to-back 40-minute periods from 07:01, each with three bells.
  const dense = (count: number, extra?: number): Period[] =>
    Array.from({ length: count }, (_, i) => {
      const start = 7 * 60 + 1 + i * 40;
      const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      return {
        id: `p${i}`, label: `P${i}`, startTime: hhmm(start), endTime: hhmm(start + 39), sortOrder: i,
        bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true,
        ...(extra ? { extraWarningMinutes: extra } : {}),
      };
    });
  const week = (p: Period[]): DaySchedule[] =>
    Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i >= 1 && i <= 5 ? p : [] }));
  const pro = { dayTypes: [], weekdayChoices: {}, overrides: [], isPro: true };
  const todays = (bells: ReturnType<typeof computeUpcomingBells>) =>
    bells.filter((b) => b.triggerDate.getDate() === 16).map((b) => b.body);

  it('books every one of today’s other bells even when extra warnings overflow the limit', () => {
    const without = computeUpcomingBells(week(dense(21)), 2, monday, null, pro);
    const withExtras = computeUpcomingBells(week(dense(21, 10)), 2, monday, null, pro);
    const regular = (bodies: string[]) => bodies.filter((b) => !b.startsWith('10 minutes'));

    // 63 regular bells today; with 21 extra warnings the day needs 84 slots.
    expect(todays(without)).toHaveLength(63);
    expect(withExtras).toHaveLength(64);
    expect(regular(todays(withExtras))).toEqual(todays(without));
    // Tomorrow's regular bells are reserved too, so the one slot left goes to them.
    expect(todays(withExtras).filter((b) => b.startsWith('10 minutes'))).toEqual([]);
  });

  it('keeps a regular bell that shares its minute with an extra warning', () => {
    // P20 ends at 21:00; X's only bell, its extra warning, lands on the same minute.
    const x: Period = {
      id: 'x', label: 'X', startTime: '20:00', endTime: '21:10', sortOrder: 99,
      bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false, extraWarningMinutes: 10,
    };
    const bells = computeUpcomingBells(week([...dense(21, 10), x]), 2, monday, null, pro);

    expect(todays(bells)).toContain('10 minutes left in X · P20 ended');
  });

  it.each([
    ['on Sunday evening', new Date(2026, 1, 15, 20, 0, 0), null, 16],
    ['on a muted Monday', monday, '2026-02-16', 17],
  ])('keeps the next school day’s other bells when booking %s', (_when, at, muted, date) => {
    const pick = (bells: ReturnType<typeof computeUpcomingBells>) =>
      bells.filter((b) => b.triggerDate.getDate() === date && !b.body.startsWith('10 minutes')).map((b) => b.body);
    const without = computeUpcomingBells(week(dense(17)), 2, at, muted, pro);
    const withExtras = computeUpcomingBells(week(dense(17, 10)), 2, at, muted, pro);

    expect(pick(without)).toHaveLength(51);
    expect(pick(withExtras)).toEqual(pick(without));
  });

  it('keeps tomorrow’s other bells while a regular bell is still to come today', () => {
    // Monday 15:00: one end bell left today at 15:50; Tuesday is dense.
    const at = new Date(2026, 1, 16, 15, 0, 0);
    const lastToday: Period = {
      id: 'last', label: 'Last', startTime: '15:00', endTime: '15:50', sortOrder: 0,
      bellAtStart: false, bellAtEnd: true, bellBeforeEnd: false,
    };
    const days = (p: Period[]): DaySchedule[] =>
      Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i === 1 ? [lastToday] : i >= 2 && i <= 5 ? p : [] }));
    const tuesday = (bells: ReturnType<typeof computeUpcomingBells>) =>
      bells.filter((b) => b.triggerDate.getDate() === 17 && !b.body.startsWith('10 minutes')).map((b) => b.body);

    const without = computeUpcomingBells(days(dense(17)), 2, at, null, pro);
    const withExtras = computeUpcomingBells(days(dense(17, 10)), 2, at, null, pro);

    expect(tuesday(without)).toHaveLength(51);
    expect(tuesday(withExtras)).toEqual(tuesday(without));
  });

  it('keeps extra warnings that ring before the first regular bell', () => {
    // Sunday 06:00: two periods whose only bell is an extra warning, then a dense Monday.
    const at = new Date(2026, 1, 15, 6, 0, 0);
    const onlyExtra = (id: string, start: string, end: string): Period => ({
      id, label: id, startTime: start, endTime: end, sortOrder: 0,
      bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false, extraWarningMinutes: 10,
    });
    const days: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      periods: i === 0 ? [onlyExtra('S1', '07:00', '07:25'), onlyExtra('S2', '07:30', '07:55')] : i >= 1 && i <= 5 ? dense(21) : [],
    }));

    const bells = computeUpcomingBells(days, 2, at, null, pro);
    const bodies = bells.map((b) => b.body);

    expect(bodies).toContain('10 minutes left in S1');
    expect(bodies).toContain('10 minutes left in S2');
    // Monday's 63 regular bells and the two early ones pass the limit: the soonest win.
    expect(bells.filter((b) => b.triggerDate.getDate() === 16)).toHaveLength(62);
  });

  it('does not spend a reserved day on a day whose only bells are extra warnings', () => {
    // Sunday 06:00: Sunday has only an extra-only period; Monday and Tuesday are dense.
    const at = new Date(2026, 1, 15, 6, 0, 0);
    const sunday: Period = {
      id: 'S', label: 'S', startTime: '07:00', endTime: '07:25', sortOrder: 0,
      bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false, extraWarningMinutes: 10,
    };
    const days = (p: Period[]): DaySchedule[] =>
      Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i === 0 ? [sunday] : i >= 1 && i <= 5 ? p : [] }));
    const tuesday = (bells: ReturnType<typeof computeUpcomingBells>) =>
      bells.filter((b) => b.triggerDate.getDate() === 17 && !b.body.startsWith('10 minutes')).map((b) => b.body);

    const without = computeUpcomingBells(days(dense(17)), 2, at, null, pro);
    const withExtras = computeUpcomingBells(days(dense(17, 10)), 2, at, null, pro);

    expect(tuesday(without).length).toBeGreaterThan(0);
    expect(tuesday(withExtras)).toEqual(tuesday(without));
  });

  it('gives extra warnings the room left after the next two days’ other bells', () => {
    // 8 periods: 24 regular bells and 8 extra warnings a day.
    const bells = computeUpcomingBells(week(dense(8, 10)), 2, monday, null, pro);
    const extrasOn = (date: number) =>
      bells.filter((b) => b.triggerDate.getDate() === date && b.body.startsWith('10 minutes')).length;

    expect(bells).toHaveLength(64);
    expect([extrasOn(16), extrasOn(17), extrasOn(18)]).toEqual([8, 8, 0]);
    expect(bells.filter((b) => b.triggerDate.getDate() <= 17 && !b.body.startsWith('10 minutes'))).toHaveLength(48);
  });

  it('books the same bells as before for a free user', () => {
    const days = week(dense(12));
    const bells = computeUpcomingBells(days, 2, monday);

    expect(bells).toHaveLength(64);
    expect(todays(bells)).toHaveLength(36);
    expect(bells.map((b) => b.triggerDate.getTime())).toEqual(
      [...bells].map((b) => b.triggerDate.getTime()).sort((a, c) => a - c),
    );
  });
});
