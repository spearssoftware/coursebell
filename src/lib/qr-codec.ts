import { BELL_SOUND_IDS, PERIOD_COLOURS, isChoiceWeekday } from '../types';
import type { DateOverride, DaySchedule, DayType, Period, WeekdayChoices } from '../types';
import { dateKey, isValidTime, parseDateKey } from './time-utils';

// Compact format: "2|{warnMin}|{day}:{label},{start},{end},{bells};...| ..."
// bells = 3-bit bitmask: bellAtStart=4, bellAtEnd=2, bellBeforeEnd=1
// Labels percent-escape only the separators (and %), so codes stay version 2
// and older app versions still read the right times; they just show the escape.

const LABEL_ESCAPES: Record<string, string> = { '%': '%25', ',': '%2C', ';': '%3B', '|': '%7C' };
const LABEL_UNESCAPES: Record<string, string> = Object.fromEntries(
  Object.entries(LABEL_ESCAPES).map(([ch, esc]) => [esc, ch]),
);

const escapeLabel = (label: string): string => label.replace(/[%,;|]/g, (ch) => LABEL_ESCAPES[ch]);
const unescapeLabel = (label: string): string =>
  label.replace(/%(25|2C|3B|7C)/gi, (esc) => LABEL_UNESCAPES[esc.toUpperCase()]);

function bellsToNum(bs: boolean, be: boolean, bw: boolean): number {
  return (bs ? 4 : 0) | (be ? 2 : 0) | (bw ? 1 : 0);
}

function numToBells(n: number): { bellAtStart: boolean; bellAtEnd: boolean; bellBeforeEnd: boolean } {
  return { bellAtStart: (n & 4) !== 0, bellAtEnd: (n & 2) !== 0, bellBeforeEnd: (n & 1) !== 0 };
}

export function encodeSchedule(days: DaySchedule[], warningMinutes: number): string {
  const parts: string[] = ['2', String(warningMinutes)];

  for (const day of days) {
    if (day.periods.length === 0) continue;
    const periods = day.periods
      .map((p) => `${escapeLabel(p.label)},${p.startTime},${p.endTime},${bellsToNum(p.bellAtStart, p.bellAtEnd, p.bellBeforeEnd)}`)
      .join(';');
    parts.push(`${day.dayOfWeek}:${periods}`);
  }

  return parts.join('|');
}

