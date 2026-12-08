/**
 * BookingPageV2.6 - Enhanced UX with Tab-Based Forms and Improved Visual Hierarchy
 * 
 * @file-status: ACTIVE
 * @v2-role: CORE - Main container for V2 booking page
 * @created: 2025-05-31
 * @updated: 2025-09-06 (V2.6 - Tab-based forms, improved layout, fixed language consistency)
 * @description: Orchestrates the complete V2 booking experience with simplified
 *               state management and preserved working components.
 *               V2.3 adds two-column desktop layout with sticky summary.
 *               V2.4 adds simple booking header with back navigation, currency and language selectors.
 *               V2.5 removes redundant property title, fixes hold fee currency conversion.
 *               V2.6 implements tab-based form navigation, better visual hierarchy, and language consistency.
 * @dependencies: BookingProvider, existing form components, pricing display, CurrencyContext
 * @replaces: src/app/booking/check/[slug]/booking-client-layout.tsx (partially)
 * @v2.6-changes: Tab-based forms, compact date/guest selector, enhanced pricing summary, smooth transitions
 */

"use client";

import React, { useEffect, useState, useRef, useMemo, memo } from 'react';
import { BookingProvider } from '../contexts';
import { DateAndGuestSelector, MobilePriceDrawer, MobileDateSelectorWrapper, TalkActions, OtaAlternatives, CallIconButton, BookingEntryPanel, BookingReassurance } from '../components';
import { StickyBottomBar } from '@/components/ui/sticky-bottom-bar';
import { reconcileRoundedAmounts } from '@/lib/pricing/display-rounding';
import type { BookingReassuranceReview } from '../components';
import type { OtaLink, EntryStay } from '../components';
import { ContactFormV2, HoldFormV2, BookingFormV2 } from '../forms';
import type { Property, CurrencyCode } from '@/types';
import { loggers } from '@/lib/logger';
import { ArrowLeft, Calendar, CalendarX2, ChevronDown, ChevronRight, Clock, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { CurrencySwitcherSimple } from '@/components/currency-switcher-simple';
import { LanguageSelector } from '@/components/language-selector';
import { trackBeginCheckout, trackGenerateLead, trackUiEvent } from '@/lib/tracking';
import { getAttributionFromCookies } from '@/lib/utm';
import { useLanguage } from '@/hooks/useLanguage';
import { useTheme } from '@/contexts/ThemeContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

import { useBooking } from '../contexts';
import { useCurrency } from '@/contexts/CurrencyContext';
import { format, parseISO } from 'date-fns';
import { ro } from 'date-fns/locale';
import { RenderTracker } from '@/components/debug/RenderTracker';

// Memoized components for dynamic booking summary (copied from DateAndGuestSelector)
const BookingSummaryText = memo(function BookingSummaryText({ 
  nights, 
  guests,
  t 
}: { 
  nights: number; 
  guests: number;
  t: (key: string, fallback: string, options?: any) => string;
}) {
  return (
    <h2 className="text-lg font-semibold">
      {t('booking.bookingSummary', "You're booking a {{nights}}-night stay for {{guests}} {{guestLabel}}", {
        nights,
        guests,
        guestLabel: guests === 1 ? t('booking.guest', 'guest') : t('booking.guests', 'guests')
      })}
    </h2>
  );
});

const DateRangeDisplay = memo(function DateRangeDisplay({ 
  checkInDate, 
  checkOutDate,
  t,
  currentLang,
  short = false
}: { 
  checkInDate: Date | null; 
  checkOutDate: Date | null; 
  t: (key: string, fallback: string, options?: any) => string;
  currentLang: string;
  /**
   * Day names only, for the phone. The collapsed strip above it already says "sep 7-sep 10", so
   * repeating the dates here spent a second line restating them. What the strip cannot tell you is
   * that those dates are a Monday and a Thursday, and weekdays are how people work out whether a
   * stay fits their week. So the short form drops what is already on screen and keeps what is not.
   */
  short?: boolean;
}) {
  if (!checkInDate || !checkOutDate) return null;
  
  const locale = currentLang === 'ro' ? ro : undefined;

  if (short) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('booking.arrivingLeavingShort', 'Arriving {{arrivalDay}}, leaving {{departureDay}}', {
          arrivalDay: format(checkInDate, 'EEEE', { locale }),
          departureDay: format(checkOutDate, 'EEEE', { locale })
        })}
      </p>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">
      {t('booking.arrivingLeaving', 'Arriving {{arrivalDate}} and leaving {{departureDate}}', {
        arrivalDate: format(checkInDate, "EEEE, MMMM d", { locale }),
        departureDate: format(checkOutDate, "EEEE, MMMM d", { locale })
      })}
    </p>
  );
});

interface BookingPageV2Props {
  property: Property;
  initialCurrency?: CurrencyCode;
  initialLanguage?: string;
  themeId?: string;
  className?: string;
  /** The property's own OTA listings, resolved server-side from the `channels` collection. */
  otaLinks?: OtaLink[];
  /**
   * Real, calendar-valid, priced openings for the no-dates entry state. Resolved server-side
   * (`buildExampleStays`) because it reads availability + price calendars with the Admin SDK, and
   * empty whenever the visitor already arrived with dates or there is nothing honest to offer.
   */
  entryStays?: EntryStay[];
  /**
   * The three things an OTA listing says and this page did not. All resolved server-side from the
   * property's own documents, all optional: each renders only if that property actually has it.
   */
  cancellationPolicy?: string | null;
  ratings?: { average: number; count: number } | null;
  review?: BookingReassuranceReview | null;
  /**
   * The property's hero image. The route has fetched this since long before V2 and hands it to
   * BookingClientLayout, which injects it into this component with an untyped `cloneElement` —
   * where, undeclared, it was silently dropped. So it was a Firestore read paid for on every
   * booking page load and never rendered. Declared here and passed explicitly by the route now;
   * the clone injection still supplies the same value, so both routes agree.
   */
  heroImage?: string | null;
}

