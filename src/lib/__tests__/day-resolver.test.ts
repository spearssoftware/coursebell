import { resolveDay, type ResolveInput } from '../day-resolver';
import type { DaySchedule, Period } from '../../types';

function period(id: string, extra: Partial<Period> = {}): Period {
  return {
    id,
    label: id,
    startTime: '08:00',
    endTime: '08:50',
    sortOrder: 0,
    bellAtStart: true,
    bellAtEnd: true,
    bellBeforeEnd: false,
    ...extra,
  };
}

const mondayOwn = [period('monday-own')];
const days: DaySchedule[] = Array.from({ length: 7 }, (_, i) => ({
  dayOfWeek: i,
  periods: i === 1 ? mondayOwn : i === 2 ? [period('tuesday-own')] : [],
}));
const early = { id: 'dt-early', name: 'Early Release', periods: [period('early')] };
const assembly = { id: 'dt-assembly', name: 'Assembly', periods: [period('assembly')] };

// Monday 2027-03-01 and Tuesday 2027-03-02, local time.
const MONDAY = new Date(2027, 2, 1, 9, 0);
const TUESDAY = new Date(2027, 2, 2, 9, 0);

function input(overrides: Partial<ResolveInput> = {}): ResolveInput {
  return {
    days,
    dayTypes: [early, assembly],
    weekdayChoices: { 1: 'dt-early' },
    overrides: [
      { date: '2027-03-02', kind: 'no-school', label: 'Teacher Day', source: 'manual' },
    ],
    isPro: true,
    ...overrides,
  };
}

describe('resolveDay', () => {
  it('gives a free user the weekday’s own periods whatever Pro data is stored (AC 1)', () => {
    const free = input({
      isPro: false,
      overrides: [
        { date: '2027-03-01', kind: 'day-type', dayTypeId: 'dt-assembly', source: 'manual' },
        { date: '2027-03-02', kind: 'no-school', source: 'holiday' },
      ],
    });

    expect(resolveDay(MONDAY, free)).toEqual({ periods: mondayOwn, kind: 'weekday' });
    expect(resolveDay(TUESDAY, free).periods.map((p) => p.id)).toEqual(['tuesday-own']);
  });

  it('strips per-period options for a free user, and only then', () => {
    const withOptions = [period('p', { soundOverride: 'chime', extraWarningMinutes: 5, colour: 'red' })];
    const stored = input({ days: [{ dayOfWeek: 1, periods: withOptions }], weekdayChoices: {} });

    const free = resolveDay(MONDAY, { ...stored, isPro: false }).periods[0];
    expect(free).not.toHaveProperty('soundOverride');
    expect(free).not.toHaveProperty('extraWarningMinutes');
    expect(free).not.toHaveProperty('colour');

    expect(resolveDay(MONDAY, stored).periods[0]).toMatchObject({ soundOverride: 'chime', extraWarningMinutes: 5, colour: 'red' });
  });

  it('keeps the same periods array when there is nothing to strip', () => {
    expect(resolveDay(MONDAY, input({ isPro: false })).periods).toBe(mondayOwn);
  });

  it('gives no periods on a no-school date, with its label (AC 2)', () => {
    expect(resolveDay(TUESDAY, input())).toEqual({ periods: [], kind: 'no-school', label: 'Teacher Day' });
  });

  it('gives a day-type override’s periods even when the weekday uses another day type (AC 3)', () => {
    const resolved = resolveDay(MONDAY, input({
      overrides: [{ date: '2027-03-01', kind: 'day-type', dayTypeId: 'dt-assembly', label: 'Pep rally', source: 'manual' }],
    }));

    expect(resolved).toEqual({ periods: assembly.periods, kind: 'day-type', name: 'Assembly', label: 'Pep rally' });
  });

  it('gives the weekday’s day type with no override, and its own periods otherwise (AC 4)', () => {
    expect(resolveDay(MONDAY, input())).toEqual({ periods: early.periods, kind: 'day-type', name: 'Early Release' });
    expect(resolveDay(MONDAY, input({ weekdayChoices: {} }))).toEqual({ periods: mondayOwn, kind: 'weekday' });
  });

  it('falls through when a choice or override names a deleted day type', () => {
    const resolved = resolveDay(MONDAY, input({
      weekdayChoices: { 1: 'gone' },
      overrides: [{ date: '2027-03-01', kind: 'day-type', dayTypeId: 'also-gone', source: 'manual' }],
    }));

    expect(resolved).toEqual({ periods: mondayOwn, kind: 'weekday' });
  });

  it('matches the override by local date, late in the evening', () => {
    const lateTuesday = new Date(2027, 2, 2, 23, 59);

    expect(resolveDay(lateTuesday, input()).kind).toBe('no-school');
  });

  it('gives a day type with no periods no bells', () => {
    const empty = { id: 'dt-empty', name: 'Empty', periods: [] };

    expect(resolveDay(MONDAY, input({ dayTypes: [empty], weekdayChoices: { 1: 'dt-empty' } })).periods).toEqual([]);
  });

  it('matches today’s weekday lookup for a v1.1.5-shaped schedule (AC 12)', () => {
    const legacy = { days, dayTypes: [], weekdayChoices: {}, overrides: [] };
    for (let i = 0; i < 7; i++) {
      const date = new Date(2027, 2, 7 + i); // Sunday 2027-03-07 to Saturday
      const expected = days.find((d) => d.dayOfWeek === date.getDay())!.periods;

      expect(resolveDay(date, { ...legacy, isPro: false }).periods).toBe(expected);
      expect(resolveDay(date, { ...legacy, isPro: true }).periods).toBe(expected);
    }
  });
});
