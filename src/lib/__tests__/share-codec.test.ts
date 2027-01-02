jest.mock('../id');

import { decodeShare, encodeSchedule, encodeShare, flattenForFree } from '../qr-codec';
import type { ShareState } from '../qr-codec';
import { fromBase64Utf8, toBase64Utf8, utf8Length } from '../base64';
import { nothingForFreeUser } from '../share-import';
import { resetIdCounter } from '../__mocks__/id';
import type { DaySchedule, Period } from '../../types';

beforeEach(() => resetIdCounter());

const period = (label: string, start: string, end: string, extra: Partial<Period> = {}): Period => ({
  id: `id-${label}`, label, startTime: start, endTime: end, sortOrder: 0,
  bellAtStart: true, bellAtEnd: false, bellBeforeEnd: true, ...extra,
});
const week = (byDay: Record<number, Period[]>): DaySchedule[] =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, periods: byDay[dayOfWeek] ?? [] }));

const proState = (): ShareState => ({
  days: week({ 1: [period('Period 1', '08:00', '08:50', { colour: 'blue', soundOverride: 'chime', extraWarningMinutes: 5 })], 3: [period('Math', '09:00', '09:45')] }),
  dayTypes: [
    { id: 'dt-a', name: 'A|B; Day: 1', periods: [period('Early, short', '08:00', '08:30')] },
    { id: 'dt-b', name: 'Exam', periods: [] },
  ],
  weekdayChoices: { 2: 'dt-a', 4: 'dt-missing' },
  overrides: [
    { date: '2027-01-18', kind: 'no-school', label: 'Martin Luther King, Jr. Day', source: 'holiday' },
    { date: '2027-03-01', kind: 'day-type', dayTypeId: 'dt-b', source: 'manual' },
    { date: '2027-03-02', kind: 'day-type', dayTypeId: 'dt-missing', source: 'manual' },
  ],
  warningMinutes: 3,
});

const strip = (periods: Period[]) => periods.map(({ id: _id, ...p }) => p);

describe('encodeShare', () => {
  it('round-trips a period’s Pro sound override', () => {
    const days = week({ 1: [period('Period 1', '08:00', '08:50', { soundOverride: 'church_bell' })] });
    const state = { days, dayTypes: [], weekdayChoices: {}, overrides: [], warningMinutes: 2 };
    const decoded = decodeShare(encodeShare(state, { isPro: true, includeOverrides: false })!)!;
    expect(decoded.days.find((d) => d.dayOfWeek === 1)?.periods[0].soundOverride).toBe('church_bell');
  });

  it('sends a free user the exact v1.1.1 string, Pro data or not (AC 16)', () => {
    const state = proState();
    expect(encodeShare(state, { isPro: false, includeOverrides: true })).toBe(encodeSchedule(state.days, 3));
  });

  it('sends version 2 for a Pro user with nothing Pro (AC 16)', () => {
    const days = week({ 1: [period('Period 1', '08:00', '08:50')] });
    const state = { days, dayTypes: [], weekdayChoices: {}, overrides: [], warningMinutes: 2 };
    const encoded = encodeShare(state, { isPro: true, includeOverrides: true });
    expect(encoded).toBe(encodeSchedule(days, 2));
    expect(encoded!.startsWith('2|')).toBe(true);
  });

  it('leaves dates out of the QR string and puts them in the link (AC 17)', () => {
    const qr = decodeShare(encodeShare(proState(), { isPro: true, includeOverrides: false })!)!;
    const link = decodeShare(encodeShare(proState(), { isPro: true, includeOverrides: true })!)!;
    expect(qr.version).toBe(3);
    expect(qr.overrides).toEqual([]);
    expect(link.overrides.map((o) => o.date)).toEqual(['2027-01-18', '2027-03-01']);
  });

  it('sends version 2 by QR when dates are a Pro user’s only Pro content', () => {
    const days = week({ 1: [period('Period 1', '08:00', '08:50')] });
    const state = { ...proState(), days, dayTypes: [], weekdayChoices: {} };
    expect(encodeShare(state, { isPro: true, includeOverrides: false })).toBe(encodeSchedule(days, 3));
    expect(encodeShare(state, { isPro: true, includeOverrides: true })!.startsWith('3|')).toBe(true);
  });

  it('has nothing to share without periods or Pro content, but shares day types alone', () => {
    const empty = { days: week({}), dayTypes: [], weekdayChoices: {}, overrides: [], warningMinutes: 2 };
    expect(encodeShare(empty, { isPro: true, includeOverrides: true })).toBeNull();
    const typesOnly = { ...empty, dayTypes: [{ id: 'x', name: 'Exam', periods: [period('P', '08:00', '09:00')] }] };
    expect(encodeShare(typesOnly, { isPro: true, includeOverrides: false })!.startsWith('3|')).toBe(true);
    expect(encodeShare(typesOnly, { isPro: false, includeOverrides: false })).toBeNull();
  });
});

