import { Alert, Platform } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useSettingsStore } from '../../src/store/settings-store';
import { useProStore } from '../../src/store/pro-store';
import { encodeSchedule, encodeShare } from '../../src/lib/qr-codec';
import { toBase64Utf8 } from '../../src/lib/base64';
import { encodeLinkData } from '../../src/lib/share-import';
import type { Period } from '../../src/types';

import ImportScreen from '../import';

const initialPro = useProStore.getState();
const p = (label: string): Period => ({
  id: `p-${label}`, label, startTime: '08:00', endTime: '08:50', sortOrder: 0,
  bellAtStart: true, bellAtEnd: false, bellBeforeEnd: false,
});
const week = (byDay: Record<number, Period[]>) =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, periods: byDay[dayOfWeek] ?? [] }));
const shared = {
  days: week({ 1: [p('Café ☕ period')] }),
  dayTypes: [{ id: 'dt', name: 'Día de examen', periods: [p('Exam')] }],
  weekdayChoices: { 2: 'dt' },
  overrides: [{ date: '2027-01-18', kind: 'no-school' as const, label: 'Martin Luther King, Jr. Day', source: 'holiday' as const }],
  warningMinutes: 5,
};

// expo-router's own URL parsing, which the mock in __mocks__ replaces.
const { extractExpoPathFromURL } = jest.requireActual('expo-router/build/fork/extractPathFromURL');
const { parseUrlUsingCustomBase } = jest.requireActual('expo-router/build/utils/url');
const routedParams = (url: string) => {
  const params = parseUrlUsingCustomBase(extractExpoPathFromURL([], url)).searchParams;
  return { data: params.get('data'), ...(params.has('enc') ? { enc: params.get('enc') } : {}) };
};

async function openUrl(url: string, alert: jest.SpyInstance) {
  jest.mocked(useLocalSearchParams).mockReturnValue(routedParams(url));
  render(<ImportScreen />);
  const importButton = alert.mock.calls[0][2].find((b: { text: string }) => b.text === 'Import');
  await act(async () => importButton.onPress());
}

async function openLink(data: string, alert: jest.SpyInstance) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ data: encodeURIComponent(data) });
  render(<ImportScreen />);
  const importButton = alert.mock.calls[0][2].find((b: { text: string }) => b.text === 'Import');
  await act(async () => importButton.onPress());
}

beforeEach(() => {
  jest.restoreAllMocks();
  jest.mocked(useRouter).mockReturnValue({ replace: jest.fn() } as unknown as ReturnType<typeof useRouter>);
  useScheduleStore.setState({ days: week({}), dayTypes: [], weekdayChoices: {}, overrides: [], history: [], isLoaded: true });
  useSettingsStore.setState({ warningMinutes: 3 });
});

