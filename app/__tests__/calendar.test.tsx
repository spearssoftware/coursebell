import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { getLocales } from 'expo-localization';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useProStore } from '../../src/store/pro-store';
import { OverrideEditor, datesBetween } from '../../src/components/OverrideEditor';
import { CountryPicker } from '../../src/components/CountryPicker';
import type { DateOverride } from '../../src/types';

import CalendarScreen from '../calendar';

jest.mock('../../assets/holidays.json', () => require('../../src/lib/__fixtures__/holidays.json'));

const push = jest.fn();
const initialPro = useProStore.getState();
const future = (date: string, extra: Partial<DateOverride> = {}): DateOverride => ({
  date, kind: 'no-school', source: 'manual', ...extra,
});

beforeEach(() => {
  jest.restoreAllMocks();
  jest.useFakeTimers({ now: new Date(2027, 0, 1, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });
  push.mockClear();
  jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  useScheduleStore.setState({ dayTypes: [{ id: 'dt', name: 'Early Release', periods: [] }], weekdayChoices: {}, overrides: [], history: [], isLoaded: true });
  useProStore.setState({ ...initialPro, status: 'yes', lastKnown: true, isLoaded: true }, true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('CalendarScreen', () => {
  it('sends a free Android user home, since Pro is not offered there', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no', lastKnown: false });

    render(<CalendarScreen />);

    expect(screen.queryByText('Add Date')).toBeNull();
    expect(screen.UNSAFE_getByType('Redirect' as unknown as React.ComponentType).props.href).toBe('/');
  });

  it('lists upcoming dates soonest first and hides past ones', () => {
    useScheduleStore.setState({
      overrides: [
        future('2026-12-24', { label: 'Past' }),
        future('2027-03-01', { kind: 'day-type', dayTypeId: 'dt' }),
        future('2027-11-25', { label: 'Thanksgiving Day', source: 'holiday' }),
      ],
    });

    render(<CalendarScreen />);

    expect(screen.queryByText(/Past/)).toBeNull();
    const details = screen.getAllByText(/Early Release|No school/).map((n) => n.props.children);
    expect(details).toEqual(['Early Release', 'No school — Thanksgiving Day']);
  });

  it('adds one date with a day type and a label', async () => {
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('Add Date'));
    fireEvent.press(screen.getAllByText('Early Release').at(-1)!);
    fireEvent.changeText(screen.getByLabelText('Label'), 'Half day');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(useScheduleStore.getState().overrides).toEqual([
      { date: '2027-01-01', kind: 'day-type', dayTypeId: 'dt', label: 'Half day', source: 'manual' },
    ]));
  });

  it('asks before replacing existing dates in a range', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Replace')?.onPress?.();
    });
    useScheduleStore.setState({ overrides: [future('2027-01-01', { source: 'holiday', label: "New Year's Day" })] });
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('Add Date'));
    fireEvent.press(screen.getByText('Date range'));
    act(() => {
      screen.getByTestId('override-end').props.onChange({ nativeEvent: { timestamp: new Date(2027, 0, 3).getTime() } });
    });
    fireEvent.press(screen.getByText('Save'));

    expect(alert).toHaveBeenCalledWith('Replace Dates', 'Replace 1 existing date(s)?', expect.any(Array));
    await waitFor(() => expect(useScheduleStore.getState().overrides.map((o) => [o.date, o.source])).toEqual([
      ['2027-01-01', 'manual'], ['2027-01-02', 'manual'], ['2027-01-03', 'manual'],
    ]));
  });

  it('offers no past dates, moves the end with the start, and refuses ranges over a year', () => {
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Date'));
    fireEvent.press(screen.getByText('Date range'));

    expect(screen.getByTestId('override-start').props.minimumDate).toBe(new Date(2027, 0, 1).getTime());
    act(() => {
      screen.getByTestId('override-start').props.onChange({ nativeEvent: { timestamp: new Date(2027, 0, 10).getTime() } });
    });
    expect(screen.getByTestId('override-end').props.date).toBe(new Date(2027, 0, 10).getTime());
    expect(screen.queryByText('The range ends before it starts.')).toBeNull();

    act(() => {
      screen.getByTestId('override-end').props.onChange({ nativeEvent: { timestamp: new Date(2028, 0, 11).getTime() } });
    });
    expect(screen.getByText('Choose a range of a year or less.')).toBeTruthy();
    fireEvent.press(screen.getByText('Save'));
    expect(useScheduleStore.getState().overrides).toEqual([]);
  });

  it('edits and deletes an entry', async () => {
    useScheduleStore.setState({ overrides: [future('2027-03-01', { label: 'Staff day' })] });
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('No school — Staff day'));
    fireEvent.press(screen.getByText('Delete'));

    await waitFor(() => expect(useScheduleStore.getState().overrides).toEqual([]));
  });

  it('preselects the device region and reports the import result', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('Add Public Holidays'));
    expect(screen.getByText('Public holidays only. Add school breaks and teacher workdays yourself.')).toBeTruthy();
    expect(screen.getByLabelText('Countries').props.data[0]).toEqual({ code: 'US', name: 'United States' });
    fireEvent.press(screen.getByText('Add'));

    await waitFor(() => expect(alert).toHaveBeenCalledWith('Public Holidays', 'Added 5 holidays. Skipped 0 dates that already had an entry.'));
    expect(useScheduleStore.getState().overrides).toContainEqual({ date: '2027-11-25', kind: 'no-school', label: 'Thanksgiving Day', source: 'holiday' });
  });

  it('imports once when Add is tapped twice', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Public Holidays'));

    const add = screen.getByText('Add');
    fireEvent.press(add);
    fireEvent.press(add);

    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(useScheduleStore.getState().history).toHaveLength(1);
  });

  it('says so when the import cannot be saved', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const realImport = useScheduleStore.getState().importHolidays;
    useScheduleStore.setState({ importHolidays: jest.fn().mockRejectedValue(new Error('disk full')) });
    try {
      render(<CalendarScreen />);
      fireEvent.press(screen.getByText('Add Public Holidays'));

      fireEvent.press(screen.getByText('Add'));

      await waitFor(() => expect(alert).toHaveBeenCalledWith('Public Holidays', 'The holidays could not be saved. Please try again.'));
    } finally {
      act(() => useScheduleStore.setState({ importHolidays: realImport }));
    }
  });

  it('starts with no country when the device region has no data', () => {
    jest.mocked(getLocales).mockReturnValueOnce([{ regionCode: 'ZZ' } as ReturnType<typeof getLocales>[number]]);
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('Add Public Holidays'));
    fireEvent.press(screen.getByText('Add'));

    expect(useScheduleStore.getState().overrides).toEqual([]);
  });

  it('finds a country by search', () => {
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Public Holidays'));

    fireEvent.changeText(screen.getByLabelText('Search countries'), 'zeal');

    expect(screen.getByText('New Zealand')).toBeTruthy();
    expect(screen.queryByText('United States')).toBeNull();
  });

  it('will not add a selected country the search hides', () => {
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Public Holidays'));
    fireEvent.changeText(screen.getByLabelText('Search countries'), 'zeal');

    fireEvent.press(screen.getByText('Add'));
    expect(useScheduleStore.getState().overrides).toEqual([]);

    fireEvent.press(screen.getByText('New Zealand'));
    fireEvent.press(screen.getByText('Add'));
    return waitFor(() => expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-02-06']));
  });

  it('closes an open editor when Pro is lost and ignores a Replace confirmed after it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({ overrides: [future('2027-01-01', { source: 'holiday' })] });
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Date'));
    fireEvent.press(screen.getByText('Save'));

    act(() => useProStore.setState({ status: 'no', lastKnown: false }));
    expect(screen.queryByText('Save')).toBeNull();
    await act(async () => {
      await alert.mock.calls[0][2]!.find((b) => b.text === 'Replace')!.onPress!();
    });

    expect(useScheduleStore.getState().overrides).toEqual([future('2027-01-01', { source: 'holiday' })]);
  });

  it('ignores a delete or import that lands after Pro was lost', async () => {
    useScheduleStore.setState({ overrides: [future('2027-03-01')] });
    render(<CalendarScreen />);
    const editor = screen.UNSAFE_getByType(OverrideEditor);
    const picker = screen.UNSAFE_getByType(CountryPicker);
    act(() => useProStore.setState({ status: 'no', lastKnown: false }));

    await act(async () => {
      await editor.props.onDelete('2027-03-01');
      await picker.props.onConfirm('US');
    });

    expect(useScheduleStore.getState().overrides).toEqual([future('2027-03-01')]);
  });

  it('runs one import at a time even if the picker confirms twice', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<CalendarScreen />);
    const picker = screen.UNSAFE_getByType(CountryPicker);

    await act(async () => {
      await Promise.all([picker.props.onConfirm('US'), picker.props.onConfirm('US')]);
    });

    expect(alert).toHaveBeenCalledTimes(1);
    expect(useScheduleStore.getState().history).toHaveLength(1);
  });

  it('says so when a date cannot be saved', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const realAdd = useScheduleStore.getState().addOverrides;
    useScheduleStore.setState({ addOverrides: jest.fn().mockRejectedValue(new Error('disk full')) });
    try {
      render(<CalendarScreen />);
      fireEvent.press(screen.getByText('Add Date'));
      fireEvent.press(screen.getByText('Save'));

      await waitFor(() => expect(alert).toHaveBeenCalledWith('Calendar', 'The change could not be saved. Please try again.'));
    } finally {
      act(() => useScheduleStore.setState({ addOverrides: realAdd }));
    }
  });

  it('moves an editor left open past midnight up to the new today', async () => {
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Date'));

    act(() => jest.advanceTimersByTime(15 * 60 * 60 * 1000));

    expect(screen.queryByText('Choose today or a later date.')).toBeNull();
    fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-01-02']));
  });

  it('moves a range left open past midnight up to the new today', async () => {
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Add Date'));
    fireEvent.press(screen.getByText('Date range'));

    act(() => jest.advanceTimersByTime(15 * 60 * 60 * 1000));

    expect(screen.queryByText('Choose today or a later date.')).toBeNull();
    expect(screen.queryByText('The range ends before it starts.')).toBeNull();
    fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-01-02']));
  });

  it('ignores a holiday removal confirmed after Pro was lost', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({ overrides: [future('2027-11-25', { source: 'holiday' })] });
    render(<CalendarScreen />);
    fireEvent.press(screen.getByText('Remove Imported Holidays'));
    act(() => useProStore.setState({ status: 'no', lastKnown: false }));

    await act(async () => {
      await alert.mock.calls[0][2]!.find((b) => b.text === 'Remove')!.onPress!();
    });

    expect(useScheduleStore.getState().overrides).toHaveLength(1);
  });

  it('drops dates from the list once they pass, at midnight', () => {
    useScheduleStore.setState({ overrides: [future('2027-01-01', { label: 'Today only' }), future('2027-01-02', { label: 'Tomorrow' })] });
    render(<CalendarScreen />);
    expect(screen.getByText('No school — Today only')).toBeTruthy();

    act(() => jest.advanceTimersByTime(15 * 60 * 60 * 1000));

    expect(screen.queryByText('No school — Today only')).toBeNull();
    expect(screen.getByText('No school — Tomorrow')).toBeTruthy();
  });

  it('removes imported holidays after confirming, keeping hand-made dates', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Remove')?.onPress?.();
    });
    useScheduleStore.setState({ overrides: [future('2027-03-01'), future('2027-11-25', { source: 'holiday' })] });
    render(<CalendarScreen />);

    fireEvent.press(screen.getByText('Remove Imported Holidays'));

    await waitFor(() => expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-03-01']));
  });

  it('lists a refunded user’s dates but locks every change', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    useScheduleStore.setState({ overrides: [future('2027-03-01', { label: 'Staff day' }), future('2027-11-25', { source: 'holiday' })] });
    render(<CalendarScreen />);

    expect(screen.getByText('No school — Staff day')).toBeTruthy();
    for (const label of ['Add Date', 'Add Public Holidays', 'Remove Imported Holidays', 'No school — Staff day']) {
      push.mockClear();
      fireEvent.press(screen.getByText(label));
      expect(push).toHaveBeenCalledWith('/pro');
    }
    expect(screen.queryByText('Edit Date')).toBeNull();
    expect(screen.getAllByText('lock-closed').length).toBeGreaterThanOrEqual(5);
  });
});

describe('datesBetween', () => {
  it('lists each date in a range, across months and DST', () => {
    expect(datesBetween('2027-03-13', '2027-03-15')).toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
    expect(datesBetween('2027-12-31', '2028-01-01')).toEqual(['2027-12-31', '2028-01-01']);
    expect(datesBetween('2027-01-02', '2027-01-01')).toEqual([]);
  });
});
