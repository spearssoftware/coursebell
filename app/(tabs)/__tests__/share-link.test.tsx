import { Alert, AppState, Platform, Share, type AppStateStatus } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { useProStore } from '../../../src/store/pro-store';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { redirectSystemPath } from '../../+native-intent';
import ImportScreen from '../../import';
import ShareScreen from '../share';

jest.mock('expo-camera', () => ({
  CameraView: 'CameraView',
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));

// expo-router's own URL parsing, which the mock in __mocks__ replaces.
const { extractExpoPathFromURL } = jest.requireActual('expo-router/build/fork/extractPathFromURL');
const { parseUrlUsingCustomBase } = jest.requireActual('expo-router/build/utils/url');
const routed = (url: string): URL =>
  parseUrlUsingCustomBase(extractExpoPathFromURL([], redirectSystemPath({ path: url, initial: true })));

const initialSchedule = useScheduleStore.getState();
const initialPro = useProStore.getState();
const initialAppState = AppState.currentState;

beforeEach(() => {
  const days = initialSchedule.days.map((d) =>
    d.dayOfWeek === 1
      ? {
          ...d,
          periods: [
            // "Gé" puts a "+" in the base64, which a URL can turn into a space.
            { id: 'p', label: 'Génie', startTime: '08:00', endTime: '08:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
          ],
        }
      : d,
  );
  useScheduleStore.setState({ days });
});

afterEach(() => {
  jest.restoreAllMocks();
  AppState.currentState = initialAppState;
  useScheduleStore.setState(initialSchedule, true);
  useProStore.setState(initialPro, true);
});

async function shareLink(): Promise<string> {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  render(<ShareScreen />);
  await act(async () => fireEvent.press(screen.getByText('Share Link')));
  return (share.mock.calls[0][0] as { message: string }).message;
}

async function importLink(link: string) {
  const url = routed(link);
  expect(url.pathname).toBe('/import');

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(useLocalSearchParams).mockReturnValue(Object.fromEntries(url.searchParams));
  act(() => useScheduleStore.setState({ days: initialSchedule.days, dayTypes: [], weekdayChoices: {}, overrides: [] }));
  render(<ImportScreen />);
  const buttons = alert.mock.calls[0][2]!;
  await act(async () => buttons.find((b) => b.text === 'Import')!.onPress!());
}

describe('Share Link', () => {
  it('shares a web link that keeps the schedule out of what a browser sends', async () => {
    const url = new URL(await shareLink());

    expect(url.origin + url.pathname).toBe('https://coursebell.app/import/');
    expect(url.search).toBe('');
    expect(url.hash).toContain('%2B');
  });

  it.each([
    ['opened by the app', (link: string) => link],
    ['a service added a query', (link: string) => link.replace('/#', '/?utm_source=x#')],
    ['handed over by the web page', (link: string) => link.replace('https://coursebell.app/import/#', 'coursebell://import?')],
  ])('shares a link the import screen can read when %s', async (_, open) => {
    await importLink(open(await shareLink()));

    expect(useScheduleStore.getState().days[1].periods[0].label).toBe('Génie');
  });

  it.each([
    ['opened by the app', (link: string) => link],
    ['handed over by the web page', (link: string) => link.replace('https://coursebell.app/import/#', 'coursebell://import?')],
  ])('keeps Pro day types, dates and emoji when the link is %s', async (_, open) => {
    useProStore.setState({ status: 'yes', lastKnown: true, isLoaded: true });
    const overrides = [{ date: '2027-01-18', kind: 'no-school' as const, label: 'MLK, Jr. Day', source: 'holiday' as const }];
    const { days } = useScheduleStore.getState();
    useScheduleStore.setState({ dayTypes: [{ id: 'dt', name: 'Fête 🎉', periods: days[1].periods }], weekdayChoices: { 2: 'dt' }, overrides });

    await importLink(open(await shareLink()));

    const state = useScheduleStore.getState();
    expect(state.dayTypes.map((t) => t.name)).toEqual(['Fête 🎉']);
    expect(state.overrides).toEqual(overrides);
  });

  it('keeps a free user\'s label that needs the enc=utf8 mark', async () => {
    const { days } = useScheduleStore.getState();
    useScheduleStore.setState({ days: days.map((d) => ({ ...d, periods: d.periods.map((p) => ({ ...p, label: 'Mrs. Smith’s class' })) })) });
    const link = await shareLink();
    expect(link).toMatch(/&enc=utf8$/);

    await importLink(link);

    expect(useScheduleStore.getState().days[1].periods[0].label).toBe('Mrs. Smith’s class');
  });
});

describe('redirectSystemPath', () => {
  it.each(['coursebell://import', 'coursebell://day/1', 'https://coursebell.app/import/', 'https://example.com/import/#data=abc', '/'])(
    'leaves %s alone',
    (path) => expect(redirectSystemPath({ path, initial: true })).toBe(path),
  );

  it('does not hold a link on iOS', async () => {
    AppState.currentState = 'background';
    expect(await redirectSystemPath({ path: 'coursebell://import?data=abc', initial: false })).toBe('/import?data=abc');
  });

  it('holds a link on Android until the app is back on screen', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    AppState.currentState = 'background';
    let change: (state: AppStateStatus) => void = () => {};
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      change = listener as typeof change;
      return { remove };
    });
    const opened = jest.fn();
    const link = Promise.resolve(redirectSystemPath({ path: 'coursebell://import?data=abc', initial: false })).then(opened);

    change('inactive');
    await new Promise(setImmediate);
    expect(opened).not.toHaveBeenCalled();

    change('active');
    await link;
    expect(opened).toHaveBeenCalledWith('/import?data=abc');
    expect(remove).toHaveBeenCalled();
  });
});

describe('Import tab', () => {
  const camera = () => screen.UNSAFE_getByType('CameraView' as unknown as React.ComponentType<Record<string, unknown>>);

  it('falls back to the front camera, then to asking for a link', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    render(<ShareScreen />);
    fireEvent.press(screen.getByText('Import'));
    expect(camera().props.facing).toBe('back');

    act(() => (camera().props.onMountError as () => void)());
    expect(camera().props.facing).toBe('front');

    act(() => (camera().props.onMountError as () => void)());
    expect(screen.getByText('Camera unavailable')).toBeTruthy();

    fireEvent.press(screen.getByText('Import'));
    expect(camera().props.facing).toBe('back');
  });

  it('stays on the rear camera on iOS, which restarts it by itself', () => {
    render(<ShareScreen />);
    fireEvent.press(screen.getByText('Import'));
    act(() => (camera().props.onMountError as () => void)());
    expect(camera().props.facing).toBe('back');
  });
});