describe('link import', () => {
  it('imports a version 3 link with every character intact, dates included, for Pro', async () => {
    useProStore.setState({ ...initialPro, status: 'yes', lastKnown: true, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openLink(toBase64Utf8(encodeShare(shared, { isPro: true, includeOverrides: true })!), alert);

    const state = useScheduleStore.getState();
    expect(state.days[1].periods[0].label).toBe('Café ☕ period');
    expect(state.dayTypes.map((t) => t.name)).toEqual(['Día de examen']);
    expect(state.overrides).toEqual(shared.overrides);
    expect(useSettingsStore.getState().warningMinutes).toBe(5);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Schedule has been imported successfully.', expect.any(Array));
  });

  it('gives a free user the week from a version 3 link and says what needs Pro', async () => {
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openLink(toBase64Utf8(encodeShare(shared, { isPro: true, includeOverrides: true })!), alert);

    const state = useScheduleStore.getState();
    expect(state.days.map((d) => d.periods.map((x) => x.label))).toEqual([[], ['Café ☕ period'], ['Exam'], [], [], [], []]);
    expect(state.overrides).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Imported the weekly schedule. Day types and calendar dates need CourseBell Pro.', expect.any(Array));
  });

  it('still imports a v1.1.1 link', async () => {
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openLink(btoa(encodeSchedule(week({ 3: [p('Wed')] }), 6)), alert);

    expect(useScheduleStore.getState().days[3].periods.map((x) => x.label)).toEqual(['Wed']);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Schedule has been imported successfully.', expect.any(Array));
  });

  it('says so when the import cannot be saved', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const real = useScheduleStore.getState().importShared;
    useScheduleStore.setState({ importShared: jest.fn().mockRejectedValue(new Error('disk full')) });
    try {
      await openLink(btoa(encodeSchedule(week({ 3: [p('Wed')] }), 6)), alert);
    } finally {
      useScheduleStore.setState({ importShared: real });
    }

    expect(alert).toHaveBeenLastCalledWith('Import Failed', 'The schedule could not be saved. Please try again.', expect.any(Array));
    expect(useSettingsStore.getState().warningMinutes).toBe(3);
  });

  it.each([
    ['version 3 with an emoji (base64 holds "+")', 'Lunch 🎉', true],
    ['version 3 with a pencil emoji', 'Art & Design ✏️', true],
    ['version 2 with a curly apostrophe', 'Mrs. Smith’s class', false],
    ['version 2 with Latin-1 only', 'Café', false],
    ['version 2 with Latin-1 bytes that look like UTF-8', 'Math 3×²', false],
  ])('imports a %s through expo-router’s real link parsing', async (_name, label, pro) => {
    useProStore.setState({ ...initialPro, status: pro ? 'yes' : 'no', lastKnown: pro, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const state = { ...shared, days: week({ 1: [p(label)] }), dayTypes: pro ? shared.dayTypes : [], weekdayChoices: pro ? shared.weekdayChoices : {}, overrides: [] };
    const data = encodeShare(state, { isPro: pro, includeOverrides: true })!;
    expect(data.startsWith(pro ? '3|' : '2|')).toBe(true);

    await openUrl(`coursebell://import?${encodeLinkData(data)}`, alert);

    expect(useScheduleStore.getState().days[1].periods[0].label).toBe(label);
  });

  it('keeps a Latin-1 version 2 link byte-identical to v1.1.1', () => {
    const data = encodeSchedule(week({ 1: [p('Café')] }), 5);
    expect(encodeLinkData(data)).toBe(`data=${encodeURIComponent(btoa(data))}`);
  });

  it('gives a free Android user the week from a version 3 link without naming Pro', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openLink(toBase64Utf8(encodeShare(shared, { isPro: true, includeOverrides: true })!), alert);

    const state = useScheduleStore.getState();
    expect(state.days.map((d) => d.periods.map((x) => x.label))).toEqual([[], ['Café ☕ period'], ['Exam'], [], [], [], []]);
    expect(state.overrides).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Imported the weekly schedule. Some of its options were left out.', expect.any(Array));
  });

  it('tells a free Android user a link holds nothing they can use, without naming Pro', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const datesOnly = encodeShare({ ...shared, days: week({}), dayTypes: [], weekdayChoices: {} }, { isPro: true, includeOverrides: true })!;
    await openUrl(`coursebell://import?${encodeLinkData(datesOnly)}`, alert);

    expect(alert).toHaveBeenLastCalledWith('Nothing to Import', 'This schedule has nothing this version of CourseBell can use.', expect.any(Array));
  });

  it('marks a version 2 link sent as UTF-8', () => {
    expect(encodeLinkData(encodeSchedule(week({ 1: [p('Mrs. Smith’s class')] }), 5))).toMatch(/&enc=utf8$/);
  });

  it('tells a free user when a link holds nothing they can use, and imports nothing', async () => {
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    useScheduleStore.setState({ days: week({ 1: [p('Mine')] }) });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const datesOnly = encodeShare({ ...shared, days: week({}), dayTypes: [], weekdayChoices: {} }, { isPro: true, includeOverrides: true })!;
    await openUrl(`coursebell://import?${encodeLinkData(datesOnly)}`, alert);

    expect(alert).toHaveBeenLastCalledWith('Nothing to Import', 'This schedule has only day types or calendar dates, which need CourseBell Pro.', expect.any(Array));
    expect(useScheduleStore.getState().days[1].periods.map((x) => x.label)).toEqual(['Mine']);
  });

  it('imports a dates-only link for Pro, Pro status read when Import is tapped', async () => {
    useProStore.setState({ ...initialPro, status: 'unknown', lastKnown: null, isLoaded: true }, true);
    const alert: jest.SpyInstance = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const datesOnly = encodeShare({ ...shared, days: week({}), dayTypes: [], weekdayChoices: {} }, { isPro: true, includeOverrides: true })!;
    jest.mocked(useLocalSearchParams).mockReturnValue(routedParams(`coursebell://import?${encodeLinkData(datesOnly)}`));
    render(<ImportScreen />);
    expect(alert.mock.calls[0][0]).toBe('Import Schedule');

    // StoreKit answers while the confirmation is open.
    useProStore.setState({ status: 'yes', lastKnown: true });
    const importButton = alert.mock.calls[0][2].find((b: { text: string }) => b.text === 'Import');
    await act(async () => importButton.onPress());

    expect(useScheduleStore.getState().overrides).toEqual(shared.overrides);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Schedule has been imported successfully.', expect.any(Array));
  });

  it('refuses a link whose version 3 bytes are not UTF-8', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(useLocalSearchParams).mockReturnValue({ data: encodeURIComponent(btoa('3|["\xff"]')) });
    render(<ImportScreen />);

    expect(alert).toHaveBeenCalledWith('Invalid Link', 'Could not decode schedule data.', expect.any(Array));
  });
});

