"use client";

/**
 * DateAlternatives - what the booking page says when it cannot book the chosen dates.
 *
 * About a third of everyone who reaches the booking page lands here, so this is the page's second
 * most-seen state after a price. It has one job: hand the guest a stay they CAN book, with enough
 * information to choose without tapping each option in turn.
 *
 * WHAT IT REPLACED (owner review, 8 Dec 2026, on 4-6 Jan under a 3-night holiday minimum): the same
 * "minimum 3 nights" sentence four times across the page and never the reason, three alternatives
 * that all said "3 nopti" and nothing else - not the price, the one thing that differed between them
 * - a "Just after" label on a stay that overlapped the one asked for, a booked-calendar icon over
 * dates that were free, and a WhatsApp message that told the owner the dates "show as taken".
 *
 * NOW: one heading that says what the problem is and, for a minimum, the period it applies to; the
 * nearest free stays, each with its real total from the pricing API; and a person to ask. The
 * heading names a period only when the minimum is above the property's default: the default is the
 * general rule, and dressing it up as a period would be noise (owner, 8 Dec).
 *
 * WHERE IT RENDERS. Once, straight under the date picker, on every width - the slot where the price
 * summary appears once dates are bookable, so the answer to a date choice always lands in the same
 * place. On desktop the workspace column beside it shows the house (photo, cancellation, payment,
 * reviews) instead of a form. WhatsApp and Call sit inside the panel on desktop only (`withTalk`);
 * narrower screens have them pinned in the sticky bar.
 *
 * A desktop-only placement in the workspace column was tried first (8 Dec). There the ~670px column
 * left ~500px of empty space inside each option row, and the column ended ~400px above the left one.
 *
 * MULTI-PROPERTY. Everything comes from the booking context: the property's default minimum, its
 * per-night minimums and calendar, its pricing. Nothing here knows which property it is on.
 */
import React, { useId, useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { addDays, differenceInCalendarDays, format, isSameDay } from 'date-fns';
import { useBooking } from '../contexts';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/contexts/CurrencyContext';
import { trackUiEvent } from '@/lib/tracking';
import { formatShortRange, formatLongDate, formatLongRange, formatWeekdayRange } from '@/lib/date-short';
import {
  buildDateSuggestions,
  minimumStayPeriod,
  type DateSuggestion,
} from '@/lib/booking/date-suggestions';
import { readRefusal } from '../utils/refusal';
import { suggestionLabel } from '../utils/suggestion-label';
import { useStayQuotes, stayQuoteKey, type StayToQuote } from '../hooks/useStayQuotes';
import { TalkActions } from './GuestContactActions';
import type { CurrencyCode } from '@/types';

const localYmd = (d: Date) => format(d, 'yyyy-MM-dd');
const atNoonUtc = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0));

