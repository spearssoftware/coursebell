import { Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { useScheduleStore } from '../../../src/store/schedule-store';
import { useProStore } from '../../../src/store/pro-store';
import type { DaySchedule, DayType } from '../../../src/types';

import ScheduleScreen from '../schedule';

const daysWithPeriods: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
  dayOfWeek: i,
  periods:
    i === 1
      ? [
          { id: 'p-1', label: 'Period 1', startTime: '08:00', endTime: '08:50', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: true },
          { id: 'p-2', label: 'Period 2', startTime: '09:00', endTime: '09:50', sortOrder: 1, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
        ]
      : i === 3
        ? [
            { id: 'p-3', label: 'Assembly', startTime: '09:00', endTime: '10:00', sortOrder: 0, bellAtStart: true, bellAtEnd: false, bellBeforeEnd: false },
          ]
        : [],
}));

const push = jest.fn();
const initialPro = useProStore.getState();
const earlyRelease: DayType = {
  id: 'dt-early',
  name: 'Early Release',
  periods: [
    { id: 'e-1', label: 'Period 1', startTime: '08:00', endTime: '08:30', sortOrder: 0, bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false },
  ],
};

beforeEach(() => {
  push.mockClear();
  jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  useScheduleStore.setState({ isLoaded: true });
});

afterEach(() => {
  jest.restoreAllMocks();
  useScheduleStore.setState({
    days: Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: [] })),
    dayTypes: [],
    weekdayChoices: {},
    overrides: [],
    isLoaded: true,
  });
  useProStore.setState(initialPro, true);
});

