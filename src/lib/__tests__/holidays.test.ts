import { countryName, dataEnds, holidaysBetween, listCountries } from '../holidays';

const data = require('../../../assets/holidays.json') as {
  generated: string;
  through: string;
  countries: Record<string, { name: string; through?: string; h: Array<[string, string]> }>;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// These check the bundled data against its own dates, so they hold after each yearly regeneration.
describe('bundled holiday data', () => {
  it('covers from the year it was generated through its end date', () => {
    expect(data.through).toMatch(/^\d{4}-12-31$/);
    expect(Number(data.through.slice(0, 4)) - Number(data.generated.slice(0, 4))).toBe(3);
  });

  it('holds sorted, valid, unique dates inside each country’s range', () => {
    for (const [code, country] of Object.entries(data.countries)) {
      const dates = country.h.map(([date]) => date);
      const ends = dataEnds(code);
      expect(dates.every((d) => DATE.test(d) && d <= ends && d >= data.generated.slice(0, 4))).toBe(true);
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(dates.length);
      expect(country.h.every(([, name]) => name.trim().length > 0)).toBe(true);
    }
  });

  it('records an early end date only where a country’s data really stops', () => {
    for (const [code, country] of Object.entries(data.countries)) {
      const lastYear = country.h.at(-1)![0].slice(0, 4);
      expect(dataEnds(code)).toBe(country.through ?? data.through);
      if (country.through) expect(country.through).toBe(`${lastYear}-12-31`);
      else expect(lastYear).toBe(data.through.slice(0, 4));
    }
  });

  it('has US Thanksgiving, the fourth Thursday of November, every year', () => {
    for (let year = Number(data.generated.slice(0, 4)); year <= Number(data.through.slice(0, 4)); year++) {
      const firstThursday = ((4 - new Date(year, 10, 1).getDay() + 7) % 7) + 1;
      const key = `${year}-11-${String(firstThursday + 21).padStart(2, '0')}`;
      expect(holidaysBetween('US', key, key)).toEqual([{ date: key, name: 'Thanksgiving Day' }]);
    }
  });

  it('lists countries by English name and looks them up by code', () => {
    const countries = listCountries();
    expect(countries.length).toBeGreaterThan(200);
    expect(countries.map((c) => c.name)).toEqual([...countries.map((c) => c.name)].sort((a, b) => a.localeCompare(b)));
    expect(countryName('NZ')).toBe('New Zealand');
    expect(countryName('ZZ')).toBeUndefined();
    expect(holidaysBetween('ZZ', '2000-01-01', '2100-01-01')).toEqual([]);
  });
});