const VALID = btoa('2|5|1:Math,08:00,08:50,7');

describe.each([
  { onboarded: false, home: '/onboarding' },
  { onboarded: true, home: '/' },
])('ImportScreen with onboarding done: $onboarded', ({ onboarded, home }) => {
  const replace = jest.fn();
  let alert: jest.SpyInstance;
  const press = async (label: string) => {
    const buttons = alert.mock.calls[alert.mock.calls.length - 1][2];
    await act(async () => {
      await buttons.find((b: { text: string }) => b.text === label).onPress();
    });
  };

  beforeEach(() => {
    replace.mockClear();
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(useRouter).mockReturnValue({ replace } as unknown as ReturnType<typeof useRouter>);
    useSettingsStore.setState({ hasCompletedOnboarding: onboarded });
  });
  afterEach(() => useSettingsStore.setState({ hasCompletedOnboarding: false }));

  it(`imports the schedule and goes to ${home}`, async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data: VALID });
    render(<ImportScreen />);

    await press('Import');
    await press('OK');

    expect(useScheduleStore.getState().days[1].periods[0].label).toBe('Math');
    expect(replace).toHaveBeenCalledWith(home);
  });

  it(`goes to ${home} when the import is cancelled`, async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data: VALID });
    render(<ImportScreen />);

    await press('Cancel');

    expect(replace).toHaveBeenCalledWith(home);
  });

  it(`goes to ${home} when a free user can use nothing in the link`, async () => {
    useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
    const datesOnly = encodeShare({ ...shared, days: week({}), dayTypes: [], weekdayChoices: {} }, { isPro: true, includeOverrides: true })!;
    jest.mocked(useLocalSearchParams).mockReturnValue(routedParams(`coursebell://import?${encodeLinkData(datesOnly)}`));
    render(<ImportScreen />);

    await press('Import');
    expect(alert).toHaveBeenLastCalledWith('Nothing to Import', expect.any(String), expect.any(Array));
    await press('OK');

    expect(replace).toHaveBeenCalledWith(home);
  });

  it.each([
    ['is missing', undefined],
    ['is not base64', '%%%'],
    ['is not a schedule', btoa('hello')],
  ])(`goes to ${home} when the link data %s`, async (_, data) => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data });
    render(<ImportScreen />);

    await press('OK');

    expect(replace).toHaveBeenCalledWith(home);
  });
});
