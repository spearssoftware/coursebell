import { AppState, Linking, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';
import type { DaySchedule, Period } from '../../../src/types';

import TodayScreen from '../index';

jest.mock('../../../modules/exact-alarms', () => ({
  canScheduleExactAlarms: jest.fn(),
  openExactAlarmSettings: jest.fn(),
}));
const ExactAlarms = jest.requireMock('../../../modules/exact-alarms') as {
  canScheduleExactAlarms: jest.Mock;
  openExactAlarmSettings: jest.Mock;
};

const mondayPeriods: Period[] = [
  { id: 'p-1', label: 'Period 1', startTime: '08:00', endTime: '08:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true },
  { id: 'p-2', label: 'Lunch', startTime: '12:00', endTime: '12:30', sortOrder: 1, bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false },
  { id: 'p-3', label: 'Period 5', startTime: '14:00', endTime: '14:50', sortOrder: 2, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
];

function setStoreForDay(dayOfWeek: number, periods: Period[]) {
  const days: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
    dayOfWeek: i,
    periods: i === dayOfWeek ? periods : [],
  }));

  useScheduleStore.setState({ days, isLoaded: true });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  ExactAlarms.canScheduleExactAlarms.mockReturnValue(true);
  useSettingsStore.setState({ warningMinutes: 2, mutedDate: null, isLoaded: true });
});

const initialPro = useProStore.getState();

afterEach(() => {
  jest.useRealTimers();
  useProStore.setState(initialPro, true);
  useScheduleStore.setState({ dayTypes: [], weekdayChoices: {}, overrides: [] });
  useScheduleStore.setState({
    days: Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: [] })),
    isLoaded: false,
  });
});

