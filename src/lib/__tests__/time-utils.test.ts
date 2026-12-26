import {
  addDays,
  dateKey,
  parseDateKey,
  msUntilNextMidnight,
  parseTime,
  toMinutes,
  isTimeBefore,
  isTimeAfterOrEqual,
  formatTimeDisplay,
  formatCountdown,
  isValidTime,
  periodTimeIssue,
  endsAfterStart,
} from '../time-utils';

describe('parseTime', () => {
  it('parses a normal time', () => {
    expect(parseTime('08:30')).toEqual({ hours: 8, minutes: 30 });
  });

  it('parses midnight', () => {
    expect(parseTime('00:00')).toEqual({ hours: 0, minutes: 0 });
  });

  it('parses noon', () => {
    expect(parseTime('12:00')).toEqual({ hours: 12, minutes: 0 });
  });

  it('parses end of day', () => {
    expect(parseTime('23:59')).toEqual({ hours: 23, minutes: 59 });
  });
});

describe('toMinutes', () => {
  it('returns 0 for midnight', () => {
    expect(toMinutes('00:00')).toBe(0);
  });

  it('returns 750 for 12:30', () => {
    expect(toMinutes('12:30')).toBe(750);
  });

  it('returns 1439 for 23:59', () => {
    expect(toMinutes('23:59')).toBe(1439);
  });

  it('returns 510 for 08:30', () => {
    expect(toMinutes('08:30')).toBe(510);
  });
});

describe('isTimeBefore', () => {
  it('returns true when first time is earlier', () => {
    expect(isTimeBefore('08:00', '09:00')).toBe(true);
  });

  it('returns false when first time is later', () => {
    expect(isTimeBefore('09:00', '08:00')).toBe(false);
  });

  it('returns false when times are equal', () => {
    expect(isTimeBefore('08:00', '08:00')).toBe(false);
  });
});

describe('isTimeAfterOrEqual', () => {
  it('returns true when first time is later', () => {
    expect(isTimeAfterOrEqual('09:00', '08:00')).toBe(true);
  });

  it('returns true when times are equal', () => {
    expect(isTimeAfterOrEqual('08:00', '08:00')).toBe(true);
  });

  it('returns false when first time is earlier', () => {
    expect(isTimeAfterOrEqual('08:00', '09:00')).toBe(false);
  });
});

describe('formatTimeDisplay', () => {
  it('formats morning time', () => {
    expect(formatTimeDisplay('08:30')).toBe('8:30 AM');
  });

  it('formats afternoon time', () => {
    expect(formatTimeDisplay('14:15')).toBe('2:15 PM');
  });

  it('formats midnight as 12:00 AM', () => {
    expect(formatTimeDisplay('00:00')).toBe('12:00 AM');
  });

  it('formats noon as 12:00 PM', () => {
    expect(formatTimeDisplay('12:00')).toBe('12:00 PM');
  });

  it('pads single-digit minutes', () => {
    expect(formatTimeDisplay('09:05')).toBe('9:05 AM');
  });
});

describe('formatCountdown', () => {
  it('returns 0:00 for zero seconds', () => {
    expect(formatCountdown(0)).toBe('0:00');
  });

  it('returns 0:00 for negative seconds', () => {
    expect(formatCountdown(-5)).toBe('0:00');
  });

  it('formats seconds only', () => {
    expect(formatCountdown(45)).toBe('0:45');
  });

  it('formats minutes and seconds', () => {
    expect(formatCountdown(754)).toBe('12:34');
  });

  it('formats hours and minutes', () => {
    expect(formatCountdown(4980)).toBe('1h 23m');
  });

  it('pads minutes in hour format', () => {
    expect(formatCountdown(3660)).toBe('1h 01m');
  });
});

describe('isValidTime', () => {
  it('accepts valid times', () => {
    expect(isValidTime('00:00')).toBe(true);
    expect(isValidTime('08:30')).toBe(true);
    expect(isValidTime('12:00')).toBe(true);
    expect(isValidTime('23:59')).toBe(true);
  });

  it('accepts single-digit hours', () => {
    expect(isValidTime('8:30')).toBe(true);
  });

  it('rejects hour out of range', () => {
    expect(isValidTime('25:00')).toBe(false);
    expect(isValidTime('24:00')).toBe(false);
  });

  it('rejects minute out of range', () => {
    expect(isValidTime('12:60')).toBe(false);
  });

  it('rejects non-time strings', () => {
    expect(isValidTime('abc')).toBe(false);
    expect(isValidTime('')).toBe(false);
    expect(isValidTime('12')).toBe(false);
    expect(isValidTime('12:5')).toBe(false);
  });
});

