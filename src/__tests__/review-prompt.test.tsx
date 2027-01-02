import { AppState } from 'react-native';
import { act, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as StoreReview from 'expo-store-review';
import { REVIEW_PROMPT_KEY, SETTLE_MS, isAfterSchool } from '../review-prompt';
import { useProStore } from '../store/pro-store';
import { useScheduleStore } from '../store/schedule-store';
import { useSettingsStore } from '../store/settings-store';
import type { Period } from '../types';
import { canScheduleExactAlarms } from '../../modules/exact-alarms';
import TodayScreen from '../../app/(tabs)/index';

jest.mock('../../modules/exact-alarms', () => ({
  canScheduleExactAlarms: jest.fn(() => true),
  openExactAlarmSettings: jest.fn(),
}));

// The first test loads the whole Today screen, which can take over Jest's default
// 5 seconds on a slow CI runner. A timeout there breaks later tests as well.
jest.setTimeout(30_000);

let mockFocused = true;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) =>
    require('react').useEffect(() => (mockFocused ? effect() : undefined), [effect, mockFocused]),
}));

const period = (startTime: string, endTime: string, over: Partial<Period> = {}): Period => ({
  id: startTime, label: startTime, startTime, endTime, sortOrder: 0,
  bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false, ...over,
});
const SCHOOL_DAY = [period('08:00', '08:50'), period('14:00', '14:50')];
// Monday.
const at = (h: number, m: number, dayOffset = 0) => new Date(2026, 1, 16 + dayOffset, h, m);
const DAY_MS = 24 * 60 * 60 * 1000;

const requestReview = StoreReview.requestReview as jest.Mock;
const getPermissions = Notifications.getPermissionsAsync as jest.Mock;

let listeners: ((state: string) => void)[];
const emitAppState = (state: string) => act(async () => [...listeners].forEach((l) => l(state)));
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const save = (state: object) => AsyncStorage.setItem(REVIEW_PROMPT_KEY, JSON.stringify(state));
const saved = async () => JSON.parse((await AsyncStorage.getItem(REVIEW_PROMPT_KEY)) ?? 'null');

