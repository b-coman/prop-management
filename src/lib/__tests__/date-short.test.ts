/** @jest-environment node */
import { formatLongDate, formatLongRange, formatShortDate, formatShortRange, formatWeekdayRange } from '../date-short';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe('formatLongRange', () => {
  it('writes a range inside one month with a plain hyphen', () => {
    expect(formatLongRange(d(2027, 1, 3), d(2027, 1, 10), 'ro')).toBe('3-10 ianuarie');
    expect(formatLongRange(d(2027, 1, 3), d(2027, 1, 10), 'en')).toBe('January 3-10');
  });

  it('names both months across a month boundary', () => {
    expect(formatLongRange(d(2026, 12, 28), d(2027, 1, 3), 'ro')).toBe('28 decembrie - 3 ianuarie');
    expect(formatLongRange(d(2026, 12, 28), d(2027, 1, 3), 'en')).toBe('December 28 - January 3');
  });

  it('never uses an en or em dash', () => {
    expect(formatLongRange(d(2026, 12, 28), d(2027, 1, 3), 'ro')).not.toMatch(/[–—]/);
  });
});

describe('formatLongDate', () => {
  it('follows each language order: day first in Romanian, month first in English', () => {
    expect(formatLongDate(d(2027, 1, 4), 'ro')).toBe('4 ianuarie');
    expect(formatLongDate(d(2027, 1, 4), 'en')).toBe('January 4');
  });
});

describe('formatShortDate', () => {
  it('keeps the conventional Romanian September abbreviation', () => {
    expect(formatShortDate(d(2026, 9, 10), 'ro')).toBe('10 sept');
  });
});

describe('formatShortRange', () => {
  it('writes the month once inside a month', () => {
    expect(formatShortRange(d(2026, 12, 16), d(2026, 12, 18), 'ro')).toBe('16-18 dec');
    expect(formatShortRange(d(2026, 12, 16), d(2026, 12, 18), 'en')).toBe('Dec 16-18');
  });

  it('writes both months across a boundary', () => {
    expect(formatShortRange(d(2026, 12, 30), d(2027, 1, 3), 'ro')).toBe('30 dec - 3 ian');
    expect(formatShortRange(d(2026, 12, 30), d(2027, 1, 3), 'en')).toBe('Dec 30 - Jan 3');
  });
});

describe('formatWeekdayRange', () => {
  it('names the arrival and departure days', () => {
    expect(formatWeekdayRange(d(2027, 1, 4), d(2027, 1, 7), 'ro')).toBe('luni - joi');
    expect(formatWeekdayRange(d(2027, 1, 3), d(2027, 1, 6), 'ro')).toBe('duminică - miercuri');
    expect(formatWeekdayRange(d(2027, 1, 4), d(2027, 1, 7), 'en')).toBe('Monday - Thursday');
  });
});
