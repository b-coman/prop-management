/**
 * The few words beside each suggested stay saying why it is on the list. Pure, so it can be tested
 * without mounting the panel.
 */
import { differenceInCalendarDays } from 'date-fns';
import type { DateSuggestion } from '@/lib/booking/date-suggestions';

type Translate = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

/**
 * Why this option is on the list, in a few words. Each label describes the option against what the
 * guest asked for, so it has to be TRUE of that option: "Just after" on a stay that starts one day
 * later and overlaps the request was not. Short on purpose - at 360px the line has room for ~30
 * characters beside the price.
 */
export function suggestionLabel(s: DateSuggestion, requestedIn: Date, t: Translate): string {
  const shift = Math.abs(differenceInCalendarDays(s.checkIn, requestedIn));
  switch (s.reason) {
    case 'extend-to-minimum':
      return t('booking.altSameArrival', 'Same arrival');
    case 'shift-earlier-to-minimum':
      return t('booking.altSameDeparture', 'Same departure');
    case 'shorter-stay':
      return t('booking.altShorterStay', 'Shorter stay');
    case 'weekend':
      return t('booking.suggestionFreeWeekend', 'Free weekend');
    case 'earlier-window':
      if (shift === 1) return t('booking.altDayEarlier', 'A day earlier');
      if (shift < 14) return t('booking.altDaysEarlier', '{{days}} days earlier', { days: shift });
      return t('booking.altEarlier', 'Earlier');
    case 'later-window':
    default:
      if (shift === 1) return t('booking.altDayLater', 'A day later');
      if (shift < 14) return t('booking.altDaysLater', '{{days}} days later', { days: shift });
      return t('booking.altLater', 'Later');
  }
}
