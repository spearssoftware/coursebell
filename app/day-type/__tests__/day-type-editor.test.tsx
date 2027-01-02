import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';
import type { DateOverride, DaySchedule, DayType, Period } from '../../../src/types';

import DayTypeEditorScreen from '../[id]';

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
const early: DayType = { id: 'dt-early', name: 'Early Release', periods: [] };
const assembly: DayType = { id: 'dt-assembly', name: 'Assembly', periods: [{ ...period, id: 'a-1', label: 'Assembly' }] };
const week: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: i === 1 ? [period] : [] }));
const override = (date: string): DateOverride => ({ date, kind: 'day-type', dayTypeId: 'dt-early', source: 'manual' });
const back = jest.fn();

type HeaderButton = { props: { accessibilityLabel: string; onPress: () => void } };

function pressHeader(label: string) {
  const header = screen.UNSAFE_getByType('Screen' as never) as unknown as {
    props: { options: { headerRight: () => { props: { children: HeaderButton[] } } } };
  };
  const button = header.props.options.headerRight().props.children.find((b) => b.props.accessibilityLabel === label)!;
  act(() => button.props.onPress());
}

function open(id = 'dt-early') {
  jest.mocked(useLocalSearchParams).mockReturnValue({ id });
  render(<DayTypeEditorScreen />);
}

const dayType = (id: string) => useScheduleStore.getState().dayTypes.find((t) => t.id === id);

beforeEach(() => {
  jest.restoreAllMocks();
  back.mockClear();
  jest.mocked(useRouter).mockReturnValue({ back } as unknown as ReturnType<typeof useRouter>);
  useScheduleStore.setState({ days: week, dayTypes: [early, assembly], weekdayChoices: {}, overrides: [], history: [], isLoaded: true });
  useSettingsStore.setState({ timeBetweenPeriods: 0, warningMinutes: 2, isLoaded: true });
  useProStore.setState({ status: 'yes', lastKnown: true, isLoaded: true });
});

describe('DayTypeEditorScreen', () => {
  it('adds a period to the day type with the weekday defaults', async () => {
    open();

    fireEvent.press(screen.getByText('Add Period'));

    await waitFor(() => expect(dayType('dt-early')!.periods).toEqual([
      expect.objectContaining({ label: 'Period 1', startTime: '08:00', endTime: '08:50' }),
    ]));
    expect(useScheduleStore.getState().history).toHaveLength(1);
  });

  it('offers the five weekdays and the other day types under "Copy from..."', () => {
    open();
    pressHeader('Copy from');

    for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Assembly']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    expect(screen.queryByText('Saturday')).toBeNull();
    expect(screen.queryByText('Sunday')).toBeNull();
  });

  it('copies a weekday into the day type after confirming', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Copy')?.onPress?.();
    });
    open();
    pressHeader('Copy from');

    fireEvent.press(screen.getByText('Monday'));

    await waitFor(() => expect(dayType('dt-early')!.periods.map((p) => p.label)).toEqual(['Period 1']));
    expect(dayType('dt-early')!.periods[0].id).not.toBe('p-1');
  });

  it('renames, refusing a duplicate', async () => {
    open();
    pressHeader('Rename');

    fireEvent.changeText(screen.getByLabelText('Day type name'), 'ASSEMBLY');
    fireEvent.press(screen.getByText('Save'));
    expect(screen.getByText('A day type with that name already exists.')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Day type name'), 'Half Day');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(dayType('dt-early')!.name).toBe('Half Day'));
  });

  it('warns with counts before deleting a day type in use, then reverts its users', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({
      weekdayChoices: { 1: 'dt-early', 3: 'dt-early', 4: 'dt-assembly' },
      overrides: [override('2027-01-04'), override('2027-01-05'), override('2027-01-06')],
    });
    open();

    pressHeader('Delete');

    expect(alert).toHaveBeenCalledWith(
      'Delete Day Type',
      '“Early Release” is used on 2 weekday(s) and 3 date(s). They will go back to their normal schedule.',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => {
      await buttons.find((b) => b.text === 'Delete')!.onPress!();
    });

    expect(dayType('dt-early')).toBeUndefined();
    expect(useScheduleStore.getState().weekdayChoices).toEqual({ 4: 'dt-assembly' });
    expect(useScheduleStore.getState().overrides).toEqual([]);
    expect(back).toHaveBeenCalled();
  });

  it('shows a plain confirmation for a day type nothing uses', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    open();

    pressHeader('Delete');

    expect(alert).toHaveBeenCalledWith('Delete Day Type', 'Delete “Early Release”?', expect.any(Array));
  });

  it('sends a free Android user home, since Pro is not offered there', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no', lastKnown: false });
    open();

    expect(screen.queryByText('Requires CourseBell Pro')).toBeNull();
    expect(screen.UNSAFE_getByType('Redirect' as unknown as React.ComponentType).props.href).toBe('/');
  });

  it('offers nothing to edit without Pro (a refund, or a stale link)', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    open();

    expect(screen.getByText('Requires CourseBell Pro')).toBeTruthy();
    expect(screen.queryByText('Add Period')).toBeNull();
  });

  it('does not delete when Pro was lost while the confirmation was open', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    open();
    pressHeader('Delete');
    useProStore.setState({ status: 'no', lastKnown: false });

    await act(async () => {
      await alert.mock.calls[0][2]!.find((b) => b.text === 'Delete')!.onPress!();
    });

    expect(dayType('dt-early')).toBeDefined();
  });

  it('ignores a period delete or copy confirmed after Pro was lost', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useScheduleStore.setState({ dayTypes: [{ ...early, periods: [{ ...period, id: 'e-1' }] }, assembly] });
    open();
    fireEvent.press(screen.getByText('close-circle'));
    pressHeader('Copy from');
    fireEvent.press(screen.getByText('Assembly'));
    useProStore.setState({ status: 'no', lastKnown: false });

    await act(async () => {
      for (const call of alert.mock.calls) {
        await call[2]!.find((b) => b.text === 'Delete' || b.text === 'Copy')!.onPress!();
      }
    });

    expect(alert).toHaveBeenCalledTimes(2);
    expect(dayType('dt-early')!.periods.map((p) => p.id)).toEqual(['e-1']);
  });

  it('offers a way to the Pro screen when locked', () => {
    const push = jest.fn();
    jest.mocked(useRouter).mockReturnValue({ back, push } as unknown as ReturnType<typeof useRouter>);
    useProStore.setState({ status: 'no', lastKnown: false });
    open();

    fireEvent.press(screen.getByText('Unlock Pro'));

    expect(push).toHaveBeenCalledWith('/pro');
  });

  it('says when the day type no longer exists', () => {
    open('gone');
    expect(screen.getByText('Day type not found')).toBeTruthy();
  });
});
