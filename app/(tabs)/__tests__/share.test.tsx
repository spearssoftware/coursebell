import { Alert, Share } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';
import { decodeShare, encodeSchedule, encodeShare } from '../../../src/lib/qr-codec';
import { fromBase64Utf8 } from '../../../src/lib/base64';
import type { Period } from '../../../src/types';

jest.mock('react-native-qrcode-svg', () => {
  const { Text } = require('react-native');
  return ({ value }: { value: string }) => <Text testID="qr">{value}</Text>;
});
let scan: ((e: { data: string }) => void) | undefined;
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
  CameraView: ({ onBarcodeScanned }: { onBarcodeScanned?: (e: { data: string }) => void }) => {
    scan = onBarcodeScanned;
    return null;
  },
}));

import ShareScreen from '../share';

const initialPro = useProStore.getState();
const p = (label: string, extra: Partial<Period> = {}): Period => ({
  id: `p-${label}`, label, startTime: '08:00', endTime: '08:50', sortOrder: 0,
  bellAtStart: true, bellAtEnd: false, bellBeforeEnd: false, ...extra,
});
const week = (byDay: Record<number, Period[]>) =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, periods: byDay[dayOfWeek] ?? [] }));
const proData = {
  days: week({ 1: [p('Mon')] }),
  dayTypes: [{ id: 'dt', name: 'Early | Release', periods: [p('Early')] }],
  weekdayChoices: { 2: 'dt' },
  overrides: [{ date: '2027-01-18', kind: 'no-school' as const, label: 'MLK, Jr. Day', source: 'holiday' as const }],
};
const setPro = (yes: boolean) =>
  useProStore.setState({ ...initialPro, status: yes ? 'yes' : 'no', lastKnown: yes, isLoaded: true }, true);
const qrValue = () => screen.getByTestId('qr').props.children as string;

beforeEach(() => {
  jest.restoreAllMocks();
  scan = undefined;
  useScheduleStore.setState({ days: week({}), dayTypes: [], weekdayChoices: {}, overrides: [], history: [], isLoaded: true });
  useSettingsStore.setState({ warningMinutes: 3 });
  setPro(false);
});

describe('Share tab', () => {
  it('shows a free user the v1.1.1 code and link even with stored Pro data (AC 16, 32)', async () => {
    useScheduleStore.setState(proData);
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    render(<ShareScreen />);

    expect(qrValue()).toBe(encodeSchedule(proData.days, 3));
    expect(screen.queryByText('Calendar dates are only included in Share Link.')).toBeNull();
    await act(async () => fireEvent.press(screen.getByText('Share Link')));

    const url = share.mock.calls[0][0].message!;
    expect(atob(decodeURIComponent(url.split('data=')[1]))).toBe(encodeSchedule(proData.days, 3));
  });

  it('shows Pro a version 3 code without dates and a link with them (AC 17)', async () => {
    setPro(true);
    useScheduleStore.setState(proData);
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    render(<ShareScreen />);

    expect(decodeShare(qrValue())).toMatchObject({ version: 3, overrides: [] });
    expect(screen.getByText('Calendar dates are only included in Share Link.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Share Link')));

    const link = fromBase64Utf8(decodeURIComponent(share.mock.calls[0][0].message!.split('data=')[1]));
    expect(decodeShare(link)!.overrides).toEqual([proData.overrides[0]]);
  });

  it('shares a Pro schedule made only of day types', () => {
    setPro(true);
    useScheduleStore.setState({ dayTypes: proData.dayTypes, weekdayChoices: proData.weekdayChoices });
    render(<ShareScreen />);

    expect(qrValue().startsWith('3|')).toBe(true);
    expect(screen.queryByText('Nothing to share')).toBeNull();
  });

  it('offers a link alone for a Pro calendar with no periods or day types', () => {
    setPro(true);
    useScheduleStore.setState({ overrides: proData.overrides });
    render(<ShareScreen />);

    expect(screen.queryByTestId('qr')).toBeNull();
    expect(screen.getByText('Share Link')).toBeTruthy();
    expect(screen.queryByText('Calendar dates are only included in Share Link.')).toBeNull();
  });

  it('measures the QR limit in bytes, so long non-Latin labels count fully', () => {
    setPro(true);
    // 450 three-byte characters: under 1,200 UTF-16 units, over 1,200 bytes.
    useScheduleStore.setState({ dayTypes: [{ id: 't', name: '日'.repeat(450), periods: [p('P')] }] });
    render(<ShareScreen />);

    expect(screen.queryByTestId('qr')).toBeNull();
    expect(screen.getByText('Schedule is too large to display as a QR code. Use Share Link instead.')).toBeTruthy();
  });

  it('says there is nothing to share without periods', () => {
    render(<ShareScreen />);
    expect(screen.getByText('Nothing to share')).toBeTruthy();
  });

  it('shows the too-large message for a long version 3 code only', () => {
    setPro(true);
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, name: `Type ${i}`, periods: [p(`Period ${i}`), p(`Other ${i}`)] }));
    useScheduleStore.setState({ dayTypes: many });
    render(<ShareScreen />);

    expect(screen.queryByTestId('qr')).toBeNull();
    expect(screen.getByText('Schedule is too large to display as a QR code. Use Share Link instead.')).toBeTruthy();
  });
});

