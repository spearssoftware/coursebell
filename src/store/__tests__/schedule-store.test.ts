import AsyncStorage from '@react-native-async-storage/async-storage';
import { dayTypeNameError, useScheduleStore } from '../schedule-store';
import { resolveDay } from '../../lib/day-resolver';
import { decodeSchedule, decodeShare, encodeSchedule, encodeShare } from '../../lib/qr-codec';
import { parseDateKey } from '../../lib/time-utils';
import type { DateOverride, Period, ScheduleSnapshot } from '../../types';

// A fixed fixture, so these tests survive the yearly regeneration of the real data.
jest.mock('../../../assets/holidays.json', () => require('../../lib/__fixtures__/holidays.json'));

const mockAsyncStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

const PERIOD_BASE = {
  startTime: '08:00',
  endTime: '08:50',
  bellAtStart: true,
  bellAtEnd: true,
  bellBeforeEnd: false,
} satisfies Partial<Omit<Period, 'id' | 'label' | 'sortOrder'>>;

function emptyWeek() {
  return Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i, periods: [] as Period[] }));
}

function getDay(dayOfWeek: number) {
  return useScheduleStore.getState().days.find((d) => d.dayOfWeek === dayOfWeek)!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAsyncStorage.clear();
  useScheduleStore.setState({ days: emptyWeek(), isLoaded: true, history: [] });
});

// ---------------------------------------------------------------------------
// addPeriod
// ---------------------------------------------------------------------------
describe('addPeriod', () => {
  it('adds a period to the correct day', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });

    expect(getDay(1).periods).toHaveLength(1);
    expect(getDay(1).periods[0].label).toBe('P1');
  });

  it('does not affect other days', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });

    expect(getDay(2).periods).toHaveLength(0);
  });

  it('assigns sequential sortOrders', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    await useScheduleStore.getState().addPeriod(1, { label: 'P2', ...PERIOD_BASE });

    expect(getDay(1).periods[0].sortOrder).toBe(0);
    expect(getDay(1).periods[1].sortOrder).toBe(1);
  });

  it('assigns an id', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });

    expect(getDay(1).periods[0].id).toBeTruthy();
  });

  it('creates a history snapshot before adding', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });

    const { history } = useScheduleStore.getState();
    expect(history).toHaveLength(1);
    expect(history[0].label).toBe('Before adding period');
  });

  it('persists days to AsyncStorage', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });

    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith('@classhop/days', expect.any(String));
  });
});

// ---------------------------------------------------------------------------
// updatePeriod
// ---------------------------------------------------------------------------
describe('updatePeriod', () => {
  beforeEach(async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    useScheduleStore.setState({ history: [] }); // reset snapshot from addPeriod
  });

  it('updates the specified field', async () => {
    const period = getDay(1).periods[0];
    await useScheduleStore.getState().updatePeriod(1, period.id, { label: 'Renamed' });

    expect(getDay(1).periods[0].label).toBe('Renamed');
  });

  it('does not change the period id or sortOrder', async () => {
    const period = getDay(1).periods[0];
    await useScheduleStore.getState().updatePeriod(1, period.id, { label: 'Renamed' });

    expect(getDay(1).periods[0].id).toBe(period.id);
    expect(getDay(1).periods[0].sortOrder).toBe(0);
  });

  it('stores a period’s Pro options and drops a cleared one from storage', async () => {
    const period = getDay(1).periods[0];
    await useScheduleStore.getState().updatePeriod(1, period.id, { soundOverride: 'whistle', extraWarningMinutes: 10, colour: 'blue' });
    await useScheduleStore.getState().updatePeriod(1, period.id, { soundOverride: undefined });

    const stored = JSON.parse(await AsyncStorage.getItem('@classhop/days') as string) as { periods: Period[] }[];
    const saved = stored.flatMap((d) => d.periods).find((p) => p.id === period.id)!;
    expect(saved).toMatchObject({ extraWarningMinutes: 10, colour: 'blue' });
    expect('soundOverride' in saved).toBe(false);
  });

  it('does NOT create a history snapshot', async () => {
    const period = getDay(1).periods[0];
    await useScheduleStore.getState().updatePeriod(1, period.id, { label: 'Renamed' });

    expect(useScheduleStore.getState().history).toHaveLength(0);
  });

  it('does not affect other periods', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P2', ...PERIOD_BASE });
    const p1 = getDay(1).periods[0];
    const p2 = getDay(1).periods[1];

    await useScheduleStore.getState().updatePeriod(1, p1.id, { label: 'Changed' });

    expect(getDay(1).periods[1].id).toBe(p2.id);
    expect(getDay(1).periods[1].label).toBe('P2');
  });
});