export function DateAlternatives({ withTalk = false, className = '' }: { withTalk?: boolean; className?: string }) {
  const {
    property,
    checkInDate,
    checkOutDate,
    unavailableDates,
    minimumStays,
    pricingError,
    adults,
    children,
    guestCount,
    setCheckInDate,
    setCheckOutDate,
    fetchPricing,
  } = useBooking();
  const { t, currentLang } = useLanguage();
  const { formatPrice, convertToSelectedCurrency } = useCurrency();
  const headingId = useId();

  const refusal = readRefusal(pricingError);
  const defaultMinStay = property?.defaultMinimumStay || 1;

  // Date alternatives answer a DATE problem only. An occupancy refusal or a failed request used to get
  // three other date ranges too, which cannot fix either.
  const suggestions = useMemo(() => {
    if (!refusal || refusal.kind === 'other' || !checkInDate || !checkOutDate) return [];
    return buildDateSuggestions({
      checkIn: checkInDate,
      checkOut: checkOutDate,
      unavailableDates: unavailableDates || [],
      minStay: defaultMinStay,
      minStayByNight: minimumStays,
    });
  }, [refusal?.kind, checkInDate, checkOutDate, unavailableDates, minimumStays, defaultMinStay]); // eslint-disable-line react-hooks/exhaustive-deps

  const stays: StayToQuote[] = useMemo(
    () => suggestions.map((s) => ({ checkIn: localYmd(s.checkIn), checkOut: localYmd(s.checkOut) })),
    [suggestions],
  );
  const quotes = useStayQuotes(property?.slug, stays, adults, children);
  const quoteFor = (i: number) => (property?.slug ? quotes[stayQuoteKey(property.slug, stays[i], adults, children)] : undefined);

  // A stay the pricing API now calls unavailable was sold after the calendar loaded: drop it rather
  // than offer something that refuses on the next tap.
  const options = suggestions
    .map((s, i) => ({ s, quote: quoteFor(i), index: i }))
    .filter(({ quote }) => quote?.status !== 'unavailable');
  const anyPriced = options.some(({ quote }) => quote?.status === 'priced');

  if (!refusal || !checkInDate || !checkOutDate) return null;

  const heading = (() => {
    if (refusal.kind === 'other') {
      // A failed request or an occupancy refusal. The server's own wording goes underneath, small: it
      // can be English on a Romanian page ("Too many requests..."), and as the panel heading it read
      // like the page itself had broken.
      return t('booking.checkFailed', "We couldn't check these dates.");
    }
    if (refusal.kind === 'min-stay') {
      const nights = refusal.nights;
      if (!nights) return t('booking.minStayLonger', 'These dates need a longer stay.');
      if (nights <= defaultMinStay) {
        return t('booking.minStayGeneral', 'The minimum stay is {{nights}} nights.', { nights });
      }
      const period = minimumStayPeriod({
        checkIn: checkInDate,
        checkOut: checkOutDate,
        unavailableDates: unavailableDates || [],
        minStay: defaultMinStay,
        minStayByNight: minimumStays,
      });
      if (period && period.nights === nights) {
        if (isSameDay(period.first, period.last)) {
          return t('booking.minStayOn', 'The minimum stay on {{date}} is {{nights}} nights.', {
            date: formatLongDate(period.first, currentLang),
            nights,
          });
        }
        return t('booking.minStayPeriod', 'The minimum stay for {{range}} is {{nights}} nights.', {
          range: formatLongRange(period.first, period.last, currentLang),
          nights,
        });
      }
      return t('booking.minStayTheseDates', 'The minimum stay for these dates is {{nights}} nights.', { nights });
    }
    // Taken. Say how much of the stay is gone: "all of it" and "one night in the middle" call for
    // different decisions, and the calendar already knows which.
    const requested = differenceInCalendarDays(checkOutDate, checkInDate);
    let taken = 0;
    for (let i = 0; i < requested; i++) {
      const night = addDays(checkInDate, i);
      if ((unavailableDates || []).some((u) => isSameDay(u, night))) taken++;
    }
    const range = formatLongRange(checkInDate, checkOutDate, currentLang);
    if (taken >= requested) return t('booking.takenAll', '{{range}} is already booked.', { range });
    if (taken > 0) return t('booking.takenSome', 'Some nights in {{range}} are already booked.', { range });
    return t('booking.takenUnknown', 'These dates are no longer free.');
  })();

  const choose = (s: DateSuggestion, position: number) => {
    const checkIn = atNoonUtc(s.checkIn);
    const checkOut = atNoonUtc(s.checkOut);
    setCheckInDate(checkIn);
    setCheckOutDate(checkOut);
    // Carries WHICH kind of alternative was taken: "same arrival" and "a day later" are different
    // concessions, and people will not accept them equally.
    trackUiEvent('suggestion_click', {
      suggestion_reason: s.reason,
      suggestion_position: position,
      stay_nights: s.nights,
      stay_dates: `${checkIn.toISOString().slice(0, 10)}_${checkOut.toISOString().slice(0, 10)}`,
    });
  };

  const nightsLabel = (n: number) => `${n} ${n === 1 ? t('booking.night', 'night') : t('booking.nights', 'nights')}`;

  return (
    <section aria-labelledby={headingId} className={className}>
      {/* text-balance: in the ~420px desktop column the heading wraps, and unbalanced it left "3 nopți."
          alone on the second line. */}
      <h2 id={headingId} className="text-balance text-[15px] font-semibold leading-snug text-foreground md:text-base lg:text-lg">
        {heading}
      </h2>

      {refusal.kind === 'other' && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm text-muted-foreground">
            {refusal.message.startsWith('booking.') ? t(refusal.message.split(':')[0], refusal.message) : refusal.message}
          </p>
          <button
            type="button"
            onClick={() => fetchPricing()}
            className="text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {t('common.retry', 'Retry')}
          </button>
        </div>
      )}

      {refusal.kind !== 'other' && (options.length > 0 ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('booking.altLead', 'The closest free dates:')}
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {options.map(({ s, quote, index }, position) => (
              <button
                key={`${stays[index].checkIn}_${stays[index].checkOut}`}
                type="button"
                onClick={() => choose(s, position + 1)}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <CalendarDays className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    {formatShortRange(s.checkIn, s.checkOut, currentLang)}
                  </span>
                  {/* Truncated on phones, wrapped on desktop: with the day names added, the longest
                      reason ("duminică - miercuri · Cu 12 zile mai târziu") outgrows the 1024px column. */}
                  <span className="truncate text-xs text-muted-foreground lg:whitespace-normal">
                    {/* The day names on desktop only: on a 360px phone they push the reason past the
                        width beside the price. For a leisure stay they decide more than the numbers do. */}
                    {/* Two unbreakable phrases with an ordinary space between them, so a narrow desktop
                        column breaks between the day names and the reason, never inside either. */}
                    <span className="hidden lg:inline">
                      <span className="whitespace-nowrap">{formatWeekdayRange(s.checkIn, s.checkOut, currentLang)} ·</span>{' '}
                    </span>
                    <span className="lg:whitespace-nowrap">{suggestionLabel(s, checkInDate, t)}</span>
                  </span>
                </span>
                {/* Price over nights, mirroring dates over reason on the left: the row reads as two
                    aligned lines instead of three facts on one. The night count moved here because
                    on the left it pushed the reason past the width of a phone. */}
                <span className="flex flex-shrink-0 flex-col items-end gap-0.5">
                  {quote?.status === 'priced' ? (
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {formatPrice(convertToSelectedCurrency(quote.total, quote.currency as CurrencyCode))}
                    </span>
                  ) : !quote || quote.status === 'loading' ? (
                    <span aria-hidden="true" className="h-4 w-16 animate-pulse rounded bg-muted" />
                  ) : null}
                  <span className="text-xs text-muted-foreground">{nightsLabel(s.nights)}</span>
                </span>
              </button>
            ))}
          </div>
          {anyPriced && (
            <p className="mt-3 text-xs text-muted-foreground">
              {guestCount === 1
                ? t('booking.altPricesNoteOne', 'Total prices for 1 guest, all taxes included.')
                : t('booking.altPricesNote', 'Total prices for {{guests}} guests, all taxes included.', { guests: guestCount })}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          {t('booking.altNone', 'No free dates nearby.')}
        </p>
      ))}

      {withTalk && (
        // Desktop only: phones and tablets have WhatsApp and Call pinned in the sticky bar, and a second
        // copy mid-page would be the "five equals" the GuestContactActions hierarchy note warns about.
        <div className="mt-5 hidden flex-col gap-3 border-t border-border pt-4 lg:flex">
          <p className="text-sm text-muted-foreground">
            {refusal.kind === 'min-stay'
              ? t('booking.askAQuestion', 'Have a question? Message us.')
              : t('booking.askWhatIsFree', "Or ask us, we'll tell you what's free.")}
          </p>
          <TalkActions
            position="unavailable_dates"
            variant={refusal.kind === 'min-stay' ? 'min-stay' : 'unavailable'}
          />
        </div>
      )}
    </section>
  );
}
