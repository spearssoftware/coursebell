import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';
import type { DaySchedule, DayType, Period } from '../../../src/types';

import DayEditorScreen from '../[dayOfWeek]';

const period: Period = {
  id: 'p-1',
  label: 'Period 1',
  startTime: '08:00',
  endTime: '08:50',
  sortOrder: 0,
  bellAtStart: true,
  bellAtEnd: true,
  bellBeforeEnd: true,
};
const earlyRelease: DayType = { id: 'dt-early', name: 'Early Release', periods: [{ ...period, id: 'e-1' }] };
const week: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i === 1 ? [period] : [] }));
const initialPro = useProStore.getState();

function openDay(dayOfWeek: number) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ dayOfWeek: String(dayOfWeek) });
  render(<DayEditorScreen />);
}

function openCopyModal() {
  const header = screen.UNSAFE_getByType('Screen' as never) as unknown as {
    props: { options: { headerRight: () => { props: { onPress: () => void } } } };
  };
  act(() => header.props.options.headerRight().props.onPress());
}

beforeEach(() => {
  jest.restoreAllMocks();
  useScheduleStore.setState({ days: week, dayTypes: [earlyRelease], weekdayChoices: {}, overrides: [], history: [], isLoaded: true });
  useSettingsStore.setState({ timeBetweenPeriods: 0, warningMinutes: 2, isLoaded: true });
  useProStore.setState({ ...initialPro, status: 'yes', lastKnown: true, isLoaded: true }, true);
});

describe('weekday "Uses" control', () => {
  it('is not rendered for a free user (AC 13)', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    useScheduleStore.setState({ weekdayChoices: { 1: 'dt-early' } });

    openDay(1);

    expect(screen.queryByText('Uses')).toBeNull();
    expect(screen.queryByText(/Not in use/)).toBeNull();
  });

  it('is not rendered on Saturday or Sunday', () => {
    openDay(6);
    expect(screen.queryByText('Uses')).toBeNull();
  });

  it('defaults to "Its own periods" and switches Monday to a day type, keeping its periods', async () => {
    openDay(1);
    expect(screen.getByText('Uses')).toBeTruthy();
    expect(screen.getByText('Its own periods')).toBeTruthy();

    fireEvent.press(screen.getByText('Uses'));
    fireEvent.press(screen.getAllByText('Early Release').at(-1)!);

    await waitFor(() => expect(useScheduleStore.getState().weekdayChoices).toEqual({ 1: 'dt-early' }));
    expect(screen.getByText('Not in use while Monday uses “Early Release”.')).toBeTruthy();
    expect(screen.getByDisplayValue('Period 1')).toBeTruthy();
  });

  it('goes back to its own periods', async () => {
    useScheduleStore.setState({ weekdayChoices: { 1: 'dt-early' } });
    openDay(1);

    fireEvent.press(screen.getByText('Uses'));
    fireEvent.press(screen.getAllByText('Its own periods').at(-1)!);

    await waitFor(() => expect(useScheduleStore.getState().weekdayChoices).toEqual({}));
    expect(screen.queryByText(/Not in use/)).toBeNull();
  });
});

describe('weekday choices after Pro is lost', () => {
  it('closes a "Uses" list that was open when Pro went away', () => {
    openDay(1);
    fireEvent.press(screen.getByText('Uses'));
    expect(screen.getAllByText('Early Release')).toHaveLength(1);

    act(() => useProStore.setState({ status: 'no', lastKnown: false }));

    expect(screen.queryByText('Early Release')).toBeNull();

    act(() => useProStore.setState({ status: 'yes', lastKnown: true }));
    expect(screen.queryByText('Early Release')).toBeNull();
  });

  it('ignores a day type copy confirmed after Pro went away', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    openDay(2);
    openCopyModal();
    fireEvent.press(screen.getAllByText('Early Release').at(-1)!);
    act(() => useProStore.setState({ status: 'no', lastKnown: false }));

    await act(async () => {
      await alert.mock.calls[0][2]!.find((b) => b.text === 'Copy')!.onPress!();
    });

    expect(useScheduleStore.getState().days.find((d) => d.dayOfWeek === 2)!.periods).toEqual([]);
  });
});

describe('weekday "Copy from..."', () => {
  it('offers day types to Pro users and copies one in, returning the weekday to its own periods', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Copy')?.onPress?.();
    });
    useScheduleStore.setState({ weekdayChoices: { 2: 'dt-early' } });
    openDay(2);
    openCopyModal();

    fireEvent.press(screen.getAllByText('Early Release').at(-1)!);

    await waitFor(() => {
      const tuesday = useScheduleStore.getState().days.find((d) => d.dayOfWeek === 2)!;
      expect(tuesday.periods.map((p) => p.label)).toEqual(['Period 1']);
    });
    expect(useScheduleStore.getState().weekdayChoices).toEqual({});
  });

  it('does not offer day types to free users', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    openDay(2);
    openCopyModal();

    expect(screen.getByText('Monday')).toBeTruthy();
    expect(screen.queryByText('Early Release')).toBeNull();
  });
});