describe('ScheduleScreen', () => {
  it('renders all 5 weekdays', () => {
    useScheduleStore.setState({ days: daysWithPeriods, isLoaded: true });

    render(<ScheduleScreen />);

    expect(screen.getByText('Monday')).toBeTruthy();
    expect(screen.getByText('Tuesday')).toBeTruthy();
    expect(screen.getByText('Wednesday')).toBeTruthy();
    expect(screen.getByText('Thursday')).toBeTruthy();
    expect(screen.getByText('Friday')).toBeTruthy();
  });

  it('shows period counts', () => {
    useScheduleStore.setState({ days: daysWithPeriods, isLoaded: true });

    render(<ScheduleScreen />);

    expect(screen.getByText('2 periods')).toBeTruthy();
    expect(screen.getByText('1 period')).toBeTruthy();
  });

  it('shows period preview labels', () => {
    useScheduleStore.setState({ days: daysWithPeriods, isLoaded: true });

    render(<ScheduleScreen />);

    expect(screen.getByText('Period 1')).toBeTruthy();
    expect(screen.getByText('Period 2')).toBeTruthy();
    expect(screen.getByText('Assembly')).toBeTruthy();
  });

  it('shows empty text for days with no periods', () => {
    useScheduleStore.setState({ days: daysWithPeriods, isLoaded: true });

    render(<ScheduleScreen />);

    const emptyTexts = screen.getAllByText(/No periods/);
    expect(emptyTexts.length).toBe(3);
  });

  describe('Day Types section', () => {
    it('is locked for a free user and opens the Pro screen (AC 13)', () => {
      useProStore.setState({ status: 'no', lastKnown: false });

      render(<ScheduleScreen />);

      expect(screen.getByText('Day Types')).toBeTruthy();
      expect(screen.getAllByText('lock-closed').length).toBeGreaterThan(0);
      fireEvent.press(screen.getByText('Add Day Type'));
      expect(push).toHaveBeenCalledWith('/pro');
      expect(screen.queryByText('New Day Type')).toBeNull();
    });

    it('is hidden for a free user on Android, where Pro is not offered', () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      useProStore.setState({ status: 'no', lastKnown: false });
      useScheduleStore.setState({ dayTypes: [earlyRelease] });

      render(<ScheduleScreen />);

      expect(screen.queryByText('Day Types')).toBeNull();
      expect(screen.queryByText('Early Release')).toBeNull();
      expect(screen.queryByText('Add Day Type')).toBeNull();
      expect(screen.queryAllByText('lock-closed')).toHaveLength(0);
      expect(screen.getByText('Monday')).toBeTruthy();
    });

    it('still lists a refunded user’s day types by name, locked', () => {
      useProStore.setState({ status: 'no', lastKnown: false });
      useScheduleStore.setState({ dayTypes: [earlyRelease], weekdayChoices: { 1: 'dt-early' } });

      render(<ScheduleScreen />);

      expect(screen.getByText('Early Release')).toBeTruthy();
      expect(screen.getAllByText('lock-closed')).toHaveLength(4);
      expect(screen.queryByText('Uses “Early Release”')).toBeNull();
      fireEvent.press(screen.getByText('Early Release'));
      expect(push).toHaveBeenCalledWith('/pro');
    });

    it('lists day types for Pro and opens their editor, with no locks (AC 13)', () => {
      useProStore.setState({ status: 'yes', lastKnown: true });
      useScheduleStore.setState({ dayTypes: [earlyRelease], weekdayChoices: { 1: 'dt-early' } });

      render(<ScheduleScreen />);

      expect(screen.queryByText('lock-closed')).toBeNull();
      expect(screen.getByText('Uses “Early Release”')).toBeTruthy();
      fireEvent.press(screen.getByText('Early Release'));
      expect(push).toHaveBeenCalledWith('/day-type/dt-early');
    });

    it('previews the day type a weekday uses, not its own periods', () => {
      useProStore.setState({ status: 'yes', lastKnown: true });
      useScheduleStore.setState({
        days: daysWithPeriods,
        dayTypes: [earlyRelease, { id: 'dt-empty', name: 'Empty', periods: [] }],
        weekdayChoices: { 1: 'dt-early', 3: 'dt-empty' },
      });

      render(<ScheduleScreen />);

      expect(screen.queryByText('Period 2')).toBeNull();
      expect(screen.queryByText('Assembly')).toBeNull();
      expect(screen.getByText('“Empty” has no periods')).toBeTruthy();
      expect(screen.getAllByText('1 period')).toHaveLength(2);
    });

    it('adds a day type by name and opens it', async () => {
      useProStore.setState({ status: 'yes', lastKnown: true });

      render(<ScheduleScreen />);
      fireEvent.press(screen.getByText('Add Day Type'));
      fireEvent.changeText(screen.getByLabelText('Day type name'), '  Assembly ');
      fireEvent.press(screen.getByText('Save'));

      await waitFor(() => expect(useScheduleStore.getState().dayTypes.map((t) => t.name)).toEqual(['Assembly']));
      const id = useScheduleStore.getState().dayTypes[0].id;
      expect(push).toHaveBeenCalledWith(`/day-type/${id}`);
    });

    it('closes the New Day Type sheet and saves nothing when Pro is lost while it is open', () => {
      useProStore.setState({ status: 'yes', lastKnown: true });
      render(<ScheduleScreen />);
      fireEvent.press(screen.getByText('Add Day Type'));
      fireEvent.changeText(screen.getByLabelText('Day type name'), 'Sneaky');

      act(() => useProStore.setState({ status: 'no', lastKnown: false }));

      expect(screen.queryByLabelText('Day type name')).toBeNull();

      act(() => useProStore.setState({ status: 'yes', lastKnown: true }));
      expect(screen.queryByLabelText('Day type name')).toBeNull();
    });

    it('refuses a duplicate name and disables Save while the name is empty', () => {
      useProStore.setState({ status: 'yes', lastKnown: true });
      useScheduleStore.setState({ dayTypes: [earlyRelease] });

      render(<ScheduleScreen />);
      fireEvent.press(screen.getByText('Add Day Type'));
      fireEvent.changeText(screen.getByLabelText('Day type name'), '   ');
      fireEvent.press(screen.getByText('Save'));
      expect(useScheduleStore.getState().dayTypes).toHaveLength(1);

      fireEvent.changeText(screen.getByLabelText('Day type name'), ' early release ');
      fireEvent.press(screen.getByText('Save'));

      expect(screen.getByText('A day type with that name already exists.')).toBeTruthy();
      expect(useScheduleStore.getState().dayTypes).toHaveLength(1);
    });
  });

  describe('Calendar row', () => {
    const override = { date: '2027-03-01', kind: 'no-school' as const, source: 'manual' as const };

    it('opens the Pro screen for a free user with no dates (AC 13)', () => {
      useProStore.setState({ status: 'no', lastKnown: false });
      render(<ScheduleScreen />);

      fireEvent.press(screen.getByText('Calendar'));

      expect(push).toHaveBeenCalledWith('/pro');
    });

    it('opens the read-only calendar for a refunded user who has dates', () => {
      useProStore.setState({ status: 'no', lastKnown: false });
      useScheduleStore.setState({ overrides: [override] });
      render(<ScheduleScreen />);

      fireEvent.press(screen.getByText('Calendar'));

      expect(push).toHaveBeenCalledWith('/calendar');
    });

    it('is hidden for a free user on Android, where Pro is not offered', () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      useProStore.setState({ status: 'no', lastKnown: false });
      render(<ScheduleScreen />);

      expect(screen.queryByText('Calendar')).toBeNull();
    });

    it('opens the calendar for Pro, unlocked', () => {
      useProStore.setState({ status: 'yes', lastKnown: true });
      render(<ScheduleScreen />);

      fireEvent.press(screen.getByText('Calendar'));

      expect(push).toHaveBeenCalledWith('/calendar');
      expect(screen.queryByText('lock-closed')).toBeNull();
    });
  });

  describe('period colours', () => {
    const coloured: DaySchedule[] = daysWithPeriods.map((d) =>
      d.dayOfWeek === 1 ? { ...d, periods: d.periods.map((p, i) => (i === 0 ? { ...p, colour: 'pink' as const } : p)) } : d,
    );

    it('shows a period’s colour in the day preview for a Pro user', () => {
      useProStore.setState({ status: 'yes' });
      useScheduleStore.setState({ days: coloured, isLoaded: true });

      render(<ScheduleScreen />);

      expect(screen.getAllByLabelText('Colour: Pink')).toHaveLength(1);
    });

    it('hides period colours from a free user', () => {
      useProStore.setState({ status: 'no' });
      useScheduleStore.setState({ days: coloured, isLoaded: true });

      render(<ScheduleScreen />);

      expect(screen.queryByLabelText('Colour: Pink')).toBeNull();
    });
  });
});