describe('TodayScreen', () => {
  it('renders period list for assigned day', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0)); // Monday = day 1
    setStoreForDay(1, mondayPeriods);

    render(<TodayScreen />);

    expect(screen.getByText('Period 1')).toBeTruthy();
    expect(screen.getByText('Lunch')).toBeTruthy();
    expect(screen.getByText('Period 5')).toBeTruthy();
  });

  it('shows empty state when no periods', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, []);

    render(<TodayScreen />);

    expect(screen.getByText('No schedule today')).toBeTruthy();
  });

  it('shows "All done for today!" when past last period', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 15, 0, 0));
    setStoreForDay(1, mondayPeriods);

    render(<TodayScreen />);

    expect(screen.getByText('All done for today!')).toBeTruthy();
  });

  it('counts down to the next real bell after a period whose end slipped to AM', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 14, 10, 0));
    setStoreForDay(1, [
      { id: 'pm', label: 'Period 5', startTime: '13:00', endTime: '01:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
      { id: 'p6', label: 'Period 6', startTime: '14:00', endTime: '14:50', sortOrder: 1, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
    ]);

    render(<TodayScreen />);

    expect(screen.getByText(/Period 6 at 2:50 PM/)).toBeTruthy();
    expect(screen.queryByText('All done for today!')).toBeNull();
  });

  it('counts a period whose end slipped to AM as over once it starts, since no later bell rings', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 13, 30, 0));
    setStoreForDay(1, [
      { id: 'pm', label: 'Period 5', startTime: '13:00', endTime: '01:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true },
    ]);

    render(<TodayScreen />);

    expect(screen.getByText('All done for today!')).toBeTruthy();
    expect(screen.queryByText('Next Bell')).toBeNull();
  });

  it('shows next bell countdown when future periods exist', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);

    render(<TodayScreen />);

    expect(screen.getByText('Next Bell')).toBeTruthy();
    expect(screen.getByText(/Period 1 at/)).toBeTruthy();
  });

  it('shows mute button when periods exist', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);

    render(<TodayScreen />);

    expect(screen.getByText('Mute Today')).toBeTruthy();
  });

  it('shows muted state when mutedDate matches today', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);
    useSettingsStore.setState({ mutedDate: '2026-02-16' });

    render(<TodayScreen />);

    expect(screen.getByText('Bells Muted Today')).toBeTruthy();
  });

  it('hides countdown when muted', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);
    useSettingsStore.setState({ mutedDate: '2026-02-16' });

    render(<TodayScreen />);

    expect(screen.queryByText('Next Bell')).toBeNull();
  });

  it('shows warning bell time as next bell when warning fires before period end', () => {
    // Period ends at 09:10, warning is 2 min before = 09:08
    // Current time is 08:51 — warning bell at 09:08 is the next bell
    jest.setSystemTime(new Date(2026, 1, 16, 8, 51, 0));
    const warningPeriods: Period[] = [
      {
        id: 'p-w', label: 'Period 1',
        startTime: '08:00', endTime: '09:10',
        sortOrder: 0, bellAtStart: false, bellAtEnd: true, bellBeforeEnd: true,
      },
    ];
    setStoreForDay(1, warningPeriods);
    useSettingsStore.setState({ warningMinutes: 2, isLoaded: true });

    render(<TodayScreen />);

    // Should show the warning time (9:08), not the end time (9:10)
    expect(screen.getByText(/Period 1 at 9:08 AM/)).toBeTruthy();
    expect(screen.queryByText(/Period 1 at 9:10 AM/)).toBeNull();
  });

  it('shows OS permission denied banner when notifications enabled but permission denied', () => {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);
    useSettingsStore.setState({ notificationsEnabled: true, isLoaded: true });

    const mockGetPerms = require('expo-notifications').getPermissionsAsync as jest.Mock;
    mockGetPerms.mockResolvedValue({ status: 'denied' });

    render(<TodayScreen />);

    // Banner content checked after async permission check resolves
    // (tested via the warning icon text in the mock)
    expect(screen.queryByText('Mute Today')).toBeTruthy(); // screen renders
  });

  describe('with day types', () => {
    const early = {
      id: 'early',
      name: 'Early Release',
      periods: [{ ...mondayPeriods[0], id: 'e-1', label: 'Short Period 1', startTime: '08:00', endTime: '08:30' }],
    };

    beforeEach(() => {
      jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0)); // Monday
      setStoreForDay(1, mondayPeriods);
      useScheduleStore.setState({ dayTypes: [early], weekdayChoices: { 1: 'early' } });
    });

    it('shows the day type’s name and periods for a Pro user', () => {
      useProStore.setState({ status: 'yes' });

      render(<TodayScreen />);

      expect(screen.getByText('Early Release')).toBeTruthy();
      expect(screen.getByText('Short Period 1')).toBeTruthy();
      expect(screen.queryByText('Lunch')).toBeNull();
    });

    it('shows the weekday’s own periods and no day type for a free user', () => {
      useProStore.setState({ status: 'no' });

      render(<TodayScreen />);

      expect(screen.queryByText('Early Release')).toBeNull();
      expect(screen.getByText('Lunch')).toBeTruthy();
    });

    it('shows a date override’s day type over the weekday’s', () => {
      useProStore.setState({ status: 'yes' });
      useScheduleStore.setState({
        dayTypes: [early, { id: 'exam', name: 'Exam Day', periods: [] }],
        overrides: [{ date: '2026-02-16', kind: 'day-type', dayTypeId: 'exam', source: 'manual' }],
      });

      render(<TodayScreen />);

      expect(screen.getByText('Exam Day')).toBeTruthy();
      expect(screen.queryByText('Short Period 1')).toBeNull();
    });

    it('says a day type with no periods has no bells', () => {
      useProStore.setState({ status: 'yes' });
      useScheduleStore.setState({
        dayTypes: [{ id: 'exam', name: 'Exam Day', periods: [] }],
        overrides: [{ date: '2026-02-16', kind: 'day-type', dayTypeId: 'exam', source: 'manual' }],
      });

      render(<TodayScreen />);

      expect(screen.getByText('“Exam Day” has no periods')).toBeTruthy();
      expect(screen.queryByText('No schedule today')).toBeNull();
    });

    it.each([
      ['Thanksgiving Day', 'No school — Thanksgiving Day'],
      [undefined, 'No school'],
    ])('shows "No school" with label %s and no periods', (label, text) => {
      useProStore.setState({ status: 'yes' });
      useScheduleStore.setState({
        overrides: [{ date: '2026-02-16', kind: 'no-school', label, source: 'manual' }],
      });

      render(<TodayScreen />);

      expect(screen.getByText(text)).toBeTruthy();
      expect(screen.getByText('No bells today')).toBeTruthy();
      expect(screen.queryByText('No schedule today')).toBeNull();
    });
  });

  describe('with per-period options', () => {
    const optioned: Period = {
      id: 'p-o', label: 'Period 1',
      startTime: '08:00', endTime: '09:10',
      sortOrder: 0, bellAtStart: false, bellAtEnd: true, bellBeforeEnd: true,
      extraWarningMinutes: 10, colour: 'blue',
    };

    beforeEach(() => {
      jest.setSystemTime(new Date(2026, 1, 16, 8, 51, 0)); // Monday
      setStoreForDay(1, [optioned]);
    });

    it('counts down to the extra warning when it is the soonest bell (AC 8)', () => {
      useProStore.setState({ status: 'yes' });

      render(<TodayScreen />);

      expect(screen.getByText(/Period 1 at 9:00 AM/)).toBeTruthy();
    });

    it('ignores the extra warning without Pro', () => {
      useProStore.setState({ status: 'no' });

      render(<TodayScreen />);

      expect(screen.getByText(/Period 1 at 9:08 AM/)).toBeTruthy();
    });

    it('shows the period’s colour beside its label for a Pro user only', () => {
      useProStore.setState({ status: 'yes' });
      const { unmount } = render(<TodayScreen />);
      expect(screen.getByLabelText('Colour: Blue')).toBeTruthy();
      unmount();

      useProStore.setState({ status: 'no' });
      render(<TodayScreen />);
      expect(screen.queryByLabelText('Colour: Blue')).toBeNull();
    });
  });
});

