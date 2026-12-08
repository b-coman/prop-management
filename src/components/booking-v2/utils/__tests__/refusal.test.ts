/** @jest-environment node */
import { readRefusal } from '../refusal';

describe('readRefusal', () => {
  it('reads a minimum-stay refusal with its number', () => {
    expect(readRefusal('booking.minimumStayRequiredFromDate:3')).toEqual({ kind: 'min-stay', nights: 3 });
  });

  it('keeps a minimum-stay refusal a minimum-stay refusal even without the number', () => {
    // Falling through to "taken" here would put "these dates are booked" over free dates.
    expect(readRefusal('booking.minimumStayRequiredFromDate')).toEqual({ kind: 'min-stay', nights: 0 });
  });

  it('reads every taken-dates key as taken', () => {
    expect(readRefusal('booking.unavailableDatesEnhanced:2')).toEqual({ kind: 'taken' });
    expect(readRefusal('booking.oneUnavailableDate')).toEqual({ kind: 'taken' });
    expect(readRefusal('booking.datesUnavailable')).toEqual({ kind: 'taken' });
  });

  it('treats anything else as a message, not a date problem', () => {
    expect(readRefusal('Maximum 7 guests')).toEqual({ kind: 'other', message: 'Maximum 7 guests' });
    expect(readRefusal(null)).toBeNull();
    expect(readRefusal('')).toBeNull();
  });
});