export function decodeSchedule(data: string): { days: DaySchedule[]; warningMinutes: number } | null {
  try {
    const { generateId } = require('./id');
    const parts = data.split('|');
    if (parts[0] !== '2') return null;

    if (!/^\d+$/.test(parts[1] ?? '')) return null;
    const warningMinutes = parseInt(parts[1], 10);
    if (warningMinutes < 1 || warningMinutes > 60) return null;

    // Reject anything malformed outright: a shifted field (say, from an
    // unescaped comma in a label) would otherwise book bells at made-up times.
    const seenDays = new Set<number>();
    const days: DaySchedule[] = [];
    for (const dayPart of parts.slice(2)) {
      const colonIdx = dayPart.indexOf(':');
      if (colonIdx < 0) return null;
      const dayStr = dayPart.substring(0, colonIdx);
      if (!/^[0-6]$/.test(dayStr)) return null;
      const dayOfWeek = Number(dayStr);
      if (seenDays.has(dayOfWeek)) return null;
      seenDays.add(dayOfWeek);

      const periods = [];
      for (const [i, seg] of dayPart.substring(colonIdx + 1).split(';').entries()) {
        const fields = seg.split(',');
        if (fields.length !== 4) return null;
        const [label, start, end, bellStr] = fields;
        if (!isValidTime(start) || !isValidTime(end) || !/^[0-7]$/.test(bellStr)) return null;
        periods.push({
          id: generateId() as string,
          label: unescapeLabel(label),
          startTime: start,
          endTime: end,
          sortOrder: i,
          ...numToBells(Number(bellStr)),
        });
      }
      days.push({ dayOfWeek, periods });
    }

    return { days, warningMinutes };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Version 3: Pro content. "3|" followed by JSON, which escapes every
// character a label can hold.
//
//   [warningMinutes, weekdays, dayTypes, choices, overrides]
//   period:   [label, start, end, bells, sound | 0, extraWarning | 0, colour | 0]
//   weekdays: [[dayOfWeek, [period, ...]], ...]   only days with periods
//   dayTypes: [[name, [period, ...]], ...]        referenced by index
//   choices:  [[dayOfWeek, dayTypeIndex], ...]
//   overrides:[[date, dayTypeIndex | -1, label | "", 0 manual | 1 holiday], ...]
// ---------------------------------------------------------------------------

type PeriodV3 = [string, string, string, number, string | 0, number | 0, string | 0];

export interface ShareState {
  days: DaySchedule[];
  dayTypes: DayType[];
  weekdayChoices: WeekdayChoices;
  overrides: DateOverride[];
  warningMinutes: number;
}

export interface DecodedShare {
  version: 2 | 3;
  days: DaySchedule[];
  warningMinutes: number;
  dayTypes: DayType[];
  weekdayChoices: WeekdayChoices;
  overrides: DateOverride[];
  /** True when the code carried anything only Pro can use. */
  hadProContent: boolean;
}

const hasPeriodOptions = (p: Period) =>
  p.soundOverride !== undefined || p.extraWarningMinutes !== undefined || p.colour !== undefined;

const periodToV3 = (p: Period): PeriodV3 => [
  p.label,
  p.startTime,
  p.endTime,
  bellsToNum(p.bellAtStart, p.bellAtEnd, p.bellBeforeEnd),
  p.soundOverride ?? 0,
  p.extraWarningMinutes ?? 0,
  p.colour ?? 0,
];

/**
 * The string to share. Free users, and Pro users with nothing Pro to send, get
 * the version 2 string v1.1.1 reads. Returns null when there is nothing to share.
 */
export function encodeShare(
  state: ShareState,
  { isPro, includeOverrides }: { isPro: boolean; includeOverrides: boolean },
): string | null {
  const index = new Map(state.dayTypes.map((t, i) => [t.id, i]));
  const choices = Object.entries(state.weekdayChoices).flatMap(([day, id]) =>
    id !== undefined && index.has(id) ? [[Number(day), index.get(id)!] as [number, number]] : [],
  );
  const overrides = includeOverrides
    ? state.overrides.flatMap((o) => {
        const ref = o.kind === 'day-type' ? index.get(o.dayTypeId ?? '') : -1;
        const holiday = o.source === 'holiday' && ref === -1 ? 1 : 0;
        return ref === undefined ? [] : [[o.date, ref, o.label ?? '', holiday]];
      })
    : [];
  const hasPro =
    isPro &&
    (state.dayTypes.length > 0 ||
      overrides.length > 0 ||
      state.days.some((d) => d.periods.some(hasPeriodOptions)));

  if (!hasPro) {
    return state.days.some((d) => d.periods.length > 0) ? encodeSchedule(state.days, state.warningMinutes) : null;
  }
  const payload = [
    state.warningMinutes,
    state.days.filter((d) => d.periods.length > 0).map((d) => [d.dayOfWeek, d.periods.map(periodToV3)]),
    state.dayTypes.map((t) => [t.name, t.periods.map(periodToV3)]),
    choices,
    overrides,
  ];
  return `3|${JSON.stringify(payload)}`;
}

/** Longest share string decoded; a real schedule is a small fraction of this. */
export const MAX_SHARE_CHARS = 100_000;

/** A string with no unpaired surrogate, so it can be encoded as UTF-8 again. */
function isText(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  try {
    encodeURIComponent(v);
    return true;
  } catch {
    return false;
  }
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function periodsFromV3(value: unknown, newId: () => string): Period[] | null {
  if (!Array.isArray(value)) return null;
  const periods: Period[] = [];
  for (const [i, raw] of value.entries()) {
    if (!Array.isArray(raw) || raw.length !== 7) return null;
    const [label, start, end, bells, sound, extra, colour] = raw as unknown[];
    if (!isText(label) || typeof start !== 'string' || typeof end !== 'string') return null;
    if (!isValidTime(start) || !isValidTime(end) || !isInt(bells, 0, 7)) return null;
    // A sound this version doesn't have (one added later) rings the default.
    if (sound !== 0 && typeof sound !== 'string') return null;
    const knownSound = sound !== 0 && (BELL_SOUND_IDS as readonly unknown[]).includes(sound);
    if (extra !== 0 && !isInt(extra, 1, 15)) return null;
    if (colour !== 0 && !(PERIOD_COLOURS as readonly unknown[]).includes(colour)) return null;
    periods.push({
      id: newId(),
      label,
      startTime: start,
      endTime: end,
      sortOrder: i,
      ...numToBells(bells),
      ...(knownSound ? { soundOverride: sound as Period['soundOverride'] } : {}),
      ...(extra !== 0 ? { extraWarningMinutes: extra as number } : {}),
      ...(colour !== 0 ? { colour: colour as Period['colour'] } : {}),
    });
  }
  return periods;
}

function decodeV3(json: string): DecodedShare | null {
  const { generateId } = require('./id') as { generateId: () => string };
  const root: unknown = JSON.parse(json);
  if (!Array.isArray(root) || root.length !== 5) return null;
  const [warningMinutes, weekdays, types, choiceList, overrideList] = root as unknown[];
  if (!isInt(warningMinutes, 1, 60)) return null;
  if (![weekdays, types, choiceList, overrideList].every(Array.isArray)) return null;

  const days: DaySchedule[] = [];
  const seenDays = new Set<number>();
  for (const entry of weekdays as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], 0, 6) || seenDays.has(entry[0])) return null;
    seenDays.add(entry[0]);
    const periods = periodsFromV3(entry[1], generateId);
    if (!periods) return null;
    days.push({ dayOfWeek: entry[0], periods });
  }

  const dayTypes: DayType[] = [];
  const seenNames = new Set<string>();
  for (const entry of types as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2 || !isText(entry[0])) return null;
    const name = entry[0].trim();
    const key = name.toLowerCase();
    if (!key || seenNames.has(key)) return null;
    seenNames.add(key);
    const periods = periodsFromV3(entry[1], generateId);
    if (!periods) return null;
    dayTypes.push({ id: generateId(), name, periods });
  }

  const weekdayChoices: WeekdayChoices = {};
  for (const entry of choiceList as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [day, ref] = entry as unknown[];
    if (typeof day !== 'number' || !isChoiceWeekday(day) || weekdayChoices[day] !== undefined) return null;
    if (!isInt(ref, 0, dayTypes.length - 1)) return null;
    weekdayChoices[day] = dayTypes[ref].id;
  }

  const overrides: DateOverride[] = [];
  const seenDates = new Set<string>();
  for (const entry of overrideList as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 4) return null;
    const [date, ref, label, source] = entry as unknown[];
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || dateKey(parseDateKey(date)) !== date) return null;
    if (seenDates.has(date) || !isInt(ref, -1, dayTypes.length - 1) || !isText(label)) return null;
    // Holiday imports only create no-school dates; editing one makes it manual.
    if (source !== 0 && !(source === 1 && ref === -1)) return null;
    seenDates.add(date);
    overrides.push({
      date,
      kind: ref === -1 ? 'no-school' : 'day-type',
      ...(ref === -1 ? {} : { dayTypeId: dayTypes[ref].id }),
      ...(label.trim() ? { label: label.trim() } : {}),
      source: source === 1 ? 'holiday' : 'manual',
    });
  }
  overrides.sort((a, b) => a.date.localeCompare(b.date));

  return { version: 3, days, warningMinutes, dayTypes, weekdayChoices, overrides, hadProContent: true };
}

