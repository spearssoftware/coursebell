import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../lib/id';
import { dataEnds as holidayDataEnds, holidaysBetween } from '../lib/holidays';
import { dateKey } from '../lib/time-utils';
import { flattenForFree } from '../lib/qr-codec';
import type { DecodedShare } from '../lib/qr-codec';
import type {
  ChoiceWeekday,
  DateOverride,
  DaySchedule,
  DayType,
  Period,
  ProScheduleData,
  ScheduleSnapshot,
  WeekdayChoices,
} from '../types';
import { isChoiceWeekday } from '../types';

// @classhop/days keeps the shape it had before Pro; Pro data lives in its own
// keys so an existing schedule is never rewritten by an update.
const DAYS_KEY = '@classhop/days';
const DAY_TYPES_KEY = '@classhop/day-types';
const WEEKDAY_CHOICES_KEY = '@classhop/weekday-choices';
const DATE_OVERRIDES_KEY = '@classhop/date-overrides';
const HISTORY_KEY = '@classhop/schedule-history';
const MAX_HISTORY = 20;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type NewPeriod = Omit<Period, 'id' | 'sortOrder'>;

/** A weekday or a day type: the two things that hold periods. */
export type PeriodOwner = { kind: 'weekday'; dayOfWeek: number } | { kind: 'day-type'; id: string };

function emptyWeek(): DaySchedule[] {
  return Array.from({ length: 7 }, (_, i) => ({
    dayOfWeek: i,
    periods: [],
  }));
}

// Pure period-list edits shared by weekdays and day types.

export function appendPeriod(periods: Period[], period: NewPeriod): Period[] {
  return [...periods, { ...period, id: generateId(), sortOrder: periods.length }];
}

export function patchPeriod(periods: Period[], periodId: string, updates: Partial<Period>): Period[] {
  return periods.map((p) => (p.id === periodId ? { ...p, ...updates } : p));
}

export function removePeriod(periods: Period[], periodId: string): Period[] {
  return periods.filter((p) => p.id !== periodId).map((p, i) => ({ ...p, sortOrder: i }));
}

export function clonePeriods(periods: Period[]): Period[] {
  return periods.map((p, i) => ({ ...p, id: generateId(), sortOrder: i }));
}