async function openToday(now: Date) {
  jest.setSystemTime(now);
  const view = render(<TodayScreen />);
  await wait(SETTLE_MS + 100);
  return view;
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  getPermissions.mockResolvedValue({ status: 'granted' });
  (canScheduleExactAlarms as jest.Mock).mockReturnValue(true);
  listeners = [];
  mockFocused = true;
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    const l = listener as (state: string) => void;
    listeners.push(l);
    return { remove: () => { listeners = listeners.filter((x) => x !== l); } } as ReturnType<typeof AppState.addEventListener>;
  });
  useScheduleStore.setState({
    isLoaded: true,
    dayTypes: [],
    weekdayChoices: {},
    overrides: [],
    days: Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i >= 1 && i <= 5 ? SCHOOL_DAY : [] })),
  });
  useProStore.setState({ status: 'no', lastKnown: false, isLoaded: true });
  useSettingsStore.setState({ isLoaded: true, notificationsEnabled: true, mutedDate: null, warningMinutes: 2 });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('review prompt on the Today screen', () => {
  it('starts counting the first time bells are set up, without asking', async () => {
    await openToday(at(15, 0));

    expect(await saved()).toEqual({ bellsSince: at(15, 0).getTime(), lastAskedAt: null });
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('asks once after two weeks of bells, after school', async () => {
    await save({ bellsSince: at(15, 0, -14).getTime(), lastAskedAt: null });

    const view = await openToday(at(15, 0));
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect((await saved()).lastAskedAt).toBeGreaterThanOrEqual(at(15, 0).getTime());

    view.unmount();
    await openToday(at(15, 0, 1));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask in the first few seconds after the app opens', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    jest.setSystemTime(at(15, 0));
    render(<TodayScreen />);
    await wait(4900);
    expect(requestReview).not.toHaveBeenCalled();
    await wait(200);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask a minute short of two weeks', async () => {
    await save({ bellsSince: at(15, 1, -14).getTime(), lastAskedAt: null });
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
  });

  it.each([
    ['before school', at(7, 30)],
    ['during a period', at(8, 20)],
    ['between periods', at(12, 0)],
    ['as the last bell rings', at(14, 50)],
    ['on a day off', at(15, 0, 5)],
  ])('does not ask %s', async (_when, now) => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    await openToday(now);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('asks when school ends while the app stays open', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    await openToday(at(14, 49));
    expect(requestReview).not.toHaveBeenCalled();

    await wait(5 * 60 * 1000);
    expect(requestReview).not.toHaveBeenCalled();
    // Two waits: React only re-renders, and starts the settle timer, between them.
    await wait(60 * 1000);
    await wait(SETTLE_MS);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask on a muted day', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    useSettingsStore.setState({ mutedDate: '2026-02-16' });
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
  });

  it.each([
    ['notifications are blocked', () => getPermissions.mockResolvedValue({ status: 'denied' })],
    ['Android can ring bells late', () => (canScheduleExactAlarms as jest.Mock).mockReturnValue(false)],
    ['bells are turned off', () => useSettingsStore.setState({ notificationsEnabled: false })],
    ['the schedule is empty', () => useScheduleStore.setState({ days: [] })],
  ])('starts the two weeks over when %s', async (_why, breakBells) => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: 5 });
    breakBells();
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
    expect(await saved()).toEqual({ bellsSince: null, lastAskedAt: 5 });
  });

  it('asks again only after 180 days', async () => {
    const bellsSince = at(8, 0, -300).getTime();
    await save({ bellsSince, lastAskedAt: at(15, 0).getTime() - 179 * DAY_MS });
    (await openToday(at(15, 0))).unmount();
    expect(requestReview).not.toHaveBeenCalled();

    await save({ bellsSince, lastAskedAt: at(15, 0).getTime() - 180 * DAY_MS });
    await openToday(at(15, 0));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask if the teacher leaves before the screen settles', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    jest.setSystemTime(at(15, 0));
    render(<TodayScreen />);
    await wait(SETTLE_MS - 500);
    await emitAppState('background');
    await wait(SETTLE_MS);
    expect(requestReview).not.toHaveBeenCalled();

    await emitAppState('active');
    await wait(SETTLE_MS);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask in class after sleeping since yesterday afternoon', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    jest.setSystemTime(at(15, 0));
    render(<TodayScreen />);
    await wait(500);
    // Suspended with the timer pending; it comes due mid-class the next day.
    jest.setSystemTime(at(8, 20, 1));
    await wait(SETTLE_MS);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('asks a teacher whose only bells are on one weekday', async () => {
    useScheduleStore.setState({ days: [{ dayOfWeek: 1, periods: SCHOOL_DAY }] });
    await save({ bellsSince: at(15, 0, -14).getTime(), lastAskedAt: null });
    await openToday(at(15, 0));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask once bells are turned off while the screen settles', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    jest.setSystemTime(at(15, 0));
    render(<TodayScreen />);
    await wait(500);
    act(() => useSettingsStore.setState({ notificationsEnabled: false }));
    await wait(SETTLE_MS);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('does not ask if the teacher leaves while permission is being checked', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    jest.setSystemTime(at(15, 0));
    let grant: (value: object) => void = () => {};
    getPermissions.mockReturnValue(new Promise((resolve) => { grant = resolve; }));
    render(<TodayScreen />).unmount();
    await act(async () => grant({ status: 'granted' }));
    await wait(SETTLE_MS);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('does not ask if the teacher leaves while the store is being checked', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    let available: (value: boolean) => void = () => {};
    (StoreReview.isAvailableAsync as jest.Mock).mockReturnValueOnce(new Promise((resolve) => { available = resolve; }));
    const view = await openToday(at(15, 0));
    view.unmount();
    await act(async () => available(true));
    expect(requestReview).not.toHaveBeenCalled();
    expect((await saved()).lastAskedAt).toBeNull();
  });

  it.each([
    ['unreadable', '{bad'],
    ['the wrong type', '{"bellsSince":"x","lastAskedAt":{}}'],
    ['in the future', JSON.stringify({ bellsSince: at(15, 0, 9).getTime(), lastAskedAt: null })],
  ])('starts over when the saved state is %s', async (_what, json) => {
    await AsyncStorage.setItem(REVIEW_PROMPT_KEY, json);
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
    expect(await saved()).toEqual({ bellsSince: at(15, 0).getTime(), lastAskedAt: null });
  });

  it('counts an ask made while the clock was ahead as made now', async () => {
    const bellsSince = at(8, 0, -30).getTime();
    await save({ bellsSince, lastAskedAt: at(15, 0, 9).getTime() });
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
    expect(await saved()).toEqual({ bellsSince, lastAskedAt: at(15, 0).getTime() });
  });

  it('starts over when bells are turned off and on from another tab', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    const view = await openToday(at(12, 0));
    mockFocused = false;
    view.rerender(<TodayScreen />);
    await act(async () => useSettingsStore.setState({ notificationsEnabled: false }));
    expect((await saved()).bellsSince).toBeNull();
    await act(async () => useSettingsStore.setState({ notificationsEnabled: true }));

    jest.setSystemTime(at(15, 0));
    mockFocused = true;
    view.rerender(<TodayScreen />);
    await wait(SETTLE_MS);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('waits for the app to be active, not just in view', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    AppState.currentState = 'inactive';
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
    await emitAppState('active');
    await wait(SETTLE_MS);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('leaves the ask unspent where the store pop-up is unavailable', async () => {
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    (StoreReview.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
    expect((await saved()).lastAskedAt).toBeNull();
  });

  it('survives a failed request and does not retry it', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null });
    requestReview.mockRejectedValueOnce(new Error('store'));
    const view = await openToday(at(15, 0));
    expect(warn).toHaveBeenCalledWith('Failed to ask for a store review', expect.any(Error));
    view.unmount();
    await openToday(at(15, 10));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });
});

describe('review prompt with CourseBell Pro', () => {
  const LATE_DAY = { id: 'late', name: 'Late day', periods: [period('10:00', '16:30')] };
  const pro = () => useProStore.setState({ status: 'yes', lastKnown: true });
  beforeEach(() => save({ bellsSince: at(8, 0, -30).getTime(), lastAskedAt: null }));

  it("waits for the end of today's day type, not of the weekday's own periods", async () => {
    pro();
    useScheduleStore.setState({ dayTypes: [LATE_DAY], weekdayChoices: { 1: 'late' } });
    (await openToday(at(15, 0))).unmount();
    expect(requestReview).not.toHaveBeenCalled();
    await openToday(at(16, 35));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('does not ask on a date marked no school', async () => {
    pro();
    useScheduleStore.setState({ overrides: [{ date: '2026-02-16', kind: 'no-school', source: 'holiday' }] });
    await openToday(at(15, 0));
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('counts bells that live only in day types', async () => {
    pro();
    useScheduleStore.setState({ days: [], dayTypes: [LATE_DAY], weekdayChoices: { 1: 'late' } });
    await openToday(at(16, 35));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('ignores day types after a refund', async () => {
    useScheduleStore.setState({ dayTypes: [LATE_DAY], weekdayChoices: { 1: 'late' } });
    await openToday(at(15, 0));
    expect(requestReview).toHaveBeenCalledTimes(1);
  });
});

describe('isAfterSchool', () => {
  it('uses the latest end, whatever order the periods are in', () => {
    const periods = [period('14:00', '14:50'), period('08:00', '08:50')];
    expect(isAfterSchool(periods, 2, at(9, 0))).toBe(false);
    expect(isAfterSchool(periods, 2, at(14, 54))).toBe(false);
    expect(isAfterSchool(periods, 2, at(14, 55))).toBe(true);
  });

  it('never counts a day with an AM/PM slip, since class may still be on', () => {
    expect(isAfterSchool([period('13:00', '01:50')], 2, at(13, 30))).toBe(false);
  });

  it('needs a bell to have rung today', () => {
    expect(isAfterSchool([period('08:00', '08:50', { bellAtStart: false, bellAtEnd: false })], 2, at(15, 0))).toBe(false);
  });
});
