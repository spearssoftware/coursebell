import { dateKey } from './time-utils';
import type { DateOverride, DaySchedule, DayType, Period, WeekdayChoices } from '../types';

export interface ResolveInput {
  days: DaySchedule[];
  dayTypes: DayType[];
  weekdayChoices: WeekdayChoices;
  overrides: DateOverride[];
  isPro: boolean;
}

export interface ResolvedDay {
  periods: Period[];
  kind: 'weekday' | 'day-type' | 'no-school';
  /** The day type's name, when one applies. */
  name?: string;
  /** The date override's label, when there is one. */
  label?: string;
}

const NO_PERIODS: Period[] = [];

function hasProOptions(p: Period): boolean {
  return p.soundOverride !== undefined || p.extraWarningMinutes !== undefined || p.colour !== undefined;
}

// Keeps the array identity when there is nothing to strip, so callers that
// memoise on periods don't recompute every render.
function withoutProOptions(periods: Period[]): Period[] {
  if (!periods.some(hasProOptions)) return periods;
  return periods.map(({ soundOverride: _s, extraWarningMinutes: _e, colour: _c, ...rest }) => rest);
}

/**
 * Which periods ring on a date, by the spec's rules in order: a free user gets
 * the weekday's own periods; otherwise the date's override, then the weekday's
 * day type, then the weekday's own periods. A reference to a day type that no
 * longer exists is ignored and resolution falls through to the next rule.
 */
export function resolveDay(date: Date, input: ResolveInput): ResolvedDay {
  const weekday = date.getDay();
  const own = input.days.find((d) => d.dayOfWeek === weekday)?.periods ?? NO_PERIODS;
  if (!input.isPro) return { periods: withoutProOptions(own), kind: 'weekday' };

  const findDayType = (id: string | undefined) =>
    id === undefined ? undefined : input.dayTypes.find((t) => t.id === id);

  const key = dateKey(date);
  const override = input.overrides.find((o) => o.date === key);
  if (override?.kind === 'no-school') {
    return { periods: NO_PERIODS, kind: 'no-school', label: override.label || undefined };
  }
  const overrideType = findDayType(override?.dayTypeId);
  if (overrideType) {
    return { periods: overrideType.periods, kind: 'day-type', name: overrideType.name, label: override?.label || undefined };
  }

  const choiceType = findDayType(input.weekdayChoices[weekday as keyof WeekdayChoices]);
  if (choiceType) {
    return { periods: choiceType.periods, kind: 'day-type', name: choiceType.name };
  }

  return { periods: own, kind: 'weekday' };
}