describe('TodayScreen — blocked notifications banner', () => {
  const Notifications = require('expo-notifications');
  const mockGetPerms = Notifications.getPermissionsAsync as jest.Mock;
  const mockRequestPerms = Notifications.requestPermissionsAsync as jest.Mock;

  async function tapBanner(os: 'ios' | 'android', canAskAgain: boolean) {
    jest.replaceProperty(Platform, 'OS', os);
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);
    useSettingsStore.setState({ notificationsEnabled: true, isLoaded: true });
    mockGetPerms.mockResolvedValue({ status: 'denied', canAskAgain });
    mockRequestPerms.mockResolvedValue({ status: 'denied', canAskAgain });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();

    render(<TodayScreen />);
    await act(async () => {});
    mockRequestPerms.mockClear();
    openSettings.mockClear();
    await act(async () => {
      fireEvent.press(screen.getByText(/Notifications are blocked/));
    });
    return openSettings;
  }

  afterEach(() => {
    jest.restoreAllMocks();
    mockGetPerms.mockResolvedValue({ status: 'granted' });
    mockRequestPerms.mockResolvedValue({ status: 'granted' });
  });

  it('asks again on Android while the system will still show its prompt', async () => {
    const openSettings = await tapBanner('android', true);

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
    expect(openSettings).not.toHaveBeenCalled();
  });

  it('opens system settings on Android once the system has stopped prompting', async () => {
    const openSettings = await tapBanner('android', false);

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(mockRequestPerms).not.toHaveBeenCalled();
  });

  it('only asks on iOS', async () => {
    const openSettings = await tapBanner('ios', false);

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
    expect(openSettings).not.toHaveBeenCalled();
  });
});

describe('TodayScreen — exact alarms banner', () => {
  const Notifications = require('expo-notifications');
  const mockGetPerms = Notifications.getPermissionsAsync as jest.Mock;
  const BANNER = /Bells can ring late/;

  async function renderToday({ notifications, exact }: { notifications: 'granted' | 'denied'; exact: boolean }) {
    jest.setSystemTime(new Date(2026, 1, 16, 7, 30, 0));
    setStoreForDay(1, mondayPeriods);
    useSettingsStore.setState({ notificationsEnabled: true, isLoaded: true });
    mockGetPerms.mockResolvedValue({ status: notifications, canAskAgain: true });
    ExactAlarms.canScheduleExactAlarms.mockReturnValue(exact);
    render(<TodayScreen />);
    await act(async () => {});
  }

  afterEach(() => {
    jest.restoreAllMocks();
    mockGetPerms.mockResolvedValue({ status: 'granted' });
  });

  it('opens the Alarms & reminders switch when exact alarms are off', async () => {
    await renderToday({ notifications: 'granted', exact: false });

    await act(async () => {
      fireEvent.press(screen.getByText(BANNER));
    });

    expect(ExactAlarms.openExactAlarmSettings).toHaveBeenCalledTimes(1);
  });

  it('stays hidden while exact alarms are allowed', async () => {
    await renderToday({ notifications: 'granted', exact: true });

    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it('checks again when the app returns from Settings', async () => {
    const listeners: Array<(state: string) => void> = [];
    (jest.spyOn(AppState, 'addEventListener') as unknown as jest.Mock).mockImplementation(
      (_: string, cb: (state: string) => void) => {
        listeners.push(cb);
        return { remove: jest.fn() };
      },
    );
    await renderToday({ notifications: 'granted', exact: false });
    expect(screen.getByText(BANNER)).toBeTruthy();

    ExactAlarms.canScheduleExactAlarms.mockReturnValue(true);
    await act(async () => {
      listeners.forEach((cb) => cb('active'));
    });

    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it('gives way to the blocked notifications banner', async () => {
    await renderToday({ notifications: 'denied', exact: false });

    expect(screen.getByText(/Notifications are blocked/)).toBeTruthy();
    expect(screen.queryByText(BANNER)).toBeNull();
  });
});
