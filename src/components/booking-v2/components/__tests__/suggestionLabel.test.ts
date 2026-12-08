/**
 * The label beside each alternative has to be TRUE of that option. The one that prompted this file:
 * 5-8 Jan was offered to someone who asked for 4-6 Jan as "Just after", though it starts one day later
 * and overlaps the request.
 */
import { suggestionLabel } from '../../utils/suggestion-label';
import type { DateSuggestion } from '@/lib/booking/date-suggestions';

const t = (_key: string, fallback: string, vars?: Record<string, string | number>) =>
  Object.entries(vars ?? {}).reduce((out, [k, v]) => out.replace(new RegExp(`{{${k}}}`, 'g'), String(v)), fallback);
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const asked = d(2027, 1, 4);
const option = (checkIn: Date, reason: DateSuggestion['reason']): DateSuggestion =>
  ({ checkIn, checkOut: d(2027, 1, checkIn.getDate() + 3), nights: 3, reason, distanceDays: 0 });

describe('suggestionLabel', () => {
  it('describes a minimum-stay fix by what it keeps', () => {
    expect(suggestionLabel(option(d(2027, 1, 4), 'extend-to-minimum'), asked, t)).toBe('Same arrival');
    expect(suggestionLabel(option(d(2027, 1, 3), 'shift-earlier-to-minimum'), asked, t)).toBe('Same departure');
  });

  it('says how far a shifted stay moved instead of calling an overlap "just after"', () => {
    expect(suggestionLabel(option(d(2027, 1, 5), 'later-window'), asked, t)).toBe('A day later');
    expect(suggestionLabel(option(d(2027, 1, 9), 'later-window'), asked, t)).toBe('5 days later');
    expect(suggestionLabel(option(d(2027, 1, 2), 'earlier-window'), asked, t)).toBe('2 days earlier');
  });

  it('stops counting days once the option is two weeks or more away', () => {
    expect(suggestionLabel(option(d(2027, 1, 25), 'later-window'), asked, t)).toBe('Later');
    expect(suggestionLabel(option(d(2026, 12, 1), 'earlier-window'), asked, t)).toBe('Earlier');
  });
});