// ---------------------------------------------------------------------------
// deletePeriod
// ---------------------------------------------------------------------------
describe('deletePeriod', () => {
  beforeEach(async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    await useScheduleStore.getState().addPeriod(1, { label: 'P2', ...PERIOD_BASE });
    await useScheduleStore.getState().addPeriod(1, { label: 'P3', ...PERIOD_BASE });
    useScheduleStore.setState({ history: [] });
  });

  it('removes the correct period', async () => {
    const target = getDay(1).periods[1]; // P2
    await useScheduleStore.getState().deletePeriod(1, target.id);

    const remaining = getDay(1).periods.map((p) => p.label);
    expect(remaining).toEqual(['P1', 'P3']);
  });

  it('reindexes sortOrders after deletion', async () => {
    const target = getDay(1).periods[0]; // delete P1
    await useScheduleStore.getState().deletePeriod(1, target.id);

    expect(getDay(1).periods[0].sortOrder).toBe(0);
    expect(getDay(1).periods[1].sortOrder).toBe(1);
  });

  it('creates a history snapshot before deleting', async () => {
    const target = getDay(1).periods[0];
    await useScheduleStore.getState().deletePeriod(1, target.id);

    const { history } = useScheduleStore.getState();
    expect(history).toHaveLength(1);
    expect(history[0].label).toContain('Before deleting');
    expect(history[0].label).toContain('P1');
  });

  it('does not affect other days', async () => {
    await useScheduleStore.getState().addPeriod(2, { label: 'Tue', ...PERIOD_BASE });
    const target = getDay(1).periods[0];
    await useScheduleStore.getState().deletePeriod(1, target.id);

    expect(getDay(2).periods).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// copyDay
// ---------------------------------------------------------------------------
describe('copyDay', () => {
  beforeEach(async () => {
    await useScheduleStore.getState().addPeriod(1, {
      label: 'P1', startTime: '08:00', endTime: '08:50',
      bellAtStart: true, bellAtEnd: true, bellBeforeEnd: false,
    });
    await useScheduleStore.getState().addPeriod(1, {
      label: 'P2', startTime: '09:00', endTime: '09:50',
      bellAtStart: false, bellAtEnd: true, bellBeforeEnd: true,
    });
    useScheduleStore.setState({ history: [] });
  });

  it('copies all periods to the target day', async () => {
    await useScheduleStore.getState().copyDay(1, 2);

    expect(getDay(2).periods).toHaveLength(2);
    expect(getDay(2).periods[0].label).toBe('P1');
    expect(getDay(2).periods[1].label).toBe('P2');
  });

  it('preserves period data in the copy', async () => {
    await useScheduleStore.getState().copyDay(1, 2);

    expect(getDay(2).periods[0].startTime).toBe('08:00');
    expect(getDay(2).periods[1].bellBeforeEnd).toBe(true);
  });

  it('gives copies new unique IDs', async () => {
    const sourceIds = getDay(1).periods.map((p) => p.id);
    await useScheduleStore.getState().copyDay(1, 2);

    const copyIds = getDay(2).periods.map((p) => p.id);
    expect(copyIds[0]).not.toBe(sourceIds[0]);
    expect(copyIds[1]).not.toBe(sourceIds[1]);
  });

  it('does not modify the source day', async () => {
    await useScheduleStore.getState().copyDay(1, 2);

    expect(getDay(1).periods).toHaveLength(2);
  });

  it('overwrites existing periods on target day', async () => {
    await useScheduleStore.getState().addPeriod(2, { label: 'Old', ...PERIOD_BASE });
    await useScheduleStore.getState().copyDay(1, 2);

    const labels = getDay(2).periods.map((p) => p.label);
    expect(labels).not.toContain('Old');
    expect(labels).toContain('P1');
  });

  it('creates a history snapshot before copying', async () => {
    await useScheduleStore.getState().copyDay(1, 2);

    const { history } = useScheduleStore.getState();
    expect(history).toHaveLength(1);
    expect(history[0].label).toContain('Before copying');
  });
});

// ---------------------------------------------------------------------------
// restoreSnapshot
// ---------------------------------------------------------------------------
describe('restoreSnapshot', () => {
  it('restores days to the snapshot state', async () => {
    // Snapshot is taken before the first add (empty week)
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    const emptySnapshotId = useScheduleStore.getState().history[0].id;

    // Add another period to dirty the state
    await useScheduleStore.getState().addPeriod(1, { label: 'P2', ...PERIOD_BASE });

    await useScheduleStore.getState().restoreSnapshot(emptySnapshotId);

    expect(getDay(1).periods).toHaveLength(0);
  });

  it('saves current state to history before restoring', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    const snapshotId = useScheduleStore.getState().history[0].id;
    const historyCountBefore = useScheduleStore.getState().history.length;

    await useScheduleStore.getState().restoreSnapshot(snapshotId);

    expect(useScheduleStore.getState().history.length).toBeGreaterThan(historyCountBefore);
  });

  it('does nothing for an unknown snapshot id', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'P1', ...PERIOD_BASE });
    const periodsBefore = getDay(1).periods;

    await useScheduleStore.getState().restoreSnapshot('nonexistent-id');

    expect(getDay(1).periods).toEqual(periodsBefore);
  });
});