// Internal component that uses the booking context
function BookingPageContent({ className, otaLinks = [], entryStays = [], cancellationPolicy, ratings, review, heroImage }: {
  className?: string;
  otaLinks?: OtaLink[];
  entryStays?: EntryStay[];
  cancellationPolicy?: string | null;
  ratings?: { average: number; count: number } | null;
  review?: BookingReassuranceReview | null;
  heroImage?: string | null;
}) {
  const {
    property,
    checkInDate,
    checkOutDate,
    guestCount,
    adults,
    children,
    pricing,
    isLoadingPricing,
    pricingError,
    selectedAction,
    setSelectedAction
  } = useBooking();
  
  const { formatPrice, convertToSelectedCurrency, selectedCurrency, setDefaultCurrency } = useCurrency();

  /**
   * The desktop breakdown, reconciled to the total. Same defect as the mobile drawer - formatPrice
   * rounds every figure, so independently rounded lines need not sum to the independently rounded
   * total - but worse here, because this panel renders ONE LINE PER NIGHT. A fortnight is fourteen
   * roundings before the fees are even added, so the gap grows with the length of the stay. The
   * total is what is charged and is never adjusted; the lines are. See display-rounding.ts.
   */
  const desktopBreakdown = useMemo(() => {
    if (!pricing) return null;
    const convert = (v: number) => convertToSelectedCurrency(v, pricing.currency);

    const nightEntries = pricing.dailyRates && Object.keys(pricing.dailyRates).length > 0
      ? Object.entries(pricing.dailyRates).sort(([a], [b]) => a.localeCompare(b))
      : null;

    // Exactly the rows the JSX below renders, in the order it renders them.
    const rows: number[] = nightEntries
      ? nightEntries.map(([, rate]) => convert(rate as number))
      : [convert(pricing.accommodationTotal || pricing.basePrice || pricing.baseRate || 0)];
    const hasCleaning = pricing.cleaningFee > 0;
    const hasExtraGuest = !!(pricing.extraGuestFeeTotal && pricing.extraGuestFeeTotal > 0);
    const hasTaxes = !!(pricing.taxes && pricing.taxes > 0);
    /**
     * THE DISCOUNT ROWS, which this panel never had. A 14-night stay here earns a 30% length-of-stay
     * discount: rates 7836 + cleaning 200 against a total of 5685. The rows were therefore already
     * out by 2351 lei with nothing on screen to explain it - not a rounding problem, a missing row,
     * and a missing row that happens to be the best news in the breakdown. Reconciling without them
     * would have been far worse than the bug it was fixing: the residual would have been spread
     * across the nights, quietly rewriting a 525 lei night as 357.
     */
    const losDiscount = pricing.lengthOfStayDiscount && pricing.lengthOfStayDiscount.discountAmount > 0
      ? pricing.lengthOfStayDiscount.discountAmount : 0;
    const couponDiscount = pricing.couponDiscount && pricing.couponDiscount.discountAmount > 0
      ? pricing.couponDiscount.discountAmount : 0;

    if (hasCleaning) rows.push(convert(pricing.cleaningFee));
    if (hasExtraGuest) rows.push(convert(pricing.extraGuestFeeTotal!));
    if (hasTaxes) rows.push(convert(pricing.taxes!));
    if (losDiscount > 0) rows.push(-convert(losDiscount));
    if (couponDiscount > 0) rows.push(-convert(couponDiscount));

    const fixed = reconcileRoundedAmounts(rows, convert(pricing.totalPrice || pricing.total));

    let i = nightEntries ? nightEntries.length : 1;
    return {
      nightEntries,
      nights: fixed.slice(0, i),
      cleaning: hasCleaning ? fixed[i++] : 0,
      extraGuest: hasExtraGuest ? fixed[i++] : 0,
      taxes: hasTaxes ? fixed[i++] : 0,
      losDiscount: losDiscount > 0 ? fixed[i++] : 0,
      couponDiscount: couponDiscount > 0 ? fixed[i++] : 0,
      // Required on the type when the discount exists, and the row only renders when it does;
      // the fallback is purely to keep the value a `number` for the translation options.
      losPercentage: pricing.lengthOfStayDiscount?.discountPercentage ?? 0,
      couponCode: pricing.couponDiscount?.code,
      couponPercentage: pricing.couponDiscount?.discountPercentage,
    };
  }, [pricing, convertToSelectedCurrency]);
  const { t, currentLang } = useLanguage();

  // Apply the property's default currency, exactly as a property page does (property-page-renderer).
  // The booking route never did this, so landing DIRECTLY on a booking link — an ad, a shared link, a
  // bookmark — left the CurrencyContext at its initial 'USD' and a Romanian guest was quoted "US$401"
  // instead of "1,838 lei". setDefaultCurrency still honours an explicit user choice and the
  // timezone rule (Europe/Bucharest → RON, elsewhere → EUR), so this only fills in the missing default.
  useEffect(() => {
    if (property?.baseCurrency) {
      setDefaultCurrency(property.baseCurrency);
    }
  }, [property?.baseCurrency, setDefaultCurrency]);
  const [activeTab, setActiveTab] = useState<'book' | 'hold' | 'contact'>('book');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formStatus, setFormStatus] = useState<{
    show: boolean;
    type: 'success' | 'error';
    message: string;
  }>({ show: false, type: 'success', message: '' });

  // Check if we have valid booking data
  const hasValidDates = checkInDate && checkOutDate;
  const hasValidPricing = !!(pricing && pricing.totalPrice > 0);
  const canShowBookingOptions = !!(hasValidDates && hasValidPricing);

  // Has the pricing question actually been ANSWERED yet?
  //
  // `!isLoadingPricing` was standing in for this, and it is not the same thing. The provider resets
  // to `{pricing:null, error:null, loading:false}` on every date/guest change and only flips
  // `loading` after a 500ms debounce — so there is always a window, at least half a second wide and
  // wider on a slow connection, where nothing is loading and nothing is known. Everything keyed off
  // `!isLoadingPricing` read that window as "we asked, and the answer is no".
  //
  // Measured on the live page 19 Aug: changing the guest count from 3 to 5 put "Datele Nu Sunt
  // Disponibile" on screen in red for two full seconds before the price arrived. On the booking page.
  // A settled answer is a price OR an error, never the absence of both.
  const hasPricingAnswer = !!(pricing || pricingError);

  // A stay refused for being too SHORT is not "unavailable". The dates are free and only the length
  // fails the minimum, so "these dates are unavailable" read as "already booked" and turned people
  // away from dates they could have had (4-6 Jan 2027 under a 3-night holiday minimum, 8 Dec). The
  // number comes from the refusal itself, so the heading and the refusal can never disagree.
  const shortStayMinimum = pricingError?.startsWith('booking.minimumStay')
    ? parseInt(pricingError.split(':')[1] ?? '', 10) || null
    : null;

  // The page has answered "no" to the chosen dates, for whatever reason.
  const datesRefused = !!(hasValidDates && !isLoadingPricing && hasPricingAnswer && !hasValidPricing);

  const propertyName = typeof property.name === 'string' ? property.name : property.name.en;
  
  // Calculate nights for display
  const numberOfNights = checkInDate && checkOutDate 
    ? Math.ceil((checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24))
    : 0;

  // Every paid click lands on this page, and until now GA4 saw nothing of it: not the arrival, not the
  // price quoted, not whether the dates were even bookable. `begin_checkout` sits inside the form's
  // onSubmit, which is the last step, so the entire middle of the funnel was dark. This fires once per
  // outcome, as soon as pricing resolves, carrying what the visitor was actually shown — the number
  // they either accepted or left over.
  const reportedOutcome = useRef<string | null>(null);
  useEffect(() => {
    if (!hasValidDates || isLoadingPricing || !hasPricingAnswer) return;
    // The provider signals a BUSINESS answer and a TECHNICAL failure through the same `pricingError`
    // field, distinguished only by shape: a business answer is a translation key
    // (`booking.datesUnavailable`, `booking.minimumStayRequiredFromDate:3`), a failure is a raw
    // message. Reporting both as 'error' would have hidden the two numbers actually worth acting on
    // — dates already taken (a calendar problem) and stays too short (a min-stay rule you set).
    const outcome = !pricingError
      ? hasValidPricing ? 'priced' : 'unavailable'
      : pricingError.startsWith('booking.minimumStay') ? 'minimum_stay'
      : pricingError.startsWith('booking.') ? 'unavailable'
      : 'error';
    if (reportedOutcome.current === outcome) return;
    reportedOutcome.current = outcome;
    trackUiEvent('booking_page_view', {
      booking_outcome: outcome,
      value: hasValidPricing ? pricing!.totalPrice : undefined,
      currency: hasValidPricing ? pricing!.currency : undefined,
      stay_dates: `${checkInDate!.toISOString().slice(0, 10)}_${checkOutDate!.toISOString().slice(0, 10)}`,
      stay_nights: numberOfNights,
      stay_guests: guestCount,
    });
  }, [hasValidDates, isLoadingPricing, hasPricingAnswer, pricingError, hasValidPricing, pricing, checkInDate, checkOutDate, numberOfNights, guestCount]);

  // WHICH form did they start, and did they finish it?
  //
  // The page tracked arriving (`booking_page_view`), picking a tab (`select_booking_action`) and
  // SUBMITTING (`begin_checkout` / `generate_lead`) — and nothing in between. So on 22 Aug, when one
  // visitor opened the contact form and never sent it, there was no way to tell whether they typed a
  // word or bounced off the first field. With 15 people reaching this page, 1 picking an action and
  // 0 submitting, "did they try and give up?" was exactly the unanswerable question.
  //
  // Fires on the first real input inside a form, once per form per page life. `onInputCapture` on the
  // wrapper catches any field without each form component having to know it is being measured.
  const formStarted = useRef<Record<string, boolean>>({});
  const reportFormStart = (which: 'book' | 'hold' | 'contact') => {
    if (formStarted.current[which]) return;
    formStarted.current[which] = true;
    trackUiEvent('form_start', {
      booking_action: which,
      value: hasValidPricing ? pricing!.totalPrice : undefined,
      currency: hasValidPricing ? pricing!.currency : undefined,
      stay_nights: numberOfNights,
      stay_guests: guestCount,
    });
  };

  // Handle tab click and set selected action
  const handleTabClick = (tab: 'book' | 'hold' | 'contact') => {
    setActiveTab(tab);
    setSelectedAction(tab);
    // Deliberately NOT fired by the auto-select effect below: that one picks 'book' on the visitor's
    // behalf, and counting it as a choice would drown out the real signal. `contact` in particular is
    // a visitor saying they want to talk rather than transact, which is worth knowing.
    trackUiEvent('select_booking_action', {
      booking_action: tab,
      value: hasValidPricing ? pricing!.totalPrice : undefined,
      stay_nights: numberOfNights,
      stay_guests: guestCount,
    });
  };

  // Auto-select Book Now when pricing becomes available
  useEffect(() => {
    if (canShowBookingOptions && !selectedAction) {
      setSelectedAction('book');
      setActiveTab('book');
    }
  }, [canShowBookingOptions, selectedAction, setSelectedAction]);

  return (
    <div className="min-h-screen bg-background">
      {/* 🔍 DIAGNOSTIC COMPONENT - Track re-renders */}
      <RenderTracker name="BookingPageV2-Content" data={{ currentLang, propertyName }} />
      {/* Mobile Header - Arrow + Property + Currency/Language */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border md:hidden">
        <div className="container px-4 py-3">
          <div className="flex items-center justify-between">
            {/* Left: Arrow + Property Name */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {/* `min-w-0` + `overflow-hidden` on the LINK, not just on its parent. A flex item
                  defaults to `min-width:auto`, which sizes it to its content and lets it refuse to
                  shrink — so this link measured 190px inside a 132px slot and the property name ran
                  straight underneath the phone icon (44px of overlap, every width, measured on
                  production 31 Aug). `truncate` on the span could never fire because the span was
                  never constrained. Constrain the chain and the ellipsis does its job. */}
              <Link
                href={`/properties/${property.slug}`}
                className="group flex min-w-0 items-center gap-2 overflow-hidden text-sm text-muted-foreground hover:text-foreground transition-colors duration-200"
              >
                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1 flex-shrink-0" />
                <span className="min-w-0 truncate text-sm font-medium text-foreground">{propertyName}</span>
              </Link>
            </div>

            {/* Right: Call + Currency + Language */}
            <div className="flex flex-shrink-0 items-center gap-1 ml-2">
              <CallIconButton />
              <CurrencySwitcherSimple variant="booking" />
              <LanguageSelector variant="booking" />
            </div>
          </div>
        </div>
      </div>


      {/* Desktop Header */}
      <div className="hidden md:block border-b border-border bg-background">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <Link 
              href={`/properties/${property.slug}`}
              className="group inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors duration-200"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              <span>{t('navigation.backTo', 'Back to {{property}}', { property: propertyName })}</span>
            </Link>
            <div className="flex items-center gap-3">
              <CurrencySwitcherSimple variant="booking" />
              <LanguageSelector variant="booking" />
            </div>
          </div>
        </div>
      </div>

      {/* A LANDMARK AND A LEVEL-ONE HEADING, neither of which this page had. Measured on the live
          page: no <main> anywhere in the document, and the whole heading tree was two h3s — one of
          them display:none on mobile — so the only real heading a phone reader met was "Informații
          Oaspete", arriving at level three under nothing. The h1 is sr-only because a visible one
          would push the date picker down, which is the fold mistake this page has already made
          once; the name of the page is not information a sighted visitor is missing. Reuses
          `booking.checkAvailabilityAndBook`, already translated — no new string. */}
      {/* pb-32 was the clearance for the fixed bar, and it was already only 10px clear of it
          (measured 118px of bar against 128px of padding at 393px). The bar is now taller by the
          safe-area inset it should always have had, so the clearance has to carry the same term or
          the last 24px of the page hides under the home indicator. */}
      <main className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 pb-[calc(8rem+env(safe-area-inset-bottom))] lg:pb-8 ${className ?? ''}`}>
        <h1 className="sr-only">
          {t('booking.checkAvailabilityAndBook', 'Check Availability & Book')} - {propertyName}
        </h1>
        {/* V2.7 Reorganized Layout: Control Panel (Left) + Workspace (Right) */}
      <div className="grid lg:grid-cols-5 gap-6 lg:gap-8">
        {/* Left Column: 40% - Control Panel (Date/Guest + Price + Actions) */}
        <div className="lg:col-span-2">
          {/* MOBILE, NO DATES: the openings come FIRST, above the picker.
              Someone who arrived without dates is better served by two real priced windows than by
              three empty fields, and the old order made them scroll past a form to reach the offer.
              The picker follows as the "or choose your own" fallback, which is what the lead-in
              underneath says. Card-less here on purpose: at the top of the page this is the content,
              not a panel, and dropping the card frame buys back ~40px on a viewport that has none to
              spare. Desktop keeps the boxed version in its workspace column. */}
          {!canShowBookingOptions && !hasValidDates && (
            <div className={`lg:hidden ${entryStays.length > 0 ? '' : 'mb-4'}`}>
              <BookingEntryPanel stays={entryStays} />
              {/* A heading, not a floating caption. Centred and grey between two blocks it belonged
                  to neither and read as a stray line; matched to "Câteva date libere acum" above it,
                  it titles the picker underneath and the page gains a second labelled section. The
                  suggestions are the shortcut, but the DECISION is made in the picker, so the picker
                  gets a name. */}
              {entryStays.length > 0 && (
                <h2 className="mb-2 mt-6 text-sm font-semibold text-foreground">
                  {t('booking.entryPickOwn', 'Looking for something else? Pick your dates')}
                </h2>
              )}
            </div>
          )}

          {/* Date & Guest Selection */}
          <MobileDateSelectorWrapper />

          {/* Mobile: the ARRIVAL LINE only. This block used to carry the "Rezervi un sejur de N nopți
              pentru N Oaspeți" heading too, which I added for warmth without noticing that the
              collapsed strip immediately above already says "sep 7-sep 10 • 3 nopți · 3". Between
              the two of them the same three facts were stated three times, over about 200px of a
              ~699px screen. The strip keeps the numbers; this keeps the one thing the strip omits,
              which is the DAY NAMES - "sosiți luni ... plecați joi" is how people actually picture a
              stay, and no amount of "7-10" conveys it. Desktop keeps its own summary card: there the
              full picker is on show rather than a collapsed strip, so nothing is being repeated. */}
          {hasValidPricing && pricing && (
            <div className="mt-4 text-center lg:hidden">
              <DateRangeDisplay checkInDate={checkInDate} checkOutDate={checkOutDate} t={t} currentLang={currentLang} short />
            </div>
          )}

          {/* Desktop: Control Panel - Sticky */}
          <div className="hidden lg:block lg:sticky lg:top-4 mt-6">
            {hasValidPricing && pricing ? (
              <Card className="overflow-hidden">
                <CardContent className="p-6 space-y-4">
                  {/* Booking Summary Text - Using original dynamic components */}
                  <div className="text-center pb-3 border-b">
                    <BookingSummaryText nights={numberOfNights} guests={guestCount} t={t} />
                    <div className="mt-1">
                      <DateRangeDisplay checkInDate={checkInDate} checkOutDate={checkOutDate} t={t} currentLang={currentLang} />
                    </div>
                  </div>
                  
                  {/* Total Price Display */}
                  <div className="text-center py-2">
                    <div className="text-3xl font-bold text-foreground">
                      {formatPrice(convertToSelectedCurrency(pricing.totalPrice || pricing.total, pricing.currency))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {t('booking.totalIncludesFees', 'Total (includes all fees)')}
                    </p>
                  </div>

                  {/* Price Breakdown - Per-night detail */}
                  <details className="group">
                    <summary className="flex items-center justify-between cursor-pointer text-sm text-muted-foreground hover:text-foreground transition-colors p-2 rounded-md hover:bg-muted/50">
                      <span>{t('booking.viewPriceBreakdown', 'View price breakdown')}</span>
                      <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-3 space-y-2 px-2">
                      {/* Per-night rates */}
                      {desktopBreakdown?.nightEntries ? (
                        desktopBreakdown.nightEntries.map(([dateStr], idx) => (
                            <div key={dateStr} className="flex justify-between text-sm">
                              <span className="text-muted-foreground">
                                {format(parseISO(dateStr), 'EEE, MMM d', { locale: currentLang === 'ro' ? ro : undefined })}
                              </span>
                              <span className="tabular-nums">{formatPrice(desktopBreakdown.nights[idx])}</span>
                            </div>
                          ))
                      ) : (
                        <div className="flex justify-between text-sm">
                          <span>{t('booking.basePrice', `Base price (${numberOfNights} ${numberOfNights === 1 ? 'night' : 'nights'})`)}</span>
                          <span className="tabular-nums">{formatPrice(desktopBreakdown?.nights[0] ?? 0)}</span>
                        </div>
                      )}
                      {pricing.cleaningFee > 0 && (
                        <div className="flex justify-between text-sm">
                          <span>{t('booking.cleaningFee', 'Cleaning fee')}</span>
                          <span className="tabular-nums">{formatPrice(desktopBreakdown?.cleaning ?? 0)}</span>
                        </div>
                      )}
                      {pricing.extraGuestFeeTotal && pricing.extraGuestFeeTotal > 0 && (
                        <div className="flex justify-between text-sm">
                          <span>{t('booking.extraGuestFee', 'Extra guest fee')}</span>
                          <span className="tabular-nums">{formatPrice(desktopBreakdown?.extraGuest ?? 0)}</span>
                        </div>
                      )}
                      {pricing.taxes && pricing.taxes > 0 && (
                        <div className="flex justify-between text-sm">
                          <span>{t('booking.taxes', 'Taxes')}</span>
                          <span className="tabular-nums">{formatPrice(desktopBreakdown?.taxes ?? 0)}</span>
                        </div>
                      )}
                      {/* Same rows the mobile drawer has always had. Green, because a discount is
                          the one line in a price breakdown that is good news. */}
                      {!!desktopBreakdown?.losDiscount && (
                        <div className="flex justify-between text-sm text-green-600">
                          <span>{t('booking.lengthOfStayDiscount', `Length of stay (${desktopBreakdown.losPercentage}%)`, { percentage: desktopBreakdown.losPercentage })}</span>
                          <span className="tabular-nums">-{formatPrice(Math.abs(desktopBreakdown.losDiscount))}</span>
                        </div>
                      )}
                      {!!desktopBreakdown?.couponDiscount && (
                        <div className="flex justify-between text-sm text-green-600">
                          <span>
                            {/* Same reason as the mobile drawer: couponDiscount.discountPercentage is
                                optional, so rather than print "Cupon (0%)" beside a real deduction,
                                fall back to the code the type does guarantee. */}
                            {typeof desktopBreakdown.couponPercentage === 'number'
                              ? t('booking.couponDiscount', `Coupon (${desktopBreakdown.couponPercentage}%)`, { percentage: desktopBreakdown.couponPercentage })
                              : desktopBreakdown.couponCode}
                          </span>
                          <span className="tabular-nums">-{formatPrice(Math.abs(desktopBreakdown.couponDiscount))}</span>
                        </div>
                      )}
                      <div className="border-t pt-3">
                        <div className="flex justify-between font-semibold">
                          <span>{t('booking.total', 'Total')}</span>
                          <span className="tabular-nums">{formatPrice(convertToSelectedCurrency(pricing.totalPrice || pricing.total, pricing.currency))}</span>
                        </div>
                      </div>
                    </div>
                  </details>

                  {/* Action Buttons - Control Panel.
                      DESKTOP EQUIVALENT OF THE MOBILE SWAP, not a port of it. The phone gets one
                      filled control in a fixed bar; here there is a whole sticky panel, so WhatsApp
                      takes the top of it and the two tabs keep their existing shape underneath. The
                      tab pair still has to render the "which form am I on" state, which is why they
                      stay buttons rather than becoming a second filled CTA. */}
                  <div className="pt-3 border-t space-y-3">
                    <TalkActions position="summary_panel" solo />
                    <div className="flex items-center gap-2">
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-xs tracking-wide text-muted-foreground">
                        {t('booking.orBookOnline', 'or book online')}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTabClick('book')}
                      className={`w-full px-4 py-3 rounded-md font-medium text-sm transition-all duration-200 ${
                        (selectedAction === 'book' || (!selectedAction && activeTab === 'book'))
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                      }`}
                    >
                      {t('booking.bookNow', 'Book Now')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTabClick('hold')}
                      className={`w-full px-4 py-3 rounded-md font-medium text-sm transition-all duration-200 ${
                        selectedAction === 'hold'
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                      }`}
                    >
                      {t('booking.holdDates', 'Hold Dates')}
                    </button>
                    {/* WhatsApp is at the TOP of this panel now, so this divider introduces the two
                        remaining ways to reach a human rather than the only one.
                        Not uppercase. In Romanian this string is "Ai o întrebare?", and
                        text-transform turns the "Ai" into "AI" — the divider above the only help
                        we offer read as a product name rather than a question. */}
                    <div className="flex items-center gap-2 pt-1">
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-xs tracking-wide text-muted-foreground">
                        {t('booking.haveAQuestion', 'Have a question?')}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                    {/* Call only. WhatsApp already fills the top of the panel, and offering it twice
                        is exactly the "five equals" the hierarchy note warns about. */}
                    <TalkActions position="summary_panel" only="call" />
                    <button
                      type="button"
                      onClick={() => handleTabClick('contact')}
                      className="w-full text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors"
                    >
                      {t('booking.orSendAMessage', 'or send a message')}
                    </button>
                  </div>
                </CardContent>
              </Card>
            ) : hasValidDates && pricingError ? (
              // Same reasoning as the larger unavailable card in the content column: a date that is
              // already booked is information, not an error the visitor caused. The suggestions sit
              // directly above this in the selector, so a red block here framed them as part of a
              // failure. (The form-submission error further down IS a real error and stays red.)
              <Card>
                <CardContent className="py-8 text-center">
                  <CalendarX2 className="h-12 w-12 mx-auto text-muted-foreground/40 mb-4" />
                  <p className="text-sm text-foreground font-medium">
                    {shortStayMinimum
                      ? t('booking.minimumStayTitle', 'Minimum {{nights}} nights for these dates', { nights: shortStayMinimum })
                      : t('booking.datesNotAvailable', "These dates aren't available")}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="py-12 text-center">
                  <Calendar className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
                  <p className="text-sm text-muted-foreground">
                    {t('booking.selectDatesToSeePricing', 'Select your dates to see pricing')}
                  </p>
                </CardContent>
              </Card>
            )}
            {/* OUTSIDE the pricing ternary, not inside one of its arms - each arm has to be a single
                expression, and this belongs under the panel in every state anyway. Under the card
                rather than in it: that card is the ACTION surface and stays one scannable block.
                Desktop only; mobile places the same component after the form. */}
            {/* The photo rides along on desktop too. Checked before adding it: this panel is
                `lg:sticky`, and at 1280x800 it is already 928px — taller than the window. That is
                safe because a sticky box stops sticking at the bottom of its containing block, and
                the left column is what sets the grid row height (325 + 24 + 928 = 1277, the row
                exactly), so the page grows with the panel and its bottom stays reachable. */}
            <BookingReassurance
              className="mt-4"
              cancellationPolicy={cancellationPolicy}
              ratings={ratings}
              review={review}
              canArrangeDeposit={!!property?.contactPhone}
              heroImage={heroImage}
            />
          </div>
        </div>

        {/* Right Column: 60% - Dedicated Form Workspace */}
        <div className="lg:col-span-3">
          {/* Success/Error Messages */}
          {formStatus.show && (
            <div className={`mb-6 p-4 rounded-lg border ${
              formStatus.type === 'success' 
                ? 'bg-green-50 border-green-200 text-green-800' 
                : 'bg-red-50 border-red-200 text-red-800'
            }`}>
              <div className="flex items-center justify-between">
                <p className="font-medium">{formStatus.message}</p>
                <button 
                  onClick={() => setFormStatus({ show: false, type: 'success', message: '' })}
                  className="text-gray-500 hover:text-gray-700"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
          
          {selectedAction && pricing && (
            <div className="space-y-6">
              {/* Form Content */}
              {selectedAction === 'contact' && (
                <div onInputCapture={() => reportFormStart('contact')}>
                <ContactFormV2
                  onSubmit={async (values, pricingDetails, selectedCurrency) => {
                    setIsSubmitting(true);
                    setFormStatus({ show: false, type: 'success', message: '' });
                    loggers.bookingContext.debug('[V2] Contact form submission started', { values });
                    
                    try {
                      const { createInquiryAction } = await import('@/app/actions/createInquiryAction');
                      const attribution = getAttributionFromCookies();

                      const result = await createInquiryAction({
                        propertySlug: property.slug,
                        checkInDate: checkInDate!.toISOString(),
                        checkOutDate: checkOutDate!.toISOString(),
                        guestCount,
                        numberOfAdults: adults,
                        numberOfChildren: children,
                        guestInfo: {
                          firstName: values.firstName,
                          lastName: values.lastName,
                          email: values.email,
                          phone: values.phone
                        },
                        message: values.message,
                        totalPrice: pricingDetails?.totalPrice,
                        currency: selectedCurrency as any,
                        language: currentLang as 'en' | 'ro',
                        attribution
                      });
                      
                      if (result.error) {
                        loggers.bookingContext.error('[V2] Contact form submission failed', { error: result.error });
                        setFormStatus({
                          show: true,
                          type: 'error',
                          message: t('booking.inquiryError', 'Failed to send inquiry. Please try again.')
                        });
                      } else {
                        loggers.bookingContext.info('[V2] Contact form submitted successfully', { inquiryId: result.inquiryId });
                        trackGenerateLead(property, pricingDetails?.totalPrice);
                        setFormStatus({
                          show: true,
                          type: 'success',
                          message: t('booking.inquirySuccess', 'Your inquiry has been sent successfully! We will respond within 24-48 hours.')
                        });
                        // Optionally clear the form or reset selected action
                        // setSelectedAction(null);
                      }
                    } catch (error) {
                      loggers.bookingContext.error('[V2] Contact form submission error', { error });
                      setFormStatus({
                        show: true,
                        type: 'error',
                        message: t('booking.unexpectedError', 'An unexpected error occurred. Please try again.')
                      });
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  isProcessing={isSubmitting}
                  isPending={isSubmitting}
                  pricingDetails={pricing}
                  selectedCurrency={selectedCurrency}
                />
                </div>
              )}

              {selectedAction === 'hold' && (
                <div onInputCapture={() => reportFormStart('hold')}>
                <HoldFormV2
                  onSubmit={async (values, _pricingDetails, selectedCurrency) => {
                    setIsSubmitting(true);
                    setFormStatus({ show: false, type: 'success', message: '' });
                    loggers.bookingContext.debug('[V2] Hold form submission started', { values });

                    try {
                      const { createHoldBookingAction } = await import('@/app/actions/createHoldBookingAction');
                      const attribution = getAttributionFromCookies();

                      trackBeginCheckout(property, {
                        total: property.holdFeeAmount || 50,
                        currency: selectedCurrency,
                        baseRate: property.holdFeeAmount || 50,
                        numberOfNights: 0,
                      }, {
                        checkIn: checkInDate!.toISOString(),
                        checkOut: checkOutDate!.toISOString(),
                      }, guestCount, 'hold');

                      const holdResult = await createHoldBookingAction({
                        propertySlug: property.slug,
                        checkInDate: checkInDate!.toISOString(),
                        checkOutDate: checkOutDate!.toISOString(),
                        guestCount,
                        numberOfAdults: adults,
                        numberOfChildren: children,
                        guestInfo: {
                          firstName: values.firstName,
                          lastName: values.lastName,
                          email: values.email,
                          phone: values.phone
                        },
                        holdFeeAmount: property.holdFeeAmount || 50,
                        holdDurationHours: property.holdDurationHours || 24,
                        holdFeeRefundable: property.holdFeeRefundable ?? true,
                        selectedCurrency,
                        language: currentLang as 'en' | 'ro',
                        attribution
                      });

                      if (holdResult.error || !holdResult.bookingId) {
                        loggers.bookingContext.error('[V2] Hold booking creation failed', { error: holdResult.error });
                        setFormStatus({
                          show: true,
                          type: 'error',
                          message: t('booking.holdError', 'Failed to create hold. Please try again.')
                        });
                        return;
                      }

                      const { createHoldCheckoutSession } = await import('@/app/actions/createHoldCheckoutSession');

                      const checkoutResult = await createHoldCheckoutSession({
                        property,
                        holdBookingId: holdResult.bookingId,
                        holdFeeAmount: property.holdFeeAmount || 50,
                        guestEmail: values.email,
                        selectedCurrency: selectedCurrency as any
                      });

                      if (checkoutResult.error || !checkoutResult.sessionUrl) {
                        loggers.bookingContext.error('[V2] Hold checkout session creation failed', { error: checkoutResult.error });
                        setFormStatus({
                          show: true,
                          type: 'error',
                          message: t('booking.holdCheckoutError', 'Failed to create payment session. Please try again.')
                        });
                        return;
                      }

                      loggers.bookingContext.info('[V2] Redirecting to Stripe for hold payment', { sessionId: checkoutResult.sessionId });
                      window.location.href = checkoutResult.sessionUrl;
                    } catch (error) {
                      loggers.bookingContext.error('[V2] Hold form submission error', { error });
                      setFormStatus({
                        show: true,
                        type: 'error',
                        message: t('booking.unexpectedError', 'An unexpected error occurred. Please try again.')
                      });
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  isProcessing={isSubmitting}
                  isPending={isSubmitting}
                  pricingDetails={pricing}
                  selectedCurrency={selectedCurrency}
                />
                </div>
              )}

              {selectedAction === 'book' && (
                <div onInputCapture={() => reportFormStart('book')}>
                <BookingFormV2
                  onSubmit={async (values, pricingDetails, appliedCoupon, selectedCurrency) => {
                    setIsSubmitting(true);
                    setFormStatus({ show: false, type: 'success', message: '' });
                    loggers.bookingContext.debug('[V2] Booking form submission started', { values });

                    try {
                      const { createPendingBookingAction } = await import('@/app/actions/booking-actions');
                      const attribution = getAttributionFromCookies();

                      trackBeginCheckout(property, {
                        total: pricingDetails!.totalPrice || pricingDetails!.total || 0,
                        currency: selectedCurrency,
                        baseRate: pricingDetails!.baseRate || pricingDetails!.basePrice || 0,
                        numberOfNights: pricingDetails!.numberOfNights,
                      }, {
                        checkIn: checkInDate!.toISOString(),
                        checkOut: checkOutDate!.toISOString(),
                      }, guestCount, 'book');

                      // Convert all pricing values from property's base currency to selected currency
                      const baseCurrency = pricingDetails!.currency;
                      const convertPrice = (price: number | undefined) =>
                        price ? convertToSelectedCurrency(price, baseCurrency) : 0;

                      const bookingResult = await createPendingBookingAction({
                        propertyId: property.slug,
                        guestInfo: {
                          firstName: values.firstName,
                          lastName: values.lastName,
                          email: values.email,
                          phone: values.phone
                        },
                        checkInDate: checkInDate!.toISOString(),
                        checkOutDate: checkOutDate!.toISOString(),
                        numberOfGuests: guestCount,
                        numberOfAdults: adults,
                        numberOfChildren: children,
                        pricing: {
                          // Calculate baseRate from accommodationTotal / nights (pricing API doesn't return baseRate directly)
                          baseRate: convertPrice(
                            pricingDetails!.baseRate ||
                            pricingDetails!.basePrice ||
                            (pricingDetails!.accommodationTotal && pricingDetails!.numberOfNights
                              ? pricingDetails!.accommodationTotal / pricingDetails!.numberOfNights
                              : 0)
                          ),
                          numberOfNights: pricingDetails!.numberOfNights,
                          cleaningFee: convertPrice(pricingDetails!.cleaningFee),
                          extraGuestFee: convertPrice(pricingDetails!.extraGuestFee || pricingDetails!.extraGuestFeeTotal),
                          numberOfExtraGuests: pricingDetails!.numberOfExtraGuests,
                          accommodationTotal: convertPrice(pricingDetails!.accommodationTotal || pricingDetails!.subtotal),
                          subtotal: convertPrice(pricingDetails!.subtotal),
                          taxes: convertPrice(pricingDetails!.taxes),
                          discountAmount: convertPrice(pricingDetails!.discountAmount),
                          total: convertPrice(pricingDetails!.totalPrice || pricingDetails!.total),
                          currency: selectedCurrency as any
                        },
                        status: 'pending',
                        appliedCouponCode: appliedCoupon?.code || null,
                        language: currentLang as 'en' | 'ro',
                        attribution
                      });

                      if (bookingResult.error || !bookingResult.bookingId) {
                        loggers.bookingContext.error('[V2] Pending booking creation failed', { error: bookingResult.error });
                        setFormStatus({
                          show: true,
                          type: 'error',
                          message: t('booking.bookingError', 'Failed to create booking. Please try again.')
                        });
                        return;
                      }

                      const { createCheckoutSession } = await import('@/app/actions/create-checkout-session');

                      // Convert price to selected currency (pricing API returns in property's base currency)
                      const totalInSelectedCurrency = convertToSelectedCurrency(
                        pricingDetails!.totalPrice || pricingDetails!.total || 0,
                        pricingDetails!.currency
                      );

                      const checkoutResult = await createCheckoutSession({
                        property,
                        checkInDate: checkInDate!.toISOString(),
                        checkOutDate: checkOutDate!.toISOString(),
                        numberOfGuests: guestCount,
                        totalPrice: totalInSelectedCurrency,
                        numberOfNights: pricingDetails!.numberOfNights,
                        guestFirstName: values.firstName,
                        guestLastName: values.lastName,
                        guestEmail: values.email,
                        appliedCouponCode: appliedCoupon?.code,
                        discountPercentage: appliedCoupon?.discountPercentage,
                        pendingBookingId: bookingResult.bookingId,
                        selectedCurrency: selectedCurrency as any
                      });

                      if (checkoutResult.error || !checkoutResult.sessionUrl) {
                        loggers.bookingContext.error('[V2] Booking checkout session creation failed', { error: checkoutResult.error });
                        setFormStatus({
                          show: true,
                          type: 'error',
                          message: t('booking.checkoutError', 'Failed to create payment session. Please try again.')
                        });
                        return;
                      }

                      loggers.bookingContext.info('[V2] Redirecting to Stripe for booking payment', { sessionId: checkoutResult.sessionId });
                      window.location.href = checkoutResult.sessionUrl;
                    } catch (error) {
                      loggers.bookingContext.error('[V2] Booking form submission error', { error });
                      setFormStatus({
                        show: true,
                        type: 'error',
                        message: t('booking.unexpectedError', 'An unexpected error occurred. Please try again.')
                      });
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  isProcessing={isSubmitting}
                  isPending={isSubmitting}
                  pricingDetails={pricing}
                  selectedCurrency={selectedCurrency}
                />
                </div>
              )}
            </div>
          )}

          {/* Empty state for right column when no action selected */}
          {!selectedAction && canShowBookingOptions && (
            <div className="flex items-start justify-center lg:min-h-96 lg:items-center">
              <Card className="w-full max-w-md">
                <CardContent className="py-12 text-center">
                  <div className="mb-4">
                    <Calendar className="h-16 w-16 mx-auto text-muted-foreground/30" />
                  </div>
                  <h2 className="text-lg font-semibold mb-2">
                    {t('booking.readyToBook', 'Ready to Book?')}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {t('booking.selectActionInControlPanel', 'Select an action from the control panel on the left to continue')}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Loading state - dates selected, checking pricing. Also covers the debounce window before
              the request starts, which otherwise fell through to the "unavailable" card below. */}
          {!canShowBookingOptions && hasValidDates && (isLoadingPricing || !hasPricingAnswer) && (
            <div className="flex items-start justify-center lg:min-h-96 lg:items-center">
              <Card className="w-full max-w-md">
                <CardContent className="py-12 text-center">
                  <div className="mb-4">
                    <Loader2 className="h-16 w-16 mx-auto text-muted-foreground/30 animate-spin" />
                  </div>
                  <h2 className="text-lg font-semibold mb-2">
                    {t('booking.checkingAvailability', 'Checking Availability...')}
                  </h2>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Unavailable state - dates selected, asked, and the answer really was no. */}
          {!canShowBookingOptions && hasValidDates && !isLoadingPricing && hasPricingAnswer && (
            /* `hidden lg:flex`, not just hidden CONTENTS. Both halves of this card are desktop-only
               — the heading because the selector already says it, the talk buttons because they
               moved to the sticky bar — which left a 65px empty bordered box sitting on the phone.
               Caught by rendering the page in a 390px iframe; the stylesheet could not show it. */
            <div className="hidden lg:flex lg:min-h-96 lg:items-center lg:justify-center">
              {/* 29-37% of everyone who reaches this page lands here, which makes it the busiest
                  state on the page after "priced". It used to be styled entirely in the error
                  palette — red icon, red heading, red border — which reads as "stop" at the exact
                  moment the visitor needs to be handed the next step. The news is now one quiet
                  line, and the two ways forward (the suggestions to the left, a person on
                  WhatsApp) carry the weight instead.

                  Deliberately NO OTA links here: the calendar is iCal-synced, so a date taken
                  direct is taken on Airbnb and Booking too — offering them would be a second
                  closed door. */}
              <Card className="w-full max-w-md">
                <CardContent className="py-8 text-center lg:py-10">
                  {/* DESKTOP ONLY. On desktop this column would otherwise be empty while the
                      selector on the left carries the message and the suggestions — so it restates
                      the situation to fill it. On mobile the two stack, and restating it turns into
                      the same sentence twice with a large empty icon between the suggestions and the
                      way out. Reported from a real iPhone, 27 Aug. */}
                  <div>
                    <div className="mb-4">
                      <CalendarX2 className="h-12 w-12 mx-auto text-muted-foreground/40" />
                    </div>
                    <h2 className="text-lg font-semibold mb-2">
                      {shortStayMinimum
                        ? t('booking.minimumStayTitle', 'Minimum {{nights}} nights for these dates', { nights: shortStayMinimum })
                        : t('booking.datesUnavailableTitle', 'These Dates Are Unavailable')}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {t('booking.datesUnavailableHint', 'Try one of the suggested dates, or pick different ones.')}
                    </p>
                  </div>
                  {/* Desktop only. On a phone these two live in the sticky bar at the bottom of the
                      screen instead — stranded mid-page they were a scroll away from the person who
                      needed them, which is the opposite of the point. */}
                  <div className="mt-6 border-t border-border pt-5">
                    <p className="mb-3 text-sm text-muted-foreground">
                      {t('booking.askWhatIsFree', "Or ask us, we'll tell you what's free.")}
                    </p>
                    <TalkActions position="unavailable_dates" variant="unavailable" />
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* No dates selected — the busiest entry to this funnel, see BookingEntryPanel for the
              numbers and for what this used to be. The grey calendar glyph and "choose your dates in
              the control panel" are gone: on a phone there is no control panel, and the fields are
              already 200px above, so it asked the same question twice and spent the whole first
              screen doing it. Desktop keeps the same slot and gets the same content, which is a
              better use of that column than an icon was. */}
          {!canShowBookingOptions && !hasValidDates && (
            <div className="hidden lg:flex lg:min-h-96 lg:items-center lg:justify-center">
              <Card className="w-full max-w-md">
                <CardContent className="px-5 py-5">
                  <BookingEntryPanel stays={entryStays} />
                </CardContent>
              </Card>
            </div>
          )}

          {/* Hold, re-offered as its own terms. This is where the button used to send people from
              the sticky bar, except now it arrives at the moment it makes sense: someone has read
              the total, scrolled the whole form, and not filled it in. The sentence says the price,
              the duration and the refund, so the offer does the persuading — a bare "Hold Dates"
              chip did none of that and got taken zero times in 301 bookings. Hidden once the hold
              form is already open, and on desktop, where the panel still carries its own button. */}
          {/* IT LOOKS LIKE A CONTROL NOW, because it is one. As centred grey text it read as a
              disclaimer - the same failure the entry-screen lead-in had - and a disclaimer is the one
              thing nobody taps. A bordered row with a clock and a chevron says "this is an offer you
              can take" before a word is read, while the neutral border keeps it well below the filled
              CTA above it. The terms stay in the sentence: a bare "Hold Dates" chip carried none of
              them and was taken zero times in 301 bookings. */}
          {selectedAction !== 'hold' && property?.enableHoldOption && pricing && (
            <div className="mt-8 lg:hidden">
              <button
                type="button"
                onClick={() => handleTabClick('hold')}
                className="flex w-full items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <Clock className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {t('booking.holdNudge', 'Not ready to decide? Hold the dates for {{hours}} h for {{fee}} - fully refunded when you complete the booking.', {
                    hours: property.holdDurationHours || 24,
                    fee: formatPrice(convertToSelectedCurrency(property.holdFeeAmount || 50, property.baseCurrency || 'EUR')),
                  })}
                </span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
              </button>
            </div>
          )}

          {/* The "or send a message" link used to sit here. Removed on the owner's call: directly
              under a sentence offering to hold the dates, and above a pinned "Scrie-ne pe WhatsApp",
              a third quiet route to a four-field written form was one option too many. WhatsApp IS
              typing, so nothing is lost that the bar does not already cover. */}

          {/* Last thing on the page, by design. Placed beside the price it would invite a comparison
              we don't control; placed here it reads as reassurance to someone who was leaving
              anyway. Neutral chips, no accent — see OtaAlternatives for why the economics make this
              worth offering at all. */}
          {/* Mobile and tablet: after the form, before the OTA chips. It answers what someone asks
              WHILE looking at the form, so it must not sit above and push the form below the fold -
              that is the mistake the landing hero already made once. */}
          <BookingReassurance
            className="mt-6 lg:hidden"
            cancellationPolicy={cancellationPolicy}
            ratings={ratings}
            review={review}
            canArrangeDeposit={!!property?.contactPhone}
            heroImage={heroImage}
          />
          {/* Not under a refusal. A date taken here is taken on the OTAs too (the calendars sync), so
              the chips were a second closed door; and a stay refused for being too short may well
              be accepted there, which hands a booking we turned away to a channel that charges
              commission on it. The suggestions and WhatsApp are the way forward in that state. */}
          {!datesRefused && <OtaAlternatives links={otaLinks} className="mt-5 lg:mt-10" />}
        </div>
      </div>
      </main>

      {/* NO DATES YET — the one remaining state with nothing pinned, and the busiest entry of all.
          Everything above it scrolls: the picker is 319px tall on a 393px phone, and the openings
          sit under it, so on a 667px screen the second opening is already below the fold. Pinning
          the escape hatch is what makes that acceptable — the visitor can always ask, whatever they
          have scrolled past. Filled, not outlined: with nothing bookable yet there is no primary
          action for this to be secondary to, so asking IS the primary action here. */}
      {!hasValidDates && (
        <StickyBottomBar>
          {/* The explanatory line above the button is gone, deliberately. It cost 24px on a viewport
              that could not seat the date picker without scrolling, and the button already says
              "Scrie-mi pe WhatsApp" - the sentence was restating the control beneath it. */}
          <div className="container px-4 py-3">
            <TalkActions position="entry_bar" variant="no-dates" solo />
          </div>
        </StickyBottomBar>
      )}

      {/* No price means no sticky bar at all, which left the phone with nothing pinned and the only
          way forward buried mid-scroll. If we cannot offer a price we can still offer a person. */}
      {!(hasValidPricing && pricing) && hasValidDates && !isLoadingPricing && hasPricingAnswer && (
        <StickyBottomBar>
          <div className="container px-4 py-3">
            <p className="mb-2 text-center text-xs text-muted-foreground">
              {t('booking.askWhatIsFree', "Or ask us, we'll tell you what's free.")}
            </p>
            <TalkActions position="unavailable_dates" variant="unavailable" />
          </div>
        </StickyBottomBar>
      )}

      {/* Mobile Sticky Bottom Bar - Professional Design */}
      {hasValidPricing && pricing && (
        <StickyBottomBar>
          <div className="container px-4 py-3">
            {/* Compact Price Header with Details Link */}
            {/* `items-baseline`, not `items-center`. The row's height is set by the 2xl price, so
                centring put "Detalii preț" level with the MIDDLE of that number while the text it
                actually reads alongside ("3 nopți · toate taxele incluse") sits on the baseline
                below. Baseline-aligning the row puts all three on one optical line. */}
            <div className="flex items-baseline justify-between mb-3 gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-2xl font-bold text-foreground whitespace-nowrap">
                  {formatPrice(convertToSelectedCurrency(pricing.totalPrice || pricing.total, pricing.currency))}
                </span>
                {/* The qualifier earns its place: a total with nothing beside it reads as a subtotal,
                    so people brace for a cleaning fee that is already inside the number. The desktop
                    panel has always said so ("Total (include toate taxele)"); the phone never did.
                    THE NIGHT COUNT DOES NOT earn its place, though - the strip pinned at the top of
                    this same screen already reads "7 sept-10 sept • 3 nopți". Dropping it here is
                    what makes room for the qualifier to be a real phrase instead of "tot inclus",
                    which said nothing about WHAT was included. Measured at 360px: with the nights,
                    the phrase needed 183px into 125px and truncated. */}
                <span className="min-w-0 truncate text-sm text-muted-foreground">
                  {t('booking.allIncluded', 'all taxes included')}
                </span>
              </div>
              <MobilePriceDrawer
                property={property}
                pricing={pricing}
                checkInDate={checkInDate!}
                checkOutDate={checkOutDate!}
                guestCount={guestCount}
                nights={numberOfNights}
              />
            </div>
            
            {/* STILL NO "Rezervă acum" HERE, and it is still a bug fix rather than a preference.
                Pricing auto-selects the `book` tab, so the form is already open by the time this bar
                appears - and the button called `handleTabClick('book')`, setting the tab to the tab
                it was already on. Clicked on the running page and diffed before/after: scroll
                unchanged, DOM unchanged, text length identical, 797 both times. The largest, greenest
                control on the phone did nothing except fire a tracking event, while the real submit
                ("Continuă către Plată") sat two screens below, unreachable without scrolling past it.
                That also means `select_booking_action` has been counting taps on a dead control.

                What HAS changed: this bar was left with no primary action at all, only an outlined
                WhatsApp. It is the one control visible for the entire priced state, so the route that
                actually closes now fills it - `solo` rather than `compact`. See the hierarchy note in
                GuestContactActions for the 0-of-304 evidence. Calling stays in the sticky header. */}
            <TalkActions position="mobile_bar" solo />
          </div>
        </StickyBottomBar>
      )}
    </div>
  );
}

// Main component that provides the booking context
export function BookingPageV2({ 
  property, 
  initialCurrency, 
  initialLanguage,
  themeId,
  className,
  otaLinks,
  entryStays,
  cancellationPolicy,
  ratings,
  review,
  heroImage
}: BookingPageV2Props) {
  const { setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);
  
  // Prevent hydration issues by waiting for client mount
  useEffect(() => {
    setIsMounted(true);
  }, []);
  
  // Apply property theme only after hydration is complete
  useEffect(() => {
    if (isMounted && themeId && themeId !== 'airbnb') {
      console.log(`🎨 [V2] Applying property theme: ${themeId}`);
      setTheme(themeId);
    }
  }, [isMounted, themeId, setTheme]);

  return (
    <BookingProvider
      property={property}
      initialCurrency={initialCurrency}
    >
      <BookingPageContent className={className} otaLinks={otaLinks} entryStays={entryStays}
        cancellationPolicy={cancellationPolicy} ratings={ratings} review={review} heroImage={heroImage} />
    </BookingProvider>
  );
}