/** Decodes a version 2 or 3 string, or returns null if any part is malformed. */
export function decodeShare(data: string): DecodedShare | null {
  if (data.length > MAX_SHARE_CHARS) return null;
  if (data.startsWith('3|')) {
    try {
      return decodeV3(data.slice(2));
    } catch {
      return null;
    }
  }
  const v2 = decodeSchedule(data);
  if (!v2) return null;
  return { version: 2, ...v2, dayTypes: [], weekdayChoices: {}, overrides: [], hadProContent: false };
}

/**
 * The regular week a free user receives: seven days, each with the periods it
 * would ring with no date override, day types resolved and Pro options dropped.
 */
export function flattenForFree(decoded: DecodedShare): DaySchedule[] {
  const { generateId } = require('./id') as { generateId: () => string };
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => {
    const choice = isChoiceWeekday(dayOfWeek) ? decoded.weekdayChoices[dayOfWeek] : undefined;
    const source =
      decoded.dayTypes.find((t) => t.id === choice)?.periods ??
      decoded.days.find((d) => d.dayOfWeek === dayOfWeek)?.periods ??
      [];
    const periods = source.map(
      ({ soundOverride: _sound, extraWarningMinutes: _extra, colour: _colour, ...p }, i): Period => ({
        ...p,
        id: generateId(),
        sortOrder: i,
      }),
    );
    return { dayOfWeek, periods };
  });
}