// ---------------------------------------------------------------------------
// importSchedule
// ---------------------------------------------------------------------------
describe('importSchedule', () => {
  it('replaces current schedule with imported days', async () => {
    await useScheduleStore.getState().addPeriod(1, { label: 'Old', ...PERIOD_BASE });

    const importedDays = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      periods: i === 3
        ? [{ id: 'imported-1', label: 'Imported', sortOrder: 0, ...PERIOD_BASE }]
        : [] as Period[],
    }));
    await useScheduleStore.getState().importSchedule(importedDays);

    expect(getDay(1).periods).toHaveLength(0);
    expect(getDay(3).periods[0].label).toBe('Imported');
  });

  it('creates a history snapshot before importing', async () => {
    useScheduleStore.setState({ history: [] });
    await useScheduleStore.getState().importSchedule(emptyWeek());

    const { history } = useScheduleStore.getState();
    expect(history).toHaveLength(1);
    expect(history[0].label).toBe('Before importing schedule');
  });
});

// ---------------------------------------------------------------------------
// Pro: day types, weekday choices, overrides
// ---------------------------------------------------------------------------
describe('Pro schedule data', () => {
  beforeEach(() => {
    useScheduleStore.setState({ dayTypes: [], weekdayChoices: {}, overrides: [] });
  });

  async function addEarlyRelease() {
    const id = (await useScheduleStore.getState().addDayType('Early Release'))!;
    await useScheduleStore.getState().addDayTypePeriod(id, { label: 'E1', ...PERIOD_BASE });
    return id;
  }

  it('leaves a v1.1.5 @classhop/days value untouched when loading (AC 12)', async () => {
    const legacy = JSON.stringify([{ dayOfWeek: 1, periods: [{ id: 'x', label: 'P1', sortOrder: 0, ...PERIOD_BASE }] }]);
    await mockAsyncStorage.setItem('@classhop/days', legacy);
    jest.clearAllMocks();

    await useScheduleStore.getState().loadData();

    expect(await mockAsyncStorage.getItem('@classhop/days')).toBe(legacy);
    expect(mockAsyncStorage.setItem).not.toHaveBeenCalled();
    expect(useScheduleStore.getState()).toMatchObject({ dayTypes: [], weekdayChoices: {}, overrides: [] });
    expect(useScheduleStore.getState().days).toEqual(JSON.parse(legacy));
  });

  it('loads day types, choices and overrides from their own keys', async () => {
    await mockAsyncStorage.setItem('@classhop/day-types', JSON.stringify([{ id: 'a', name: 'A Day', periods: [] }]));
    await mockAsyncStorage.setItem('@classhop/weekday-choices', JSON.stringify({ 1: 'a' }));
    await mockAsyncStorage.setItem('@classhop/date-overrides', JSON.stringify([{ date: '2027-01-01', kind: 'no-school', source: 'holiday' }]));

    await useScheduleStore.getState().loadData();

    expect(useScheduleStore.getState().dayTypes).toEqual([{ id: 'a', name: 'A Day', periods: [] }]);
    expect(useScheduleStore.getState().weekdayChoices).toEqual({ 1: 'a' });
    expect(useScheduleStore.getState().overrides).toHaveLength(1);
  });

  it('keeps the weekday schedule when a Pro key cannot be read or parsed', async () => {
    const week = [{ dayOfWeek: 1, periods: [{ id: 'x', label: 'P1', sortOrder: 0, ...PERIOD_BASE }] }];
    await mockAsyncStorage.setItem('@classhop/days', JSON.stringify(week));
    await mockAsyncStorage.setItem('@classhop/day-types', '{not json');
    const realGet = mockAsyncStorage.getItem.getMockImplementation()!;
    mockAsyncStorage.getItem.mockImplementation((key: string) =>
      key === '@classhop/date-overrides' ? Promise.reject(new Error('disk')) : realGet(key));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await useScheduleStore.getState().loadData();

      expect(useScheduleStore.getState()).toMatchObject({ days: week, dayTypes: [], overrides: [], isLoaded: true });
    } finally {
      mockAsyncStorage.getItem.mockImplementation(realGet);
      warn.mockRestore();
    }
  });

  it('ignores a Pro key that holds valid JSON of the wrong shape', async () => {
    await mockAsyncStorage.setItem('@classhop/day-types', 'null');
    await mockAsyncStorage.setItem('@classhop/weekday-choices', '[1]');
    await mockAsyncStorage.setItem('@classhop/date-overrides', '{}');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await useScheduleStore.getState().loadData();
      expect(useScheduleStore.getState()).toMatchObject({ dayTypes: [], weekdayChoices: {}, overrides: [] });

      const good = { id: 'dt-a', name: 'A', periods: [] };
      const override = { date: '2027-01-01', kind: 'no-school', source: 'manual' };
      await mockAsyncStorage.setItem('@classhop/day-types', JSON.stringify([good, null, { id: 'dt-b', periods: [] }]));
      await mockAsyncStorage.setItem('@classhop/date-overrides', JSON.stringify([{ date: '2027-01-02' }, override]));
      await useScheduleStore.getState().loadData();
      expect(useScheduleStore.getState()).toMatchObject({ dayTypes: [good], overrides: [override] });
    } finally {
      warn.mockRestore();
    }
  });

  it('rejects empty and duplicate day type names, ignoring case and spaces', async () => {
    await useScheduleStore.getState().addDayType('Early Release');

    expect(await useScheduleStore.getState().addDayType('  ')).toBeNull();
    expect(await useScheduleStore.getState().addDayType('  early release ')).toBeNull();
    expect(useScheduleStore.getState().dayTypes).toHaveLength(1);
    expect(dayTypeNameError(' EARLY RELEASE', useScheduleStore.getState().dayTypes)).toBe('A day type with that name already exists.');
  });

  it('renames a day type, allowing a change of case of its own name', async () => {
    const id = (await useScheduleStore.getState().addDayType('Assembly'))!;
    await useScheduleStore.getState().addDayType('Exam');

    expect(await useScheduleStore.getState().renameDayType(id, 'exam')).toBe(false);
    expect(await useScheduleStore.getState().renameDayType(id, ' ASSEMBLY ')).toBe(true);
    expect(useScheduleStore.getState().dayTypes[0].name).toBe('ASSEMBLY');
  });

  it('adds, edits and deletes day type periods, snapshotting adds and deletes', async () => {
    const id = await addEarlyRelease();
    const periodId = useScheduleStore.getState().dayTypes[0].periods[0].id;
    await useScheduleStore.getState().updateDayTypePeriod(id, periodId, { label: 'Renamed' });
    await useScheduleStore.getState().addDayTypePeriod(id, { label: 'E2', ...PERIOD_BASE });
    await useScheduleStore.getState().deleteDayTypePeriod(id, periodId);

    const { dayTypes, history } = useScheduleStore.getState();
    expect(dayTypes[0].periods.map((p) => [p.label, p.sortOrder])).toEqual([['E2', 0]]);
    expect(history.map((h) => h.label)).toEqual([
      'Before deleting Renamed from Early Release',
      'Before adding period to Early Release',
      'Before adding period to Early Release',
    ]);
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith('@classhop/day-types', expect.any(String));
  });

  it('deleting a day type in use reverts its weekdays and deletes its overrides (AC 6)', async () => {
    const id = await addEarlyRelease();
    const other = (await useScheduleStore.getState().addDayType('Assembly'))!;
    await useScheduleStore.getState().setWeekdayChoice(1, id);
    await useScheduleStore.getState().setWeekdayChoice(3, id);
    await useScheduleStore.getState().setWeekdayChoice(5, other);
    useScheduleStore.setState({
      overrides: [
        { date: '2027-01-04', kind: 'day-type', dayTypeId: id, source: 'manual' },
        { date: '2027-01-05', kind: 'day-type', dayTypeId: id, source: 'manual' },
        { date: '2027-01-06', kind: 'day-type', dayTypeId: id, label: 'Exam', source: 'manual' },
        { date: '2027-01-07', kind: 'day-type', dayTypeId: other, source: 'manual' },
        { date: '2027-01-08', kind: 'no-school', source: 'holiday' },
      ],
    });

    await useScheduleStore.getState().deleteDayType(id);

    const state = useScheduleStore.getState();
    expect(state.dayTypes.map((t) => t.id)).toEqual([other]);
    expect(state.weekdayChoices).toEqual({ 5: other });
    expect(state.overrides.map((o) => o.date)).toEqual(['2027-01-07', '2027-01-08']);
    expect(state.history[0].label).toBe('Before deleting Early Release');
    expect(JSON.parse((await mockAsyncStorage.getItem('@classhop/date-overrides'))!)).toHaveLength(2);
  });

  it('copyDay into a weekday that uses a day type sets it back to its own periods (AC 18)', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().addPeriod(2, { label: 'Tue', ...PERIOD_BASE });
    await useScheduleStore.getState().setWeekdayChoice(1, id);
    await useScheduleStore.getState().setWeekdayChoice(4, id);

    await useScheduleStore.getState().copyDay(2, 1);

    expect(useScheduleStore.getState().weekdayChoices).toEqual({ 4: id });
    expect(getDay(1).periods.map((p) => p.label)).toEqual(['Tue']);
    expect(useScheduleStore.getState().dayTypes).toHaveLength(1);
    const monday = resolveDay(parseDateKey('2027-01-11'), { ...useScheduleStore.getState(), isPro: true });
    expect(monday.periods.map((p) => p.label)).toEqual(['Tue']);
  });

  it('does nothing, and takes no snapshot, when the copy source is missing', async () => {
    jest.clearAllMocks();

    await useScheduleStore.getState().copyInto({ kind: 'weekday', dayOfWeek: 1 }, { kind: 'day-type', id: 'gone' });

    expect(useScheduleStore.getState().history).toEqual([]);
    expect(mockAsyncStorage.setItem).not.toHaveBeenCalledWith('@classhop/schedule-history', expect.any(String));
  });

  it('writes the weekday and its choice in one storage call', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().setWeekdayChoice(1, id);
    jest.clearAllMocks();

    await useScheduleStore.getState().copyInto({ kind: 'weekday', dayOfWeek: 1 }, { kind: 'day-type', id });

    expect(mockAsyncStorage.multiSet).toHaveBeenCalledWith([
      ['@classhop/days', expect.any(String)],
      ['@classhop/weekday-choices', '{}'],
    ]);
    expect(mockAsyncStorage.setItem).not.toHaveBeenCalledWith('@classhop/days', expect.any(String));
  });

  it('importing a schedule sets every weekday back to its own periods and keeps Pro data (AC 18)', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().setWeekdayChoice(1, id);
    const override: DateOverride = { date: '2027-01-04', kind: 'no-school', source: 'manual' };
    useScheduleStore.setState({ overrides: [override] });

    const code = encodeSchedule([{ dayOfWeek: 1, periods: [{ id: 'i', label: 'Imported', sortOrder: 0, ...PERIOD_BASE }] }], 2);
    expect(code.startsWith('2|')).toBe(true);
    await useScheduleStore.getState().importSchedule(decodeSchedule(code)!.days);

    const state = useScheduleStore.getState();
    expect(state.weekdayChoices).toEqual({});
    expect(state.dayTypes).toHaveLength(1);
    expect(state.overrides).toEqual([override]);
    expect(getDay(1).periods[0].label).toBe('Imported');
    expect(resolveDay(parseDateKey('2027-01-11'), { ...state, isPro: true }).periods.map((p) => p.label)).toEqual(['Imported']);
  });

  it('copies between weekdays and day types in both directions', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().addPeriod(2, { label: 'Tue', ...PERIOD_BASE });

    await useScheduleStore.getState().copyInto({ kind: 'weekday', dayOfWeek: 3 }, { kind: 'day-type', id });
    await useScheduleStore.getState().copyInto({ kind: 'day-type', id }, { kind: 'weekday', dayOfWeek: 2 });

    expect(getDay(3).periods.map((p) => p.label)).toEqual(['E1']);
    expect(useScheduleStore.getState().dayTypes[0].periods.map((p) => p.label)).toEqual(['Tue']);
    expect(useScheduleStore.getState().dayTypes[0].periods[0].id).not.toBe(getDay(2).periods[0].id);
    expect(useScheduleStore.getState().history[0].label).toBe('Before copying Tue to Early Release');
  });

  it('a snapshot with day types and overrides restores them (AC 15)', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().setWeekdayChoice(2, id);
    const override: DateOverride = { date: '2027-01-04', kind: 'day-type', dayTypeId: id, source: 'manual' };
    useScheduleStore.setState({ overrides: [override] });
    await useScheduleStore.getState().deleteDayType(id);
    const snapshotId = useScheduleStore.getState().history[0].id;

    await useScheduleStore.getState().restoreSnapshot(snapshotId);

    const state = useScheduleStore.getState();
    expect(state.dayTypes.map((t) => t.name)).toEqual(['Early Release']);
    expect(state.weekdayChoices).toEqual({ 2: id });
    expect(state.overrides).toEqual([override]);
  });

  it('a v1.1.5-shaped snapshot restores days, clears every choice and keeps Pro data (AC 15)', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().setWeekdayChoice(1, id);
    const override: DateOverride = { date: '2027-01-04', kind: 'no-school', source: 'manual' };
    const legacy: ScheduleSnapshot = {
      id: 'legacy',
      timestamp: 0,
      label: 'Before adding period',
      days: [{ dayOfWeek: 1, periods: [{ id: 'old', label: 'Old', sortOrder: 0, ...PERIOD_BASE }] }],
    };
    useScheduleStore.setState({ overrides: [override], history: [legacy] });

    await useScheduleStore.getState().restoreSnapshot('legacy');

    const state = useScheduleStore.getState();
    expect(state.days).toEqual(legacy.days);
    expect(state.weekdayChoices).toEqual({});
    expect(state.dayTypes.map((t) => t.name)).toEqual(['Early Release']);
    expect(state.overrides).toEqual([override]);
  });

  it('snapshots capture day types, choices and overrides', async () => {
    const id = await addEarlyRelease();
    await useScheduleStore.getState().setWeekdayChoice(1, id);

    await useScheduleStore.getState().addPeriod(2, { label: 'Tue', ...PERIOD_BASE });

    expect(useScheduleStore.getState().history[0].pro).toEqual({
      dayTypes: useScheduleStore.getState().dayTypes,
      weekdayChoices: { 1: id },
      overrides: [],
    });
  });
});

