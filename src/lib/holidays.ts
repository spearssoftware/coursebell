interface HolidayData {
  generated: string;
  through: string;
  countries: Record<string, { name: string; h: Array<[string, string]> }>;
}

// require keeps TypeScript from inferring a type for the whole file.
const holidays = require('../../assets/holidays.json') as HolidayData;

export interface Holiday {
  date: string;
  name: string;
}

/** The last date the bundled data covers, as a YYYY-MM-DD key. */
export const dataEnds = holidays.through;

/** Every country with bundled holidays, sorted by name. */
export function listCountries(): Array<{ code: string; name: string }> {
  return Object.entries(holidays.countries)
    .map(([code, { name }]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function countryName(code: string): string | undefined {
  return holidays.countries[code]?.name;
}

/** Nationwide public holidays from `fromKey` through `toKey`, both inclusive. */
export function holidaysBetween(country: string, fromKey: string, toKey: string): Holiday[] {
  return (holidays.countries[country]?.h ?? [])
    .filter(([date]) => date >= fromKey && date <= toKey)
    .map(([date, name]) => ({ date, name }));
}