describe('decodeShare', () => {
  it('round-trips day types, choices, period options and overrides, any characters (AC 10)', () => {
    const state = proState();
    const decoded = decodeShare(encodeShare(state, { isPro: true, includeOverrides: true })!)!;

    expect(decoded).toMatchObject({ version: 3, warningMinutes: 3, hadProContent: true });
    expect(decoded.days.map((d) => [d.dayOfWeek, strip(d.periods)])).toEqual([
      [1, strip(state.days[1].periods)],
      [3, strip(state.days[3].periods)],
    ]);
    expect(decoded.dayTypes.map((t) => [t.name, strip(t.periods)])).toEqual([
      ['A|B; Day: 1', strip(state.dayTypes[0].periods)],
      ['Exam', []],
    ]);
    const [a, b] = decoded.dayTypes;
    expect(decoded.weekdayChoices).toEqual({ 2: a.id });
    expect(decoded.overrides).toEqual([
      { date: '2027-01-18', kind: 'no-school', label: 'Martin Luther King, Jr. Day', source: 'holiday' },
      { date: '2027-03-01', kind: 'day-type', dayTypeId: b.id, source: 'manual' },
    ]);
    expect(new Set([a.id, b.id, ...decoded.days.flatMap((d) => d.periods.map((p) => p.id))]).size).toBe(4);
  });

  it('decodes version 2 exactly as before (AC 10)', () => {
    const days = week({ 1: [period('Lunch; break, 1|2', '12:00', '12:30')] });
    const encoded = encodeSchedule(days, 4);
    const decoded = decodeShare(encoded)!;
    expect(decoded).toMatchObject({ version: 2, warningMinutes: 4, dayTypes: [], weekdayChoices: {}, overrides: [], hadProContent: false });
    expect(decoded.days.map((d) => [d.dayOfWeek, strip(d.periods)])).toEqual([[1, strip(days[1].periods)]]);
  });

  it.each([
    ['bad JSON', '3|[1,'],
    ['wrong root length', '3|[3,[],[],[]]'],
    ['warning 0', '3|[0,[],[],[],[]]'],
    ['warning 61', '3|[61,[],[],[],[]]'],
    ['day 7', '3|[3,[[7,[]]],[],[],[]]'],
    ['duplicate day', '3|[3,[[1,[]],[1,[]]],[],[],[]]'],
    ['bad time', '3|[3,[[1,[["P","25:00","09:00",4,0,0,0]]]],[],[],[]]'],
    ['bells 8', '3|[3,[[1,[["P","08:00","09:00",8,0,0,0]]]],[],[],[]]'],
    ['sound not a string', '3|[3,[[1,[["P","08:00","09:00",4,5,0,0]]]],[],[],[]]'],
    ['extra warning 16', '3|[3,[[1,[["P","08:00","09:00",4,0,16,0]]]],[],[],[]]'],
    ['unknown colour', '3|[3,[[1,[["P","08:00","09:00",4,0,0,"teal"]]]],[],[],[]]'],
    ['short period', '3|[3,[[1,[["P","08:00","09:00",4]]]],[],[],[]]'],
    ['empty type name', '3|[3,[],[["  ",[]]],[],[]]'],
    ['duplicate type name', '3|[3,[],[["Exam",[]],[" exam ",[]]],[],[]]'],
    ['choice on Sunday', '3|[3,[],[["Exam",[]]],[[0,0]],[]]'],
    ['choice index out of range', '3|[3,[],[["Exam",[]]],[[1,1]],[]]'],
    ['duplicate choice', '3|[3,[],[["Exam",[]]],[[1,0],[1,0]],[]]'],
    ['bad date', '3|[3,[],[],[],[["2027-02-30",-1,"",0]]]'],
    ['date format', '3|[3,[],[],[],[["2027-2-03",-1,"",0]]]'],
    ['duplicate date', '3|[3,[],[],[],[["2027-02-03",-1,"",0],["2027-02-03",-1,"",1]]]'],
    ['override index out of range', '3|[3,[],[],[],[["2027-02-03",0,"",0]]]'],
    ['bad source', '3|[3,[],[],[],[["2027-02-03",-1,"",2]]]'],
    ['holiday pointing at a day type', '3|[3,[],[["Exam",[]]],[],[["2027-02-03",0,"",1]]]'],
    ['label not text', '3|[3,[],[],[],[["2027-02-03",-1,5,0]]]'],
    ['version 4', '4|[3,[],[],[],[]]'],
    ['unpaired surrogate in a label', '3|[3,[[1,[["\\ud800","08:00","09:00",4,0,0,0]]]],[],[],[]]'],
    ['unpaired surrogate in a name', '3|[3,[],[["\\udc00",[]]],[],[]]'],
    ['unpaired surrogate in a date label', '3|[3,[],[],[],[["2027-02-03",-1,"\\ud800",0]]]'],
    ['more than MAX_SHARE_CHARS', `3|[3,[],[],[],[["2027-02-03",-1,"${'x'.repeat(100_000)}",0]]]`],
  ])('refuses %s, importing nothing', (_name, data) => {
    expect(decodeShare(data)).toBeNull();
  });
});