// ---------------------------------------------------------------------------
// Calendar: date overrides and holidays
// ---------------------------------------------------------------------------
describe('date overrides', () => {
  const noSchool = { kind: 'no-school' as const };

  beforeEach(async () => {
    // Load from (empty) storage, as the app does, so the last saved dates are known.
    await mockAsyncStorage.removeItem('@classhop/date-overrides');
    await useScheduleStore.getState().loadData();
    useScheduleStore.setState({ dayTypes: [], weekdayChoices: {}, overrides: [], history: [] });
  });

  it('adds one entry per date in a range, in date order, with one snapshot', async () => {
    await useScheduleStore.getState().addOverrides(['2027-04-07', '2027-04-05', '2027-04-06'], { ...noSchool, label: ' Spring Break ' });

    const { overrides, history } = useScheduleStore.getState();
    expect(overrides).toEqual(['2027-04-05', '2027-04-06', '2027-04-07'].map((date) => ({
      date, kind: 'no-school', label: 'Spring Break', source: 'manual',
    })));
    expect(history.map((h) => h.label)).toEqual(['Before adding 3 dates']);
    expect(JSON.parse((await mockAsyncStorage.getItem('@classhop/date-overrides'))!)).toEqual(overrides);
  });

  it('takes no snapshot when an add or edit changes nothing, and stores a repeated date once', async () => {
    await useScheduleStore.getState().addOverrides(['2027-05-01', '2027-05-01'], { ...noSchool, label: 'May Day' });
    expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-05-01']);

    await useScheduleStore.getState().addOverrides(['2027-05-01'], { ...noSchool, label: ' May Day ' });
    await useScheduleStore.getState().updateOverride('2027-05-01', { ...noSchool, label: 'May Day' });

    expect(useScheduleStore.getState().history).toHaveLength(1);
  });

  it('replaces an imported holiday with a hand-made entry (AC 5)', async () => {
    await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'));

    await useScheduleStore.getState().addOverrides(['2027-11-25'], { kind: 'day-type', dayTypeId: 'dt', label: '' });

    const onDate = useScheduleStore.getState().overrides.filter((o) => o.date === '2027-11-25');
    expect(onDate).toEqual([{ date: '2027-11-25', kind: 'day-type', dayTypeId: 'dt', source: 'manual' }]);
  });

  it('leaves a hand-made entry alone on import and reports it skipped (AC 5)', async () => {
    await useScheduleStore.getState().addOverrides(['2027-11-25'], { ...noSchool, label: 'Staff day' });

    const result = await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'));

    expect(result.skipped).toBe(1);
    expect(useScheduleStore.getState().overrides.find((o) => o.date === '2027-11-25')).toMatchObject({ label: 'Staff day', source: 'manual' });
  });

  it('imports twelve months of US holidays, then skips every date on a second run (AC 21)', async () => {
    const today = parseDateKey('2027-01-01');

    const first = await useScheduleStore.getState().importHolidays('US', today);

    const { overrides } = useScheduleStore.getState();
    expect(overrides).toContainEqual({ date: '2027-11-25', kind: 'no-school', label: 'Thanksgiving Day', source: 'holiday' });
    expect(overrides.map((o) => o.date)).toEqual(['2027-01-01', '2027-01-18', '2027-07-05', '2027-11-25', '2027-12-24']);
    expect(first).toEqual({ added: 5, skipped: 0 });

    const second = await useScheduleStore.getState().importHolidays('US', today);

    expect(second).toEqual({ added: 0, skipped: overrides.length });
    expect(useScheduleStore.getState().overrides).toEqual(overrides);
    expect(useScheduleStore.getState().history).toHaveLength(1);
  });

  it('stops where the bundled data ends and says so', async () => {
    const result = await useScheduleStore.getState().importHolidays('US', parseDateKey('2029-06-01'));

    expect(result).toEqual({ added: 2, skipped: 0, dataEnds: '2029-12-31' });
  });

  it('uses a country’s own end date when its data stops early', async () => {
    const result = await useScheduleStore.getState().importHolidays('LK', parseDateKey('2027-06-01'));

    expect(result).toEqual({ added: 1, skipped: 0, dataEnds: '2027-12-31' });
    expect(await useScheduleStore.getState().importHolidays('LK', parseDateKey('2028-01-01'))).toEqual({
      added: 0, skipped: 0, dataEnds: '2027-12-31',
    });
  });

  it('keeps a date added while imported holidays are being removed', async () => {
    await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'));

    // The add starts first, so the removal's snapshot await lets the add finish in between.
    await Promise.all([
      useScheduleStore.getState().addOverrides(['2027-03-03'], noSchool),
      useScheduleStore.getState().removeImportedHolidays(),
    ]);

    expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-03-03']);
  });

  it('puts the old dates back when saving fails, so a retry can add them', async () => {
    const realSet = mockAsyncStorage.setItem.getMockImplementation()!;
    mockAsyncStorage.setItem.mockImplementation((key, value) =>
      key === '@classhop/date-overrides' ? Promise.reject(new Error('disk full')) : realSet(key, value),
    );
    try {
      await expect(useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'))).rejects.toThrow('disk full');
      expect(useScheduleStore.getState().overrides).toEqual([]);
    } finally {
      mockAsyncStorage.setItem.mockImplementation(realSet);
    }

    expect(await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'))).toMatchObject({ added: 5 });
  });

  describe('when saves overlap and fail', () => {
    let realSet: (key: string, value: string) => Promise<void>;
    const saves: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
    const flush = () => new Promise((r) => setImmediate(r));

    beforeEach(() => {
      saves.length = 0;
      realSet = mockAsyncStorage.setItem.getMockImplementation()!;
      mockAsyncStorage.setItem.mockImplementation((key, value) =>
        key === '@classhop/date-overrides'
          ? new Promise<void>((resolve, reject) => saves.push({ resolve: () => realSet(key, value).then(resolve), reject }))
          : realSet(key, value),
      );
    });
    afterEach(() => mockAsyncStorage.setItem.mockImplementation(realSet));

    it('keeps a newer change that saved when an older one fails', async () => {
      const a = useScheduleStore.getState().addOverrides(['2027-04-01'], noSchool);
      await flush();
      const b = useScheduleStore.getState().addOverrides(['2027-04-02'], noSchool);
      await flush();

      saves[0].reject(new Error('disk full'));
      await expect(a).rejects.toThrow('disk full');
      expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-04-01', '2027-04-02']);

      saves[1].resolve();
      await b;
      expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-04-01', '2027-04-02']);
    });

    it('goes back to the dates from the last save that worked', async () => {
      const a = useScheduleStore.getState().addOverrides(['2027-04-01'], noSchool);
      await flush();
      saves[0].resolve();
      await a;
      const b = useScheduleStore.getState().addOverrides(['2027-04-02'], noSchool);
      await flush();
      saves[1].reject(new Error('disk full'));
      await expect(b).rejects.toThrow();

      expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-04-01']);
    });

    it('goes back to the last saved dates when both fail', async () => {
      const a = useScheduleStore.getState().addOverrides(['2027-04-01'], noSchool);
      await flush();
      const b = useScheduleStore.getState().addOverrides(['2027-04-02'], noSchool);
      await flush();

      saves[0].reject(new Error('disk full'));
      await expect(a).rejects.toThrow();
      saves[1].reject(new Error('disk full'));
      await expect(b).rejects.toThrow();

      expect(useScheduleStore.getState().overrides).toEqual([]);
    });
  });

  it('adds each date once when two imports overlap', async () => {
    const today = parseDateKey('2027-01-01');

    const results = await Promise.all([
      useScheduleStore.getState().importHolidays('US', today),
      useScheduleStore.getState().importHolidays('US', today),
    ]);

    const dates = useScheduleStore.getState().overrides.map((o) => o.date);
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates).toHaveLength(5);
    expect(results.map((r) => r.added).sort()).toEqual([0, 5]);
  });

  it('turns an edited holiday into a hand-made entry', async () => {
    await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'));

    await useScheduleStore.getState().updateOverride('2027-11-25', { ...noSchool, label: 'Thanksgiving' });

    expect(useScheduleStore.getState().overrides.find((o) => o.date === '2027-11-25')).toEqual({
      date: '2027-11-25', kind: 'no-school', label: 'Thanksgiving', source: 'manual',
    });
  });

  it('removes only entries still marked as imported, with one snapshot', async () => {
    await useScheduleStore.getState().addOverrides(['2027-03-03'], noSchool);
    await useScheduleStore.getState().importHolidays('US', parseDateKey('2027-01-01'));
    await useScheduleStore.getState().updateOverride('2027-11-25', noSchool);
    const before = useScheduleStore.getState().history.length;

    const removed = await useScheduleStore.getState().removeImportedHolidays();

    expect(removed).toBe(4);
    expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-03-03', '2027-11-25']);
    expect(useScheduleStore.getState().history).toHaveLength(before + 1);
  });

  it('deletes one date, and undo brings it back', async () => {
    await useScheduleStore.getState().addOverrides(['2027-03-03', '2027-03-04'], noSchool);

    await useScheduleStore.getState().deleteOverride('2027-03-03');
    expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-03-04']);

    await useScheduleStore.getState().restoreSnapshot(useScheduleStore.getState().history[0].id);
    expect(useScheduleStore.getState().overrides.map((o) => o.date)).toEqual(['2027-03-03', '2027-03-04']);
  });
});

// ---------------------------------------------------------------------------
// Sharing: importShared
// ---------------------------------------------------------------------------
describe('importShared', () => {
  const p = (label: string): Period => ({
    id: `p-${label}`, label, startTime: '08:00', endTime: '08:50', sortOrder: 0,
    bellAtStart: true, bellAtEnd: false, bellBeforeEnd: false,
  });
  const mine = {
    dayTypes: [
      { id: 'old-exam', name: 'Exam Day', periods: [p('Old exam')] },
      { id: 'old-gone', name: 'Assembly', periods: [] },
    ],
    weekdayChoices: { 3: 'old-exam' } as const,
    overrides: [
      { date: '2027-01-18', kind: 'no-school' as const, label: 'MLK', source: 'holiday' as const },
      { date: '2027-02-01', kind: 'day-type' as const, dayTypeId: 'old-exam', source: 'manual' as const },
      { date: '2027-02-02', kind: 'day-type' as const, dayTypeId: 'old-gone', source: 'manual' as const },
    ],
  };
  const shared = () =>
    decodeShare(
      encodeShare(
        {
          days: [{ dayOfWeek: 1, periods: [{ ...p('Mon'), colour: 'blue' as const }] }],
          dayTypes: [{ id: 'x', name: ' exam day ', periods: [p('New exam')] }],
          weekdayChoices: { 2: 'x' },
          overrides: [{ date: '2027-05-05', kind: 'day-type', dayTypeId: 'x', source: 'manual' }],
          warningMinutes: 4,
        },
        { isPro: true, includeOverrides: true },
      )!,
    )!;

  beforeEach(() => {
    useScheduleStore.setState({ days: emptyWeek(), ...mine, history: [] });
  });

  it('imports version 2 as the week only, keeping day types and dates', async () => {
    const decoded = decodeShare(encodeSchedule([{ dayOfWeek: 2, periods: [p('Tue')] }], 5))!;

    await useScheduleStore.getState().importShared(decoded, { isPro: true, source: 'link' });

    const state = useScheduleStore.getState();
    expect(state.days[2].periods.map((x) => x.label)).toEqual(['Tue']);
    expect(state.weekdayChoices).toEqual({});
    expect(state.dayTypes).toEqual(mine.dayTypes);
    expect(state.overrides).toEqual(mine.overrides);
  });

  it('gives a free user the flattened week from version 3, keeping their stored Pro data', async () => {
    await useScheduleStore.getState().importShared(shared(), { isPro: false, source: 'qr' });

    const state = useScheduleStore.getState();
    expect(state.days.map((d) => d.periods.map((x) => x.label))).toEqual([[], ['Mon'], ['New exam'], [], [], [], []]);
    expect(state.days[1].periods[0]).not.toHaveProperty('colour');
    expect(state.dayTypes).toEqual(mine.dayTypes);
    expect(state.overrides).toEqual(mine.overrides);
    expect(state.history).toHaveLength(1);
  });

  it('replaces everything for Pro from a link', async () => {
    const decoded = shared();

    await useScheduleStore.getState().importShared(decoded, { isPro: true, source: 'link' });

    const state = useScheduleStore.getState();
    expect(state.days[1].periods[0]).toMatchObject({ label: 'Mon', colour: 'blue' });
    expect(state.dayTypes).toEqual(decoded.dayTypes);
    expect(state.weekdayChoices).toEqual({ 2: decoded.dayTypes[0].id });
    expect(state.overrides).toEqual([{ date: '2027-05-05', kind: 'day-type', dayTypeId: decoded.dayTypes[0].id, source: 'manual' }]);
    expect(state.history).toHaveLength(1);
    expect(JSON.parse((await mockAsyncStorage.getItem('@classhop/date-overrides'))!)).toEqual(state.overrides);
  });

  it.each([
    ['a Pro version 3 import', true],
    ['a free import', false],
  ])('puts everything back when %s cannot be saved', async (_name, isPro) => {
    const before = useScheduleStore.getState();
    mockAsyncStorage.multiSet.mockRejectedValueOnce(new Error('disk full'));

    await expect(useScheduleStore.getState().importShared(shared(), { isPro, source: 'link' })).rejects.toThrow('disk full');

    const after = useScheduleStore.getState();
    expect(after.days).toBe(before.days);
    expect(after.dayTypes).toBe(before.dayTypes);
    expect(after.weekdayChoices).toBe(before.weekdayChoices);
    expect(after.overrides).toBe(before.overrides);
  });

  it('keeps a change made while a failed import was saving', async () => {
    let fail: (e: Error) => void = () => {};
    mockAsyncStorage.multiSet.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    const pending = useScheduleStore.getState().importShared(shared(), { isPro: true, source: 'link' });
    await new Promise((r) => setImmediate(r));
    const newer = useScheduleStore.getState().days.map((d) => ({ ...d }));
    useScheduleStore.setState({ days: newer });

    fail(new Error('disk full'));
    await expect(pending).rejects.toThrow('disk full');

    expect(useScheduleStore.getState().days).toBe(newer);
  });

  it('keeps the importer’s dates from a QR code, re-pointed to imported day types by name', async () => {
    const decoded = shared();

    await useScheduleStore.getState().importShared(decoded, { isPro: true, source: 'qr' });

    const state = useScheduleStore.getState();
    expect(state.dayTypes).toEqual(decoded.dayTypes);
    expect(state.overrides).toEqual([
      mine.overrides[0],
      { ...mine.overrides[1], dayTypeId: decoded.dayTypes[0].id },
    ]);
    expect(resolveDay(parseDateKey('2027-02-01'), { ...state, isPro: true })).toMatchObject({ kind: 'day-type', name: 'exam day' });
  });
});
