interface HolidayData {
  generated: string;
  through: string;
  countries: Record<string, { name: string; through?: string; h: Array<[string, string]> }>;
}

let loaded: HolidayData | undefined;

/** Loads the half-megabyte data on first use rather than at launch. */
function data(): HolidayData {
  // require keeps TypeScript from inferring a type for the whole file.
  loaded ??= require('../../assets/holidays.json') as HolidayData;
  return loaded;
}

export interface Holiday {
  date: string;
  name: string;
}

/** The last date the bundled data covers for a country, as a YYYY-MM-DD key. */
export function dataEnds(country: string): string {
  return data().countries[country]?.through ?? data().through;
}

/** Every country with bundled holidays, sorted by name. */
export function listCountries(): Array<{ code: string; name: string }> {
  return Object.entries(data().countries)
    .map(([code, { name }]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function countryName(code: string): string | undefined {
  return data().countries[code]?.name;
}

/** Nationwide public holidays from `fromKey` through `toKey`, both inclusive. */
export function holidaysBetween(country: string, fromKey: string, toKey: string): Holiday[] {
  return (data().countries[country]?.h ?? [])
    .filter(([date]) => date >= fromKey && date <= toKey)
    .map(([date, name]) => ({ date, name }));
}
