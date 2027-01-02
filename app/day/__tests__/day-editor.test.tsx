import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useSettingsStore } from '../../../src/store/settings-store';
import type { DaySchedule, Period } from '../../../src/types';

import DayEditorScreen from '../[dayOfWeek]';

// Characterises the weekday editor's behaviour so it survives the extraction
// of the shared period editor.

function period(overrides: Partial<Period>): Period {
  return {
    id: 'p',
    label: 'Period',
    startTime: '08:00',
    endTime: '08:50',
    sortOrder: 0,
    bellAtStart: true,
    bellAtEnd: true,
    bellBeforeEnd: true,
    ...overrides,
  };
}

function week(byDay: Record<number, Period[]>): DaySchedule[] {
  return Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: byDay[i] ?? [] }));
}

function openDay(dayOfWeek: number) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ dayOfWeek: String(dayOfWeek) });
  render(<DayEditorScreen />);
}

const periodsOf = (dayOfWeek: number) =>
  useScheduleStore.getState().days.find((d) => d.dayOfWeek === dayOfWeek)!.periods;

// The copy button lives in the Stack.Screen header, which the router mock does
// not render; open the modal the way the header button does.
function openCopyModal() {
  const header = screen.UNSAFE_getByType('Screen' as never) as unknown as {
    props: { options: { headerRight: () => { props: { onPress: () => void } } } };
  };
  act(() => header.props.options.headerRight().props.onPress());
}

beforeEach(() => {
  jest.restoreAllMocks();
  useScheduleStore.setState({ days: week({}), history: [], isLoaded: true });
  useSettingsStore.setState({ timeBetweenPeriods: 0, warningMinutes: 2, isLoaded: true });
});

describe('DayEditorScreen', () => {
  it('adds a first period from 8:00 to 8:50 with every bell on', async () => {
    openDay(1);

    fireEvent.press(screen.getByText('Add Period'));

    await waitFor(() => expect(periodsOf(1)).toEqual([
      expect.objectContaining({
        label: 'Period 1',
        startTime: '08:00',
        endTime: '08:50',
        bellAtStart: true,
        bellAtEnd: true,
        bellBeforeEnd: true,
      }),
    ]));
  });

  it('starts the next period after the last one plus the time between periods', async () => {
    useSettingsStore.setState({ timeBetweenPeriods: 5 });
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', endTime: '09:10' })] }) });
    openDay(1);

    fireEvent.press(screen.getByText('Add Period'));

    await waitFor(() => expect(periodsOf(1)[1]).toMatchObject({ label: 'Period 2', startTime: '09:15', endTime: '10:05' }));
  });

  it('assumes the default length after a period whose end slipped to AM', async () => {
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', startTime: '13:00', endTime: '01:50' })] }) });
    openDay(1);

    fireEvent.press(screen.getByText('Add Period'));

    await waitFor(() => expect(periodsOf(1)[1]).toMatchObject({ startTime: '13:50', endTime: '14:40' }));
  });

  it('refuses to add a period with no time left before midnight', () => {
    const alert = jest.spyOn(Alert, 'alert');
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', startTime: '22:00', endTime: '23:59' })] }) });
    openDay(1);

    fireEvent.press(screen.getByText('Add Period'));

    expect(alert).toHaveBeenCalledWith('No time left', 'There’s no room for another period before midnight.');
    expect(periodsOf(1)).toHaveLength(1);
  });

  it('caps a late period’s end at 23:59', async () => {
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', startTime: '22:00', endTime: '23:30' })] }) });
    openDay(1);

    fireEvent.press(screen.getByText('Add Period'));

    await waitFor(() => expect(periodsOf(1)[1]).toMatchObject({ startTime: '23:30', endTime: '23:59' }));
  });

  it('lists every other day with its period count under "Copy from..."', () => {
    useScheduleStore.setState({
      days: week({ 2: [period({ id: 'a' }), period({ id: 'b' })], 3: [period({ id: 'c' })] }),
    });
    openDay(1);
    openCopyModal();

    expect(screen.getByText('Copy from...')).toBeTruthy();
    expect(screen.queryByText('Monday')).toBeNull();
    for (const name of ['Sunday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    expect(screen.getByText('2 periods')).toBeTruthy();
    expect(screen.getByText('1 period')).toBeTruthy();
    expect(screen.getAllByText('No periods')).toHaveLength(4);
  });

  it('copies another day’s periods after confirming', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    useScheduleStore.setState({ days: week({ 2: [period({ id: 'a', label: 'Math' })] }) });
    openDay(1);
    openCopyModal();

    fireEvent.press(screen.getByText('Tuesday'));

    expect(alert).toHaveBeenCalledWith(
      'Copy Schedule',
      'Replace Monday\'s periods with Tuesday\'s 1 period(s)?',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
    buttons.find((b) => b.text === 'Copy')!.onPress!();
    await Promise.resolve();
    await Promise.resolve();

    expect(periodsOf(1)).toEqual([expect.objectContaining({ label: 'Math' })]);
    expect(periodsOf(1)[0].id).not.toBe('a');
  });

  it('says there is nothing to copy from an empty day', () => {
    const alert = jest.spyOn(Alert, 'alert');
    openDay(1);
    openCopyModal();

    fireEvent.press(screen.getByText('Wednesday'));

    expect(alert).toHaveBeenCalledWith('Nothing to copy', 'Wednesday has no periods.');
  });

  it('warns about a period that ends before it starts', () => {
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', startTime: '13:00', endTime: '01:50' })] }) });
    openDay(1);

    expect(
      screen.getByText(
        'Ends at 1:50 AM, at or before its start at 1:00 PM. Double-check AM or PM. The start bell still rings, but its end and warning bells won\'t until this is fixed.',
      ),
    ).toBeTruthy();
  });

  it('warns about a bell in the middle of the night', () => {
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', startTime: '01:20', endTime: '02:10' })] }) });
    openDay(1);

    expect(
      screen.getByText('A bell rings at 1:20 AM, in the middle of the night. Double-check AM or PM.'),
    ).toBeTruthy();
  });

  it('deletes a period after confirming', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    useScheduleStore.setState({ days: week({ 1: [period({ id: 'a', label: 'Math' })] }) });
    openDay(1);

    fireEvent.press(screen.getByText('close-circle'));
    expect(alert).toHaveBeenCalledWith('Delete Period', 'Remove "Math"?', expect.any(Array));
    const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
    buttons.find((b) => b.text === 'Delete')!.onPress!();
    await Promise.resolve();
    await Promise.resolve();

    expect(periodsOf(1)).toHaveLength(0);
  });
});