describe('QR import', () => {
  const scanCode = (data: string) => {
    render(<ShareScreen />);
    fireEvent.press(screen.getByText('Import'));
    act(() => scan!({ data }));
  };
  const confirm = async (alert: jest.SpyInstance) => {
    const importButton = alert.mock.calls[0][2].find((b: { text: string }) => b.text === 'Import');
    await act(async () => importButton.onPress());
    act(() => jest.runOnlyPendingTimers());
  };

  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('gives a free user the flattened week and says what needs Pro (AC 31)', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const code = encodeShare({ ...proData, warningMinutes: 4 }, { isPro: true, includeOverrides: false })!;
    scanCode(code);

    expect(alert).toHaveBeenCalledWith('Import Schedule', expect.stringContaining('Found schedule with 2 day(s) configured.'), expect.any(Array));
    await confirm(alert);

    expect(useScheduleStore.getState().days.map((d) => d.periods.map((x) => x.label))).toEqual([[], ['Mon'], ['Early'], [], [], [], []]);
    expect(useScheduleStore.getState().dayTypes).toEqual([]);
    expect(useSettingsStore.getState().warningMinutes).toBe(4);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Imported the weekly schedule. Day types and calendar dates need CourseBell Pro.');
  });

  it('gives Pro the day types and keeps their dates, with the usual message', async () => {
    setPro(true);
    useScheduleStore.setState({ overrides: proData.overrides });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    scanCode(encodeShare({ ...proData, overrides: [], warningMinutes: 4 }, { isPro: true, includeOverrides: false })!);
    await confirm(alert);

    const state = useScheduleStore.getState();
    expect(state.dayTypes.map((t) => t.name)).toEqual(['Early | Release']);
    expect(state.overrides).toEqual(proData.overrides);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Schedule has been imported successfully.');
  });

  it('says so when the import cannot be saved, and keeps the old schedule', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const real = useScheduleStore.getState().importShared;
    useScheduleStore.setState({ importShared: jest.fn().mockRejectedValue(new Error('disk full')) });
    try {
      scanCode(encodeShare({ ...proData, warningMinutes: 4 }, { isPro: true, includeOverrides: false })!);
      await confirm(alert);
    } finally {
      useScheduleStore.setState({ importShared: real });
    }

    expect(alert).toHaveBeenLastCalledWith('Import Failed', 'The schedule could not be saved. Please try again.', expect.any(Array));
    expect(useSettingsStore.getState().warningMinutes).toBe(3);

    // OK lets the camera scan again.
    const callsBefore = alert.mock.calls.length;
    act(() => (alert.mock.calls.at(-1)![2] as Array<{ onPress: () => void }>)[0].onPress());
    act(() => scan!({ data: 'not a schedule' }));
    expect(alert.mock.calls.length).toBe(callsBefore + 1);
  });

  it('tells a free user when a code holds only Pro content, and imports nothing', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({ days: week({ 1: [p('Mine')] }) });
    scanCode(encodeShare({ days: week({}), dayTypes: proData.dayTypes, weekdayChoices: {}, overrides: [], warningMinutes: 4 }, { isPro: true, includeOverrides: false })!);
    await confirm(alert);

    expect(alert).toHaveBeenLastCalledWith('Nothing to Import', 'This schedule has only day types or calendar dates, which need CourseBell Pro.', expect.any(Array));
    expect(useScheduleStore.getState().days[1].periods.map((x) => x.label)).toEqual(['Mine']);
  });

  it('reads Pro status when Import is tapped, in both directions', async () => {
    const typesOnly = encodeShare({ days: week({}), dayTypes: proData.dayTypes, weekdayChoices: {}, overrides: [], warningMinutes: 4 }, { isPro: true, includeOverrides: false })!;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useProStore.setState({ ...initialPro, status: 'unknown', lastKnown: null, isLoaded: true }, true);
    scanCode(typesOnly);
    useProStore.setState({ status: 'yes', lastKnown: true });
    await confirm(alert);
    expect(useScheduleStore.getState().dayTypes.map((t) => t.name)).toEqual(['Early | Release']);

    // A refund noticed after the scan: nothing is imported, and the camera scans again.
    alert.mockClear();
    useScheduleStore.setState({ dayTypes: [], days: week({ 1: [p('Mine')] }) });
    fireEvent.press(screen.getByText('Import'));
    act(() => scan!({ data: typesOnly }));
    setPro(false);
    await confirm(alert);
    expect(alert).toHaveBeenLastCalledWith('Nothing to Import', 'This schedule has only day types or calendar dates, which need CourseBell Pro.', expect.any(Array));
    expect(useScheduleStore.getState().days[1].periods.map((x) => x.label)).toEqual(['Mine']);
    act(() => (alert.mock.calls.at(-1)![2] as Array<{ onPress: () => void }>)[0].onPress());
    act(() => scan!({ data: 'not a schedule' }));
    expect(alert).toHaveBeenLastCalledWith('Invalid QR Code', expect.any(String), expect.any(Array));
  });

  it('imports a code holding only day types for Pro', async () => {
    setPro(true);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    scanCode(encodeShare({ days: week({}), dayTypes: proData.dayTypes, weekdayChoices: {}, overrides: [], warningMinutes: 4 }, { isPro: true, includeOverrides: false })!);
    await confirm(alert);

    expect(useScheduleStore.getState().dayTypes.map((t) => t.name)).toEqual(['Early | Release']);
    expect(alert).toHaveBeenLastCalledWith('Imported!', 'Schedule has been imported successfully.');
  });

  it('refuses a malformed version 3 code and changes nothing', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({ days: week({ 1: [p('Mine')] }) });
    scanCode('3|[3,[[9,[]]],[],[],[]]');

    expect(alert).toHaveBeenCalledWith('Invalid QR Code', 'This QR code does not contain a valid CourseBell schedule.', expect.any(Array));
    expect(useScheduleStore.getState().days[1].periods.map((x) => x.label)).toEqual(['Mine']);
  });
});