describe('decodeShare cleanup', () => {
  it('imports a period whose sound this version lacks, with no sound of its own', () => {
    const decoded = decodeShare('3|[3,[[1,[["P","08:00","09:00",4,"kazoo",5,"blue"],["Q","09:00","10:00",4,"chime",0,0]]]],[],[],[]]')!;
    const [unknown, known] = decoded.days[0].periods;
    expect(unknown).not.toHaveProperty('soundOverride');
    expect(unknown).toMatchObject({ label: 'P', extraWarningMinutes: 5, colour: 'blue' });
    expect(known.soundOverride).toBe('chime');
  });

  it('trims imported day type names and date labels', () => {
    const decoded = decodeShare('3|[3,[],[["  Exam  ",[]]],[],[["2027-02-03",0," Finals ",0],["2027-02-04",-1,"   ",0]]]')!;
    expect(decoded.dayTypes[0].name).toBe('Exam');
    expect(decoded.overrides[0].label).toBe('Finals');
    expect(decoded.overrides[1]).not.toHaveProperty('label');
  });

  it('never encodes a holiday that points at a day type, so its own codes always decode', () => {
    const state = { ...proState(), overrides: [{ date: '2027-03-01', kind: 'day-type' as const, dayTypeId: 'dt-b', source: 'holiday' as const }] };
    const decoded = decodeShare(encodeShare(state, { isPro: true, includeOverrides: true })!)!;
    expect(decoded.overrides).toEqual([{ date: '2027-03-01', kind: 'day-type', dayTypeId: decoded.dayTypes[1].id, source: 'manual' }]);
  });
});

describe('flattenForFree', () => {
  it('gives seven days, day types resolved into Mon–Fri, Pro options dropped (AC 11)', () => {
    const decoded = decodeShare(encodeShare(proState(), { isPro: true, includeOverrides: true })!)!;

    const days = flattenForFree(decoded);

    expect(days.map((d) => d.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(days.map((d) => d.periods.map((p) => p.label))).toEqual([[], ['Period 1'], ['Early, short'], ['Math'], [], [], []]);
    expect(days[1].periods[0]).not.toHaveProperty('colour');
    expect(days[1].periods[0]).not.toHaveProperty('soundOverride');
    expect(days[1].periods[0]).not.toHaveProperty('extraWarningMinutes');
    expect(decoded.hadProContent).toBe(true);
    expect(days[2].periods[0].id).not.toBe(decoded.dayTypes[0].periods[0].id);
  });
});

describe('UTF-8 base64', () => {
  it('round-trips any text and leaves ASCII as plain btoa', () => {
    for (const text of ['3|["Café ☕","日本語","emoji 🎉"]', '2|5|1:Period 1,08:00,08:50,7', '']) {
      expect(fromBase64Utf8(toBase64Utf8(text))).toBe(text);
    }
    expect(toBase64Utf8('2|5|1:P,08:00,08:50,7')).toBe(btoa('2|5|1:P,08:00,08:50,7'));
  });

  it('counts UTF-8 bytes, an unpaired surrogate as three, without throwing', () => {
    expect(utf8Length('aé日🎉')).toBe(1 + 2 + 3 + 4);
    expect(utf8Length('x\ud800y')).toBe(5);
  });
});

describe('nothingForFreeUser', () => {
  it('stops only a free import of Pro-only content, never a plain version 2 week', () => {
    const typesOnly = decodeShare('3|[3,[],[["Exam",[]]],[],[]]')!;
    const emptyV2 = decodeShare(encodeSchedule(week({}), 3))!;
    expect(nothingForFreeUser(typesOnly, false)).toBe(true);
    expect(nothingForFreeUser(typesOnly, true)).toBe(false);
    expect(nothingForFreeUser(emptyV2, false)).toBe(false);
  });
});
