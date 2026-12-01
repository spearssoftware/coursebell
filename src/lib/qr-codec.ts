import type { DaySchedule } from '../types';
import { isValidTime } from './time-utils';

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