/** Why a day type name can't be used, or null if it can. Ignores case and surrounding spaces. */
export function dayTypeNameError(name: string, dayTypes: DayType[], exceptId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a name.';
  const taken = dayTypes.some(
    (t) => t.id !== exceptId && t.name.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  return taken ? 'A day type with that name already exists.' : null;
}

async function persistDays(days: DaySchedule[]) {
  await AsyncStorage.setItem(DAYS_KEY, JSON.stringify(days));
}

/**
 * The date overrides as last loaded from or written to storage. AsyncStorage
 * runs writes one at a time in the order they were made, so a write that
 * reports back finds every earlier one finished.
 */
let savedOverrides: DateOverride[] = [];

async function persistOverrides(overrides: DateOverride[]) {
  await AsyncStorage.setItem(DATE_OVERRIDES_KEY, JSON.stringify(overrides));
  savedOverrides = overrides;
}

const byDate = (a: DateOverride, b: DateOverride) => a.date.localeCompare(b.date);

export type OverrideEntry = Pick<DateOverride, 'kind' | 'dayTypeId' | 'label'>;

export interface HolidayImportResult {
  added: number;
  skipped: number;
  /** Set when the bundled data ends before twelve months from today. */
  dataEnds?: string;
}

async function persistDayTypes(dayTypes: DayType[]) {
  await AsyncStorage.setItem(DAY_TYPES_KEY, JSON.stringify(dayTypes));
}

async function persistChoices(choices: WeekdayChoices) {
  await AsyncStorage.setItem(WEEKDAY_CHOICES_KEY, JSON.stringify(choices));
}

/**
 * Writes several keys in one call. That is atomic on Android; on iOS it only
 * narrows the window in which a kill can leave the keys out of step.
 */
async function persistTogether(values: Partial<ProScheduleData> & { days?: DaySchedule[] }) {
  const keys: Array<[keyof typeof values, string]> = [
    ['days', DAYS_KEY],
    ['dayTypes', DAY_TYPES_KEY],
    ['weekdayChoices', WEEKDAY_CHOICES_KEY],
    ['overrides', DATE_OVERRIDES_KEY],
  ];
  await AsyncStorage.multiSet(
    keys.flatMap(([field, key]) => (values[field] === undefined ? [] : [[key, JSON.stringify(values[field])]])),
  );
  if (values.overrides) savedOverrides = values.overrides;
}

function copyPro({ dayTypes, weekdayChoices, overrides }: ProScheduleData): ProScheduleData {
  return {
    dayTypes: dayTypes.map((t) => ({ ...t, periods: [...t.periods] })),
    weekdayChoices: { ...weekdayChoices },
    overrides: overrides.map((o) => ({ ...o })),
  };
}

async function takeSnapshot(
  label: string,
  state: ScheduleState,
): Promise<ScheduleSnapshot[]> {
  const snapshot: ScheduleSnapshot = {
    id: generateId(),
    timestamp: Date.now(),
    label,
    days: state.days.map((d) => ({ ...d, periods: [...d.periods] })),
    pro: copyPro(state),
  };
  const updated = [snapshot, ...state.history].slice(0, MAX_HISTORY);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  return updated;
}

function parseJson<T>(json: string | null, fallback: T): T {
  return json ? (JSON.parse(json) as T) : fallback;
}

async function readOptional<T>(key: string, fallback: T, parse: (value: unknown) => T | null): Promise<T> {
  try {
    const parsed = parse(parseJson(await AsyncStorage.getItem(key), fallback));
    if (parsed !== null) return parsed;
    console.warn(`Ignoring ${key}: it does not hold the expected shape`);
  } catch (e) {
    console.warn(`Could not read ${key}; using an empty value`, e);
  }
  return fallback;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps the well-formed items of a stored list, so one bad entry cannot cost the rest. */
function validItems<T>(isItem: (item: Record<string, unknown>) => boolean) {
  return (value: unknown): T[] | null => {
    if (!Array.isArray(value)) return null;
    const kept = value.filter((item) => isRecord(item) && isItem(item));
    if (kept.length < value.length) console.warn(`Dropped ${value.length - kept.length} malformed stored item(s)`);
    return kept as T[];
  };
}

const parseDayTypes = validItems<DayType>(
  (t) => typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.periods),
);
const parseOverrides = validItems<DateOverride>((o) => typeof o.date === 'string' && typeof o.kind === 'string');
const parseChoices = (value: unknown) => (isRecord(value) ? (value as WeekdayChoices) : null);

interface ScheduleState extends ProScheduleData {
  days: DaySchedule[];
  isLoaded: boolean;
  history: ScheduleSnapshot[];

  loadData: () => Promise<void>;
  loadHistory: () => Promise<void>;
  addPeriod: (dayOfWeek: number, period: NewPeriod) => Promise<void>;
  updatePeriod: (dayOfWeek: number, periodId: string, updates: Partial<Period>) => Promise<void>;
  deletePeriod: (dayOfWeek: number, periodId: string) => Promise<void>;
  copyDay: (fromDay: number, toDay: number) => Promise<void>;
  importSchedule: (days: DaySchedule[]) => Promise<void>;
  /**
   * Imports a decoded share code. Version 2, or any code for a free user, sets
   * the regular week only. Version 3 for Pro replaces weekdays, day types and
   * choices; a link also replaces dates, while a QR code keeps the importer's.
   */
  importShared: (decoded: DecodedShare, options: { isPro: boolean; source: 'qr' | 'link' }) => Promise<void>;
  restoreSnapshot: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;

  /** Adds a day type with no periods and returns its id, or null if the name is not allowed. */
  addDayType: (name: string) => Promise<string | null>;
  renameDayType: (id: string, name: string) => Promise<boolean>;
  /** Deletes a day type; weekdays using it go back to their own periods and its date overrides are deleted. */
  deleteDayType: (id: string) => Promise<void>;
  addDayTypePeriod: (id: string, period: NewPeriod) => Promise<void>;
  updateDayTypePeriod: (id: string, periodId: string, updates: Partial<Period>) => Promise<void>;
  deleteDayTypePeriod: (id: string, periodId: string) => Promise<void>;
  /** Replaces the target's periods with copies of the source's. A weekday target goes back to its own periods. */
  copyInto: (target: PeriodOwner, source: PeriodOwner) => Promise<void>;
  setWeekdayChoice: (dayOfWeek: ChoiceWeekday, dayTypeId: string | null) => Promise<void>;

  /** Adds a hand-made entry on each date, replacing whatever those dates had. */
  addOverrides: (dates: string[], entry: OverrideEntry) => Promise<void>;
  /** Changes one date's entry; an edited holiday becomes a hand-made entry. */
  updateOverride: (date: string, entry: OverrideEntry) => Promise<void>;
  deleteOverride: (date: string) => Promise<void>;
  /** Adds a country's public holidays from today through twelve months later, skipping dates that have an entry. */
  importHolidays: (country: string, today: Date) => Promise<HolidayImportResult>;
  /** Deletes every entry still marked as an imported holiday. */
  removeImportedHolidays: () => Promise<number>;
}

export const useScheduleStore = create<ScheduleState>((set, get) => {
  const periodsOf = (owner: PeriodOwner): Period[] | undefined =>
    owner.kind === 'weekday'
      ? get().days.find((d) => d.dayOfWeek === owner.dayOfWeek)?.periods
      : get().dayTypes.find((t) => t.id === owner.id)?.periods;

  const ownerName = (owner: PeriodOwner): string =>
    owner.kind === 'weekday'
      ? DAY_NAMES[owner.dayOfWeek] ?? String(owner.dayOfWeek)
      : get().dayTypes.find((t) => t.id === owner.id)?.name ?? 'day type';

  const mapDayType = (id: string, edit: (periods: Period[]) => Period[]): DayType[] =>
    get().dayTypes.map((t) => (t.id === id ? { ...t, periods: edit(t.periods) } : t));

  // Writing periods into a weekday makes it ring them again.
  const withoutChoice = (dayOfWeek: number): WeekdayChoices => {
    const choices = { ...get().weekdayChoices };
    if (isChoiceWeekday(dayOfWeek)) delete choices[dayOfWeek];
    return choices;
  };

  /**
   * The importer's dates, kept through a QR import. Imported day types get new
   * ids, so each day-type date is pointed at the imported day type with the
   * same name; a date whose day type has no match is dropped.
   */
  const keepOverridesFor = (imported: DayType[]): DateOverride[] => {
    const byName = new Map(imported.map((t) => [t.name.trim().toLowerCase(), t.id]));
    const oldNames = new Map(get().dayTypes.map((t) => [t.id, t.name.trim().toLowerCase()]));
    return get().overrides.flatMap((o) => {
      if (o.kind !== 'day-type') return [o];
      const id = byName.get(oldNames.get(o.dayTypeId ?? '') ?? '');
      return id ? [{ ...o, dayTypeId: id }] : [];
    });
  };

  /**
   * Shows an imported schedule at once, then saves it. If the save fails, the
   * previous values come back (unless something newer replaced them) and the
   * error is rethrown for the screen to report.
   */
  const commitImport = async (
    values: Partial<ProScheduleData> & { days: DaySchedule[] },
    history: ScheduleSnapshot[],
  ) => {
    const fields = Object.keys(values) as Array<keyof typeof values>;
    const state = get();
    const before = Object.fromEntries(fields.map((f) => [f, state[f]])) as typeof values;
    set({ ...values, history });
    try {
      await persistTogether(values);
    } catch (e) {
      const now = get();
      if (fields.every((f) => now[f] === values[f])) set(before);
      throw e;
    }
  };

  /**
   * Shows new overrides at once, then saves them. If the save fails, the list
   * last saved comes back (unless something newer replaced it), so the screen
   * never shows dates that a restart would lose and a retry can add them again.
   */
  const commitOverrides = async (overrides: DateOverride[], history: ScheduleSnapshot[]) => {
    set({ overrides, history });
    try {
      await persistOverrides(overrides);
    } catch (e) {
      if (get().overrides === overrides) set({ overrides: savedOverrides });
      throw e;
    }
  };

  return {
    days: emptyWeek(),
    dayTypes: [],
    weekdayChoices: {},
    overrides: [],
    isLoaded: false,
    history: [],

    loadData: async () => {
      // The Pro keys load on their own, so a bad Pro value never costs the
      // weekday schedule its bells.
      const [dayTypes, weekdayChoices, overrides] = await Promise.all([
        readOptional<DayType[]>(DAY_TYPES_KEY, [], parseDayTypes),
        readOptional<WeekdayChoices>(WEEKDAY_CHOICES_KEY, {}, parseChoices),
        readOptional<DateOverride[]>(DATE_OVERRIDES_KEY, [], parseOverrides),
      ]);
      try {
        const days = parseJson(await AsyncStorage.getItem(DAYS_KEY), emptyWeek());
        savedOverrides = overrides;
        set({ days, dayTypes, weekdayChoices, overrides, isLoaded: true });
      } catch {
        savedOverrides = overrides;
        set({ dayTypes, weekdayChoices, overrides, isLoaded: true });
      }
    },

    loadHistory: async () => {
      try {
        const json = await AsyncStorage.getItem(HISTORY_KEY);
        const history: ScheduleSnapshot[] = json ? JSON.parse(json) : [];
        set({ history });
      } catch {
        // silently fail
      }
    },

    addPeriod: async (dayOfWeek, period) => {
      const history = await takeSnapshot('Before adding period', get());
      const days = get().days.map((d) =>
        d.dayOfWeek === dayOfWeek ? { ...d, periods: appendPeriod(d.periods, period) } : d,
      );
      set({ days, history });
      await persistDays(days);
    },

    updatePeriod: async (dayOfWeek, periodId, updates) => {
      const days = get().days.map((d) =>
        d.dayOfWeek === dayOfWeek ? { ...d, periods: patchPeriod(d.periods, periodId, updates) } : d,
      );
      set({ days });
      await persistDays(days);
    },

    deletePeriod: async (dayOfWeek, periodId) => {
      const currentPeriod = get()
        .days.find((d) => d.dayOfWeek === dayOfWeek)
        ?.periods.find((p) => p.id === periodId);
      const label = currentPeriod ? `Before deleting ${currentPeriod.label}` : 'Before deleting period';
      const history = await takeSnapshot(label, get());
      const days = get().days.map((d) =>
        d.dayOfWeek === dayOfWeek ? { ...d, periods: removePeriod(d.periods, periodId) } : d,
      );
      set({ days, history });
      await persistDays(days);
    },

    copyDay: async (fromDay, toDay) => {
      await get().copyInto({ kind: 'weekday', dayOfWeek: toDay }, { kind: 'weekday', dayOfWeek: fromDay });
    },

    copyInto: async (target, source) => {
      const sourcePeriods = periodsOf(source);
      if (!sourcePeriods) return;
      const history = await takeSnapshot(
        `Before copying ${ownerName(source)} to ${ownerName(target)}`,
        get(),
      );
      const copied = clonePeriods(sourcePeriods);

      if (target.kind === 'weekday') {
        const days = get().days.map((d) =>
          d.dayOfWeek === target.dayOfWeek ? { ...d, periods: copied } : d,
        );
        const weekdayChoices = withoutChoice(target.dayOfWeek);
        set({ days, weekdayChoices, history });
        await persistTogether({ days, weekdayChoices });
      } else {
        const dayTypes = mapDayType(target.id, () => copied);
        set({ dayTypes, history });
        await persistDayTypes(dayTypes);
      }
    },

    importSchedule: async (days) => {
      const history = await takeSnapshot('Before importing schedule', get());
      const merged = emptyWeek().map((empty) => {
        const imported = days.find((d) => d.dayOfWeek === empty.dayOfWeek);
        return imported ?? empty;
      });
      // Every weekday was rewritten, so none stays behind a day type; day
      // types and date overrides are kept.
      await commitImport({ days: merged, weekdayChoices: {} }, history);
    },

    importShared: async (decoded, { isPro, source }) => {
      if (decoded.version === 2) return get().importSchedule(decoded.days);
      if (!isPro) return get().importSchedule(flattenForFree(decoded));

      const history = await takeSnapshot('Before importing schedule', get());
      const days = emptyWeek().map((empty) => decoded.days.find((d) => d.dayOfWeek === empty.dayOfWeek) ?? empty);
      const overrides = source === 'link' ? decoded.overrides : keepOverridesFor(decoded.dayTypes);
      await commitImport({ days, dayTypes: decoded.dayTypes, weekdayChoices: decoded.weekdayChoices, overrides }, history);
    },

    restoreSnapshot: async (id) => {
      const snapshot = get().history.find((s) => s.id === id);
      if (!snapshot) return;
      const history = await takeSnapshot('Before restoring snapshot', get());
      if (snapshot.pro) {
        const pro = copyPro(snapshot.pro);
        set({ days: snapshot.days, ...pro, history });
        await persistTogether({ days: snapshot.days, ...pro });
        return;
      }
      // A snapshot from before Pro holds only weekdays: restore them as they
      // were and leave day types and date overrides alone.
      set({ days: snapshot.days, weekdayChoices: {}, history });
      await persistTogether({ days: snapshot.days, weekdayChoices: {} });
    },

    clearHistory: async () => {
      await AsyncStorage.removeItem(HISTORY_KEY);
      set({ history: [] });
    },

    addDayType: async (name) => {
      if (dayTypeNameError(name, get().dayTypes)) return null;
      const id = generateId();
      const dayTypes = [...get().dayTypes, { id, name: name.trim(), periods: [] }];
      set({ dayTypes });
      await persistDayTypes(dayTypes);
      return id;
    },

    renameDayType: async (id, name) => {
      if (dayTypeNameError(name, get().dayTypes, id)) return false;
      const dayTypes = get().dayTypes.map((t) => (t.id === id ? { ...t, name: name.trim() } : t));
      set({ dayTypes });
      await persistDayTypes(dayTypes);
      return true;
    },

    deleteDayType: async (id) => {
      const dayType = get().dayTypes.find((t) => t.id === id);
      if (!dayType) return;
      const history = await takeSnapshot(`Before deleting ${dayType.name}`, get());
      const dayTypes = get().dayTypes.filter((t) => t.id !== id);
      const weekdayChoices = Object.fromEntries(
        Object.entries(get().weekdayChoices).filter(([, typeId]) => typeId !== id),
      ) as WeekdayChoices;
      const overrides = get().overrides.filter((o) => o.dayTypeId !== id);
      set({ dayTypes, weekdayChoices, overrides, history });
      await persistTogether({ dayTypes, weekdayChoices, overrides });
    },

    addDayTypePeriod: async (id, period) => {
      const name = get().dayTypes.find((t) => t.id === id)?.name ?? 'day type';
      const history = await takeSnapshot(`Before adding period to ${name}`, get());
      const dayTypes = mapDayType(id, (periods) => appendPeriod(periods, period));
      set({ dayTypes, history });
      await persistDayTypes(dayTypes);
    },

    updateDayTypePeriod: async (id, periodId, updates) => {
      const dayTypes = mapDayType(id, (periods) => patchPeriod(periods, periodId, updates));
      set({ dayTypes });
      await persistDayTypes(dayTypes);
    },

    deleteDayTypePeriod: async (id, periodId) => {
      const dayType = get().dayTypes.find((t) => t.id === id);
      const current = dayType?.periods.find((p) => p.id === periodId);
      const label = `Before deleting ${current?.label ?? 'period'} from ${dayType?.name ?? 'day type'}`;
      const history = await takeSnapshot(label, get());
      const dayTypes = mapDayType(id, (periods) => removePeriod(periods, periodId));
      set({ dayTypes, history });
      await persistDayTypes(dayTypes);
    },

    setWeekdayChoice: async (dayOfWeek, dayTypeId) => {
      const weekdayChoices = { ...get().weekdayChoices };
      if (dayTypeId) {
        weekdayChoices[dayOfWeek] = dayTypeId;
      } else {
        delete weekdayChoices[dayOfWeek];
      }
      set({ weekdayChoices });
      await persistChoices(weekdayChoices);
    },

    addOverrides: async (requested, entry) => {
      const dates = [...new Set(requested)];
      const wanted = dates.map((date) => toOverride(date, entry));
      const current = new Map(get().overrides.map((o) => [o.date, o]));
      if (wanted.every((o) => sameOverride(current.get(o.date), o))) return;
      const replaced = new Set(dates);
      const label = dates.length === 1 ? `Before adding ${dates[0]}` : `Before adding ${dates.length} dates`;
      const history = await takeSnapshot(label, get());
      const overrides = [...get().overrides.filter((o) => !replaced.has(o.date)), ...wanted].sort(byDate);
      await commitOverrides(overrides, history);
    },

    updateOverride: async (date, entry) => {
      const existing = get().overrides.find((o) => o.date === date);
      const updated = toOverride(date, entry);
      if (!existing || sameOverride(existing, updated)) return;
      const history = await takeSnapshot(`Before editing ${date}`, get());
      const overrides = get().overrides.map((o) => (o.date === date ? updated : o));
      await commitOverrides(overrides, history);
    },

    deleteOverride: async (date) => {
      if (!get().overrides.some((o) => o.date === date)) return;
      const history = await takeSnapshot(`Before deleting ${date}`, get());
      const overrides = get().overrides.filter((o) => o.date !== date);
      await commitOverrides(overrides, history);
    },

    importHolidays: async (country, today) => {
      const from = dateKey(today);
      const yearLater = dateKey(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()));
      const ends = holidayDataEnds(country);
      const through = yearLater <= ends ? yearLater : ends;
      const found = holidaysBetween(country, from, through);
      const freshAgainst = (overrides: DateOverride[]) => {
        const taken = new Set(overrides.map((o) => o.date));
        return found.filter((h) => !taken.has(h.date));
      };
      const report = (added: number): HolidayImportResult => ({
        added,
        skipped: found.length - added,
        ...(through < yearLater ? { dataEnds: ends } : {}),
      });
      if (freshAgainst(get().overrides).length === 0) return report(0);

      const history = await takeSnapshot('Before adding public holidays', get());
      // Recheck after the await, so an overlapping import cannot add a date twice.
      const fresh = freshAgainst(get().overrides);
      if (fresh.length === 0) return report(0);
      const overrides = [
        ...get().overrides,
        ...fresh.map((h): DateOverride => ({ date: h.date, kind: 'no-school', label: h.name, source: 'holiday' })),
      ].sort(byDate);
      await commitOverrides(overrides, history);
      return report(fresh.length);
    },

    removeImportedHolidays: async () => {
      if (!get().overrides.some((o) => o.source === 'holiday')) return 0;
      const history = await takeSnapshot('Before removing imported holidays', get());
      // Computed after the await, so a date added meanwhile is kept.
      const kept = get().overrides.filter((o) => o.source !== 'holiday');
      const removed = get().overrides.length - kept.length;
      await commitOverrides(kept, history);
      return removed;
    },
  };
});

function sameOverride(a: DateOverride | undefined, b: DateOverride): boolean {
  return (
    a !== undefined &&
    a.kind === b.kind &&
    a.dayTypeId === b.dayTypeId &&
    (a.label ?? '') === (b.label ?? '') &&
    a.source === b.source
  );
}

function toOverride(date: string, { kind, dayTypeId, label }: OverrideEntry): DateOverride {
  const trimmed = label?.trim();
  return {
    date,
    kind,
    ...(kind === 'day-type' ? { dayTypeId } : {}),
    ...(trimmed ? { label: trimmed } : {}),
    source: 'manual',
  };
}
