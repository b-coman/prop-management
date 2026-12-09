/** @jest-environment node */

// Firestore-backed inputs are mocked: every night free, a flat price, a 2-night minimum. The holiday
// rows are the variable under test, and the occasion logic itself (signals.ts) runs for real.
const mockHolidays = jest.fn();

jest.mock('@/lib/firebaseAdminSafe', () => ({ getAdminDb: jest.fn() }));
jest.mock('@/lib/logger', () => {
  const log = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
  return { loggers: new Proxy({}, { get: () => log }) };
});
jest.mock('@/lib/availability-service', () => ({
  checkAvailabilityWithFlags: jest.fn(async () => ({ isAvailable: true, unavailableDates: [] })),
}));
jest.mock('@/lib/pricing/pricing-with-db', () => ({
  getPropertyWithDb: jest.fn(async () => ({
    baseOccupancy: 2, maxGuests: 7, extraGuestFee: 0, cleaningFee: 0, defaultMinimumStay: 2, pricingConfig: {},
  })),
  getPriceCalendarWithDb: jest.fn(async (_propertyId: string, year: number, month: number) => ({
    year,
    month,
    days: Object.fromEntries(
      Array.from({ length: 31 }, (_, i) => [String(i + 1), { adjustedPrice: 500, minimumStay: 2, prices: { '2': 500 } }]),
    ),
  })),
}));
jest.mock('@/lib/growth/signals', () => ({
  ...jest.requireActual('@/lib/growth/signals'),
  getHolidays: () => mockHolidays(),
}));

import { buildExampleStays } from '../exampleStays';

const AS_OF = new Date('2026-12-09T12:00:00Z');
const FEBRUARY = { kind: 'window' as const, start: '2027-02-08', end: '2027-03-10' };
const WINDOW = { name: 'Vacanta mobila (fereastra)', type: 'school-break', startDate: '2027-02-15', endDate: '2027-03-07', source: 'test' };
const BUCURESTI = { name: 'Vacanta mobila Bucuresti', type: 'school-break', startDate: '2027-02-20', endDate: '2027-02-28', source: 'test' };

describe('buildExampleStays and the February school break', () => {
  beforeEach(() => mockHolidays.mockReset());

  it('never anchors a stay on the ministry window', async () => {
    // The window's first day gave 15-19 Feb 2027, a school week in Bucharest.
    mockHolidays.mockResolvedValue([WINDOW]);
    const stays = await buildExampleStays('p', FEBRUARY, { asOf: AS_OF, maxStays: 4 });
    expect(stays.length).toBeGreaterThan(0);
    expect(stays.filter((s) => s.occasion)).toEqual([]);
  });

  it("offers the week Bucharest chose, once, under the school-break label", async () => {
    mockHolidays.mockResolvedValue([WINDOW, BUCURESTI]);
    const stays = await buildExampleStays('p', FEBRUARY, { asOf: AS_OF, maxStays: 4 });
    const breakStays = stays.filter((s) => s.occasion === 'Vacanța mobilă');
    expect(breakStays).toHaveLength(1);
    expect(breakStays[0]).toMatchObject({ start: '2027-02-20', end: '2027-02-24', nights: 4 });
    expect(breakStays[0].label).toEqual({ ro: 'Vacanța mobilă la munte', en: 'The February school break in the mountains' });
  });

  it('keeps every other school break', async () => {
    mockHolidays.mockResolvedValue([
      { name: 'Vacanta de iarna', type: 'school-break', startDate: '2026-12-23', endDate: '2027-01-10', source: 'test' },
    ]);
    const stays = await buildExampleStays('p', { kind: 'window', start: '2026-12-20', end: '2027-01-15' }, { asOf: AS_OF, maxStays: 4 });
    expect(stays.some((s) => s.occasion === 'Vacanța de iarnă' && s.start === '2026-12-23')).toBe(true);
  });
});