describe('msUntilNextMidnight', () => {
  it('counts down to the start of the next local day', () => {
    expect(msUntilNextMidnight(new Date(2026, 1, 16, 23, 59, 30))).toBe(30_000);
    expect(msUntilNextMidnight(new Date(2026, 1, 16, 12, 0, 0))).toBe(12 * 60 * 60 * 1000);
  });

  it('waits a full day when called exactly at midnight', () => {
    expect(msUntilNextMidnight(new Date(2026, 1, 17, 0, 0, 0))).toBe(24 * 60 * 60 * 1000);
  });
});

describe('endsAfterStart', () => {
  it('is true for an ordinary period', () => {
    expect(endsAfterStart('08:00', '08:50')).toBe(true);
    expect(endsAfterStart('11:30', '12:20')).toBe(true);
  });

  it('is false when the end is at or before the start', () => {
    expect(endsAfterStart('13:00', '01:50')).toBe(false);
    expect(endsAfterStart('09:00', '09:00')).toBe(false);
    expect(endsAfterStart('23:00', '00:30')).toBe(false);
  });
});

describe('periodTimeIssue', () => {
  const issue = (startTime: string, endTime: string, bellAtStart = true, bellAtEnd = true, bellBeforeEnd = false) =>
    periodTimeIssue({ startTime, endTime, bellAtStart, bellAtEnd, bellBeforeEnd }, 2);

  it('is null for an ordinary period', () => {
    expect(issue('08:00', '08:50')).toBeNull();
    expect(issue('12:00', '12:50')).toBeNull();
    expect(issue('05:00', '05:50')).toBeNull();
  });

  it('flags an end at or before the start', () => {
    expect(issue('13:00', '01:50')).toEqual({ kind: 'endBeforeStart' });
    expect(issue('09:00', '09:00')).toEqual({ kind: 'endBeforeStart' });
  });

  it('flags a bell in the middle of the night, including 12 AM for 12 PM', () => {
    expect(issue('01:00', '01:50')).toEqual({ kind: 'nightBell', time: '01:00' });
    expect(issue('00:30', '01:20')).toEqual({ kind: 'nightBell', time: '00:30' });
    expect(issue('04:59', '05:30')).toEqual({ kind: 'nightBell', time: '04:59' });
  });

  it('ignores early times whose bell is off', () => {
    expect(issue('04:00', '05:30', false, true)).toBeNull();
  });

  it('checks the warning bell time too', () => {
    expect(issue('03:00', '05:01', false, false, true)).toEqual({ kind: 'nightBell', time: '04:59' });
  });

  it('leaves invalid times to the import and engine checks', () => {
    expect(issue('24:20', '25:10')).toBeNull();
  });
});

describe('parseDateKey', () => {
  it('gives local midnight of the date, never the UTC date', () => {
    const d = parseDateKey('2027-11-25');

    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2027, 10, 25, 0]);
  });

  it('round-trips through dateKey', () => {
    for (const key of ['2027-01-01', '2027-02-28', '2028-02-29', '2027-12-31']) {
      expect(dateKey(parseDateKey(key))).toBe(key);
    }
  });
});

describe('addDays', () => {
  it('steps calendar days across month and year ends', () => {
    expect(dateKey(addDays(parseDateKey('2027-12-30'), 3))).toBe('2028-01-02');
    expect(dateKey(addDays(parseDateKey('2027-03-01'), -1))).toBe('2027-02-28');
  });

  it('keeps the local time across a DST change, where stepping 24 hours would not', () => {
    // US DST starts 2027-03-14 and ends 2027-11-07; in any zone the date and
    // the wall-clock time must survive the step. Noon exists on every date in
    // every zone, unlike times near midnight.
    for (const key of ['2027-03-13', '2027-11-06', '2027-03-27', '2027-10-30']) {
      const start = parseDateKey(key);
      start.setHours(12, 30);
      const next = addDays(start, 1);

      expect(dateKey(next)).toBe(dateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)));
      expect([next.getHours(), next.getMinutes()]).toEqual([12, 30]);
    }
  });

  it('does not change the date passed in', () => {
    const d = parseDateKey('2027-05-01');
    addDays(d, 10);

    expect(dateKey(d)).toBe('2027-05-01');
  });
});
