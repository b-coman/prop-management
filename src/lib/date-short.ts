/**
 * Short dates, written the way the reader writes them.
 *
 * TWO THINGS date-fns gets wrong for this audience, both of them visible on the phone:
 *
 *   1. ORDER. `format(d, 'MMM d')` yields "sep 10". Romanian puts the day first - "10 sep" - and the
 *      booking page was showing the reversed form in its most-read element, the collapsed date strip.
 *   2. SEPTEMBER. date-fns's `ro` locale abbreviates every month to three letters, so septembrie
 *      becomes "sep". The conventional Romanian abbreviation is "sept."; the rest of its table already
 *      matches (ian, feb, mar, apr, mai, iun, iul, aug, oct, noi, dec), so this differs in one month
 *      only - which is exactly the month this property is currently selling.
 *
 * English keeps "MMM d" (Sep 10), which is right for it.
 */
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';

/** Conventional Romanian month abbreviations. Only `sept` differs from date-fns's `ro` table. */
const RO_SHORT_MONTHS = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sept', 'oct', 'noi', 'dec'];

/** "10 sept" in Romanian, "Sep 10" in English. */
export function formatShortDate(date: Date, lang: string): string {
  if (lang === 'ro') return `${date.getDate()} ${RO_SHORT_MONTHS[date.getMonth()]}`;
  return format(date, 'MMM d');
}

/**
 * A date inside a sentence: "4 ianuarie" in Romanian, "January 4" in English - the same order each
 * language already uses in the short form above, so a heading and the list under it agree.
 */
export function formatLongDate(date: Date, lang: string): string {
  return lang === 'ro' ? format(date, 'd MMMM', { locale: ro }) : format(date, 'MMMM d');
}

/**
 * A date range inside a sentence: "3-10 ianuarie" / "January 3-10", or across a month "28 decembrie -
 * 3 ianuarie" / "December 28 - January 3". A plain hyphen, never an en dash (owner's rule for all
 * guest-facing text). No year: these are always dates in the coming months.
 */
export function formatLongRange(start: Date, end: Date, lang: string): string {
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (!sameMonth) return `${formatLongDate(start, lang)} - ${formatLongDate(end, lang)}`;
  if (lang === 'ro') return `${start.getDate()}-${formatLongDate(end, lang)}`;
  return `${formatLongDate(start, lang)}-${end.getDate()}`;
}

/**
 * A stay as a short range for a list row: "16-18 dec", or "30 dec - 3 ian" across a month. English
 * keeps its month-first order: "Dec 16-18", "Dec 30 - Jan 3". The month is written once when both
 * dates share it, which is what lets a column of these be scanned at a glance.
 */
export function formatShortRange(start: Date, end: Date, lang: string): string {
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (!sameMonth) return `${formatShortDate(start, lang)} - ${formatShortDate(end, lang)}`;
  if (lang === 'ro') return `${start.getDate()}-${formatShortDate(end, lang)}`;
  return `${formatShortDate(start, lang)}-${end.getDate()}`;
}

/**
 * The days of the week a stay runs: "luni - joi" / "Monday - Thursday". For a leisure stay the day
 * names decide more than the numbers do (a Friday arrival and a Sunday one are different trips), and
 * "4-7 ian" alone does not say which days those are.
 */
export function formatWeekdayRange(start: Date, end: Date, lang: string): string {
  const day = (d: Date) => (lang === 'ro' ? format(d, 'EEEE', { locale: ro }) : format(d, 'EEEE'));
  return `${day(start)} - ${day(end)}`;
}
