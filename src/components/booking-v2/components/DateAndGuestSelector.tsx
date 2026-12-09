/**
 * DateAndGuestSelector V2.4.3 - Enhanced Date Selection with Smart Unavailability Handling
 * 
 * @file-status: ACTIVE
 * @v2-role: CORE - Primary date and guest selection component
 * @created: 2025-05-31
 * @updated: 2025-09-26 (V2.4.3 - CRITICAL: Fixed timezone date-shift bug with UTC normalization)
 * @description: Calendar with unavailable dates, back-to-back booking support,
 *               property-level minimum stay validation, guest count picker,
 *               automatic pricing when dates are available (V2.1), and visual
 *               date range highlighting showing complete booking period (V2.4).
 *               V2.1.1 adds inline memoized components for surgical number updates.
 *               V2.2 transforms summary into friendly, conversational text.
 *               V2.3 prevents showing stale booking info when dates are unavailable.
 *               V2.4 adds range highlighting with rounded corners for start/end dates.
 *               V2.4.1 fixes flickering and applies uniform light theme coloring.
 *               V2.4.2 distinguishes between Firestore-blocked dates (hard) and minimum stay dates (light).
 *               V2.4.3 applies UTC noon normalization to prevent timezone day-shift issues.
 * @dependencies: BookingProvider, date-fns, react-day-picker
 * @replaces: Multiple date selector components from V1
 * @v2.1-changes: Removed manual "Check Price" button, added automatic pricing trigger
 * @v2.1.1-changes: Added BookingSummaryText, DateRangeDisplay, PricingStatusDisplay memoized components
 * @v2.2-changes: Made text conversational, removed pricing calculation message
 * @v2.3-changes: Fixed stale booking summary display on pricing errors, added calendar help text
 * @v2.4-changes: Added rangeModifiers calculation and range highlighting CSS classes for visual feedback
 * @v2.4.1-changes: Removed selected prop conflicts, removed CSS class overrides, uniform light coloring
 * @v2.4.2-changes: Added range_blocked modifier for Firestore unavailable dates with red warning styling
 * @v2.4.3-changes: CRITICAL FIX - Added setUTCHours(12, 0, 0, 0) to both date handlers to prevent timezone day-shift bugs
 */

"use client";

import React, { useCallback, useMemo, useState, memo } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/dist/style.css';
import { addDays, isBefore, isAfter, isSameDay, format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { useBooking } from '../contexts';
import { useLanguage } from '@/lib/language-system';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { HelpTooltip } from '@/components/ui/help-tooltip';
import { CalendarDays, Loader2, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatShortDate } from '@/lib/date-short';
import { loggers } from '@/lib/logger';
import { maxAdultsFor, maxChildrenFor } from '@/lib/occupancy';
// Removed import - we'll implement locally for translation support

interface DateAndGuestSelectorProps {
  className?: string;
}

export function DateAndGuestSelector({ className }: DateAndGuestSelectorProps) {
  const { t, currentLang, translations } = useLanguage();
  
  const {
    property,
    checkInDate,
    checkOutDate,
    adults,
    children,
    unavailableDates,
    minimumStays,
    isLoadingUnavailable,
    unavailableError,
    pricing,
    isLoadingPricing,
    pricingError,
    showMinStayWarning,
    setCheckInDate,
    setCheckOutDate,
    setAdults,
    setChildren,
    dismissMinStayWarning
  } = useBooking();

  // Popover state management
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkOutOpen, setCheckOutOpen] = useState(false);

  // Date formatting functions for different screen sizes
  const formatDateFull = useCallback((date: Date) => {
    const locale = currentLang === 'ro' ? ro : undefined;
    return format(date, "PPP", { locale });
  }, [currentLang]);

  const formatDateMedium = useCallback((date: Date) => {
    const locale = currentLang === 'ro' ? ro : undefined;
    return format(date, "MMM d, yyyy", { locale });
  }, [currentLang]);

  const formatDateShort = useCallback((date: Date) => formatShortDate(date, currentLang), [currentLang]);

  // Utility functions for date calculations
  const getDaysBetween = useCallback((startDate: Date, endDate: Date): number => {
    return Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  }, []);

  const getDatesBeforeCheckIn = useCallback((checkIn: Date): Date[] => {
    const dates: Date[] = [];
    const today = new Date();
    const startDate = isBefore(today, checkIn) ? today : checkIn;
    
    for (let d = new Date(startDate); isBefore(d, checkIn); d = addDays(d, 1)) {
      dates.push(new Date(d));
    }
    return dates;
  }, []);

  const getDatesBetween = useCallback((startDate: Date, endDate: Date): Date[] => {
    const dates: Date[] = [];
    for (let d = new Date(startDate); isBefore(d, endDate); d = addDays(d, 1)) {
      dates.push(new Date(d));
    }
    return dates;
  }, []);

  // Calculate disabled dates for check-in calendar
  const checkInDisabledDates = useMemo(() => {
    const today = new Date();
    const pastDates: Date[] = [];
    
    // Add past dates
    for (let d = new Date(today.getFullYear(), 0, 1); isBefore(d, today); d = addDays(d, 1)) {
      pastDates.push(new Date(d));
    }
    
    return [...unavailableDates, ...pastDates];
  }, [unavailableDates]);

  // Calculate disabled dates for check-out calendar
  const checkOutDisabledDates = useMemo(() => {
    if (!checkInDate) return [];
    
    const defaultMinStay = property.defaultMinimumStay || 1;
    const minCheckoutDate = addDays(checkInDate, defaultMinStay);
    
    return [
      // Back-to-back booking logic (shift unavailable dates +1 day)
      ...unavailableDates.map(date => addDays(date, 1)),
      // All dates before check-in
      ...getDatesBeforeCheckIn(checkInDate),
      // Minimum stay enforcement
      ...getDatesBetween(checkInDate, minCheckoutDate),
      // Same day checkout prevention
      checkInDate
    ];
  }, [checkInDate, unavailableDates, property.defaultMinimumStay, getDatesBeforeCheckIn, getDatesBetween]);

  // The minimum for the chosen arrival day, not just the property-wide default. A holiday period can
  // ask for more, and quoting the default there ("minimum 2 nights") sat right above a refusal for
  // being under 3. Same per-night map the suggestions use; before a check-in is picked, the default.
  const checkInMinStay = useMemo(() => {
    const base = property.defaultMinimumStay || 1;
    if (!checkInDate) return base;
    return Math.max(base, minimumStays?.[format(checkInDate, 'yyyy-MM-dd')] ?? 0);
  }, [checkInDate, minimumStays, property.defaultMinimumStay]);
  const showMinStayLine = checkInMinStay > 1 && !pricingError;

  // Handle check-in date selection
  const handleCheckInChange = useCallback((date: Date | undefined) => {
    console.log('🔍 [DateSelector] RAW DATE FROM PICKER:', {
      rawDate: date?.toISOString(),
      rawDateString: date?.toString(),
      getDate: date?.getDate(),
      getMonth: date?.getMonth(),
      getFullYear: date?.getFullYear(),
      timestamp: new Date().toISOString()
    });

    let newCheckIn = date || null;
    
    // CRITICAL FIX: Apply UTC noon normalization to prevent timezone day-shift issues
    // Create a new date with the same year/month/day but at noon UTC
    if (newCheckIn) {
      const originalDate = new Date(newCheckIn);
      const year = originalDate.getFullYear();
      const month = originalDate.getMonth();
      const day = originalDate.getDate();
      
      // Create new date at noon UTC with the same calendar date
      newCheckIn = new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
      
      console.log('🔧 [DateSelector] UTC normalization applied:', {
        original: originalDate.toISOString(),
        normalized: newCheckIn.toISOString(),
        originalGetDate: originalDate.getDate(),
        normalizedGetDate: newCheckIn.getDate(),
        preservedDate: day
      });
    }
    
    console.log('🔍 [DateSelector] CHECK-IN CHANGE:', {
      newCheckIn: newCheckIn?.toISOString(),
      currentCheckOut: checkOutDate?.toISOString(),
      timestamp: new Date().toISOString()
    });
    
    if (newCheckIn && checkOutDate) {
      const nightsBetween = getDaysBetween(newCheckIn, checkOutDate);
      const minStay = property.defaultMinimumStay || 1;
      
      console.log('🔍 [DateSelector] Minimum stay check:', {
        nightsBetween,
        minStay,
        willClearCheckOut: nightsBetween < minStay
      });
      
      if (nightsBetween < minStay) {
        setCheckOutDate(null);
        loggers.bookingContext.debug('Checkout cleared due to minimum stay violation', {
          checkIn: newCheckIn,
          checkOut: checkOutDate,
          nights: nightsBetween,
          minStay
        });
      }
    }
    
    console.log('🔍 [DateSelector] Setting check-in date:', newCheckIn?.toISOString());
    setCheckInDate(newCheckIn);
    setCheckInOpen(false); // Close popover after selection
    
    if (showMinStayWarning) {
      dismissMinStayWarning();
    }
    
    // Auto-open checkout date picker if no checkout date is selected
    if (newCheckIn && !checkOutDate) {
      setTimeout(() => setCheckOutOpen(true), 300);
    }
  }, [checkOutDate, property.defaultMinimumStay, getDaysBetween, setCheckInDate, setCheckOutDate, showMinStayWarning, dismissMinStayWarning]);

  // Handle check-out date selection
  const handleCheckOutChange = useCallback((date: Date | undefined) => {
    let newCheckOut = date || null;
    
    // CRITICAL FIX: Apply UTC noon normalization to prevent timezone day-shift issues
    // Create a new date with the same year/month/day but at noon UTC
    if (newCheckOut) {
      const originalDate = new Date(newCheckOut);
      const year = originalDate.getFullYear();
      const month = originalDate.getMonth();
      const day = originalDate.getDate();
      
      // Create new date at noon UTC with the same calendar date
      newCheckOut = new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
      
      console.log('🔧 [DateSelector] UTC normalization applied:', {
        original: originalDate.toISOString(),
        normalized: newCheckOut.toISOString(),
        originalGetDate: originalDate.getDate(),
        normalizedGetDate: newCheckOut.getDate(),
        preservedDate: day
      });
    }
    
    console.log('🔍 [DateSelector] CHECK-OUT CHANGE:', {
      currentCheckIn: checkInDate?.toISOString(),
      newCheckOut: newCheckOut?.toISOString(),
      timestamp: new Date().toISOString()
    });
    
    setCheckOutDate(newCheckOut);
    setCheckOutOpen(false); // Close popover after selection
  }, [setCheckOutDate, checkInDate]);

  /** The rules as this property states them; `maxAdults` is optional. */
  const occupancyLimits = useMemo(
    () => ({ maxGuests: property.maxGuests, maxAdults: (property as any).maxAdults ?? null }),
    [property]
  );

  const handleAdultsChange = useCallback((value: string) => {
    const n = parseInt(value);
    if (isNaN(n)) return;
    // The provider re-clamps the pair: raising adults can leave no room for the chosen children.
    setAdults(n);
    loggers.bookingContext.debug('Adults updated', { adults: n, limits: occupancyLimits });
  }, [setAdults, occupancyLimits]);

  const handleChildrenChange = useCallback((value: string) => {
    const n = parseInt(value);
    if (isNaN(n)) return;
    setChildren(n);
    loggers.bookingContext.debug('Children updated', { children: n, limits: occupancyLimits });
  }, [setChildren, occupancyLimits]);

  // V2.1: Calculate nights for display
  const numberOfNights = checkInDate && checkOutDate ? getDaysBetween(checkInDate, checkOutDate) : 0;

  // V2.4: Range highlighting calculation for visual feedback
  const rangeModifiers = useMemo(() => {
    if (!checkInDate || !checkOutDate) {
      return {
        selected: [],
        range_start: [],
        range_middle: [],
        range_end: [],
        range_blocked: []
      };
    }

    // Get dates between check-in and check-out (excluding both start and end)
    const middleDates = getDatesBetween(addDays(checkInDate, 1), checkOutDate);
    
    // Separate blocked dates (hard unavailable from Firestore) within the range
    const blockedInRange = middleDates.filter(date => 
      unavailableDates.some(unavailable => isSameDay(date, unavailable))
    );
    
    // Get middle dates that are NOT blocked
    const normalMiddleDates = middleDates.filter(date => 
      !unavailableDates.some(unavailable => isSameDay(date, unavailable))
    );
    
    const modifiers = {
      selected: [checkInDate, checkOutDate],
      range_start: [checkInDate],
      range_middle: normalMiddleDates,
      range_end: [checkOutDate],
      range_blocked: blockedInRange
    };
    
    return modifiers;
  }, [checkInDate, checkOutDate, getDatesBetween, unavailableDates]);

  const adultOptions = useMemo(() => {
    const options = [];
    for (let i = 1; i <= maxAdultsFor(occupancyLimits); i++) {
      // `(included)` marks BASE OCCUPANCY, which is a property of the TOTAL rather than of adults, so
      // it has to be computed against the current children. With none chosen - the default, and the
      // overwhelmingly common case - it lands on exactly the option the old single select marked.
      const isBase = i + children === property.baseOccupancy;
      options.push(
        <SelectItem key={i} value={i.toString()}>
          {i === 1
            ? t('booking.adultsCount_one', '1 adult')
            : t('booking.adultsCount_other', '{{count}} adults', { count: i })}
          {isBase && ` (${t('booking.standard', 'included')})`}
        </SelectItem>
      );
    }
    return options;
  }, [occupancyLimits, children, property.baseOccupancy, t]);

  const childOptions = useMemo(() => {
    const options = [];
    // The ceiling on children moves with the adult count, which is why no `maxChildren` is stored.
    for (let i = 0; i <= maxChildrenFor(adults, occupancyLimits); i++) {
      options.push(
        <SelectItem key={i} value={i.toString()}>
          {i === 0
            ? t('booking.childrenCount_zero', 'No children')
            : i === 1
              ? t('booking.childrenCount_one', '1 child')
              : t('booking.childrenCount_other', '{{count}} children', { count: i })}
        </SelectItem>
      );
    }
    return options;
  }, [adults, occupancyLimits, t]);

  /**
   * Everything the old `(included)` marker and max-guests tooltip said, plus the two facts that had
   * no home before. It lives in the tooltip rather than a line under the row because at the 360x640
   * floor the entry screen has FOUR pixels of headroom above the sticky bar - a visible hint line
   * measured 22px and sat under it.
   */
  const occupancyHelp = useMemo(() => {
    const p = property as any;
    const parts = [t('booking.occupancyTotal', 'Up to {{guests}} guests.', { guests: property.maxGuests })];
    if (p.maxAdults && p.maxAdults < property.maxGuests) {
      parts.push(t('booking.occupancyAdults', 'At most {{adults}} of them adults.', { adults: p.maxAdults }));
    }
    if (property.baseOccupancy) {
      parts.push(t('booking.occupancyBaseRate', 'The base rate includes {{base}} guests.', { base: property.baseOccupancy }));
    }
    // Only when the property actually states an age - never defaulted, see the Property type.
    if (p.childMaxAge) {
      parts.push(t('booking.occupancyChildAge', 'A child is under {{age}}.', { age: p.childMaxAge }));
    }
    return parts.join(' ');
  }, [property, t]);

  return (
    <div className={`space-y-4 ${className ?? ''}`}>
      {/* THE FOCUS POINT, on mobile. The suggestions above are a shortcut; the decision is made
          here, so this block carries the accent.
          IT NEEDED A SURFACE, NOT JUST AN EDGE. Measured on the entry screen: page background white,
          opening cards white, picker white - the only thing distinguishing the one that matters was
          a translucent border, and two identical white cards stacked above it won the eye by sheer
          repetition. A 4%-tint plane separates it as a surface, which does the work a thicker border
          would have done without shouting. `!bg-` because plain `bg-` loses to the component's own
          `bg-card` token at equal specificity, the same trap as `p-card` below; the token is restored
          at `md:`, where the card sits alone in its column and needs no help. */}
      <Card className="!bg-primary/[0.04] border-primary/40 shadow-sm md:!bg-card md:border-border md:shadow-none">
          {/* With no rule line under it, the title kept the full header padding below it and sat ~50px
              above the first field, which read as a gap rather than as spacing (owner's desktop
              screenshot, 8 Dec). The header closes up when the line is absent. */}
          <CardHeader className={cn('hidden md:block', !showMinStayLine && 'md:!pb-1')}>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              {t('booking.selectDatesAndGuests', 'Select dates and guests')}
            </CardTitle>
            {/* Hidden while a refusal is on screen. The refusal panel then explains what is wrong - for
                a minimum, with its period - and a second statement of the rule here was half of the
                owner's 8 Dec complaint; over booked dates it was noise. */}
            {showMinStayLine && (
              <p className="text-sm text-muted-foreground">
                {t('booking.minimumNightsRequired', 'Minimum {{nights}} nights required', { nights: checkInMinStay })}
              </p>
            )}
          </CardHeader>
        {/* `!p-4` because plain `p-4` LOSES to the component's own `p-card`: equal specificity, and the
              theme token's utility is emitted later in the stylesheet. Verified on the running page -
              the class was present and the computed padding was still 24px. The token is theme-aware
              (`var(--card-padding)`) and shared by every card on the site, so it is restored at `md:`
              rather than replaced with a hardcoded 24px. */}
          <CardContent className="!p-4 md:!p-card md:!pt-card">
          {isLoadingUnavailable ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="ml-2">{t('booking.loadingAvailability', 'Loading availability...')}</span>
            </div>
          ) : unavailableError ? (
            <div className="text-center py-8">
              <p className="text-red-600 mb-4">{unavailableError}</p>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                {t('common.retry', 'Retry')}
              </Button>
            </div>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {/* Date Selection Row */}
              {/* Side by side on the phone too, not just from `sm:`. Stacked, these two fields cost
                  156px of a ~640-700px real Safari viewport (the screen height minus its chrome),
                  and on the no-dates entry screen that pushed the priced openings below the fold and
                  sliced one in half. Side by side they cost 68px. The value already renders through
                  `formatDateShort` on mobile, so only the PLACEHOLDER had to shrink to fit.
                  The short placeholder is used again from lg to xl, where the picker sits in a
                  371-415px column. Each field used to carry a 180px minimum width there, so at
                  1024-1150px the two fields overlapped and the check-out field ran out of the card
                  (iPad landscape, small laptops; measured on production 9 Dec). */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {/* Check-in Date Picker */}
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="flex items-center gap-2">
                    <HelpTooltip 
                      content={t('booking.checkInOutTime', 'Check-in after 3 PM, check-out by 11 AM')}
                    >
                      <label className="text-sm font-medium">{t('booking.checkInDate', 'Check-in')}</label>
                    </HelpTooltip>
                  </div>
                  <Popover open={checkInOpen} onOpenChange={setCheckInOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full min-w-0 justify-start overflow-hidden text-left font-normal h-11 px-3 sm:px-4",
                          !checkInDate && "text-muted-foreground"
                        )}
                      >
                        <Calendar className="mr-2 h-4 w-4 flex-shrink-0" />
                        {checkInDate ? (
                          <>
                            <span className="block sm:hidden">{formatDateShort(checkInDate)}</span>
                            <span className="hidden sm:block xl:hidden">{formatDateMedium(checkInDate)}</span>
                            <span className="hidden xl:block">{formatDateFull(checkInDate)}</span>
                          </>
                        ) : (
                          <>
                            <span className="block truncate sm:hidden lg:block xl:hidden">{t('booking.pickDate', 'Pick a date')}</span>
                            <span className="hidden truncate sm:block lg:hidden xl:block">{t('booking.selectYourDates', 'Select your dates')}</span>
                          </>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <DayPicker
                        mode="single"
                        onSelect={handleCheckInChange}
                        disabled={checkInDisabledDates}
                        initialFocus
                        modifiers={rangeModifiers}
                        modifiersStyles={{
                          range_start: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '20px 0 0 20px',
                            fontWeight: '500'
                          },
                          range_middle: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '0',
                            fontWeight: '500'
                          },
                          range_end: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '0 20px 20px 0',
                            fontWeight: '500'
                          },
                          range_blocked: {
                            backgroundColor: 'hsl(var(--destructive) / 0.15)',
                            color: 'hsl(var(--destructive))',
                            borderRadius: '0',
                            fontWeight: '600',
                            textDecoration: 'line-through',
                            textDecorationThickness: '2px',
                            opacity: '1'
                          }
                        }}
                        classNames={{
                          months: "flex flex-col",
                          month: "space-y-4",
                          caption: "flex justify-center pt-1 relative items-center",
                          caption_label: "text-sm font-medium",
                          nav: "space-x-1 flex items-center",
                          nav_button: "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100",
                          nav_button_previous: "absolute left-1",
                          nav_button_next: "absolute right-1",
                          table: "w-full border-collapse space-y-1",
                          head_row: "flex",
                          head_cell: "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem] flex-1",
                          row: "flex w-full mt-2",
                          cell: "text-center text-sm p-0 relative flex-1 focus-within:relative focus-within:z-20",
                          day: "h-9 w-9 p-0 font-normal aria-selected:opacity-100",
                          day_today: "bg-accent text-accent-foreground",
                          day_outside: "text-muted-foreground opacity-50",
                          day_disabled: "text-muted-foreground opacity-50 line-through",
                          day_hidden: "invisible"
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Check-out Date Picker */}
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium">{t('booking.checkOutDate', 'Check-out')}</label>
                  </div>
                  <Popover open={checkOutOpen} onOpenChange={setCheckOutOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full min-w-0 justify-start overflow-hidden text-left font-normal h-11 px-3 sm:px-4",
                          !checkOutDate && "text-muted-foreground"
                        )}
                        disabled={!checkInDate}
                      >
                        <Calendar className="mr-2 h-4 w-4 flex-shrink-0" />
                        {checkOutDate ? (
                          <>
                            <span className="block sm:hidden">{formatDateShort(checkOutDate)}</span>
                            <span className="hidden sm:block xl:hidden">{formatDateMedium(checkOutDate)}</span>
                            <span className="hidden xl:block">{formatDateFull(checkOutDate)}</span>
                          </>
                        ) : (
                          <>
                            <span className="block truncate sm:hidden lg:block xl:hidden">{t('booking.pickDate', 'Pick a date')}</span>
                            <span className="hidden truncate sm:block lg:hidden xl:block">{t('booking.selectDate', 'Select date')}</span>
                          </>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <DayPicker
                        mode="single"
                        onSelect={handleCheckOutChange}
                        disabled={checkOutDisabledDates}
                        initialFocus
                        defaultMonth={checkInDate ? addDays(checkInDate, property.defaultMinimumStay || 1) : undefined}
                        modifiers={rangeModifiers}
                        modifiersStyles={{
                          range_start: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '20px 0 0 20px',
                            fontWeight: '500',
                            textDecoration: 'none',
                            opacity: '1'
                          },
                          range_middle: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '0',
                            fontWeight: '500',
                            textDecoration: 'none',
                            opacity: '1'
                          },
                          range_end: { 
                            backgroundColor: 'hsl(var(--primary) / 0.15)', 
                            color: 'hsl(var(--primary))', 
                            borderRadius: '0 20px 20px 0',
                            fontWeight: '500',
                            textDecoration: 'none',
                            opacity: '1'
                          },
                          range_blocked: {
                            backgroundColor: 'hsl(var(--destructive) / 0.15)',
                            color: 'hsl(var(--destructive))',
                            borderRadius: '0',
                            fontWeight: '600',
                            textDecoration: 'line-through',
                            textDecorationThickness: '2px',
                            opacity: '1'
                          }
                        }}
                        classNames={{
                          months: "flex flex-col",
                          month: "space-y-4",
                          caption: "flex justify-center pt-1 relative items-center",
                          caption_label: "text-sm font-medium",
                          nav: "space-x-1 flex items-center",
                          nav_button: "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100",
                          nav_button_previous: "absolute left-1",
                          nav_button_next: "absolute right-1",
                          table: "w-full border-collapse space-y-1",
                          head_row: "flex",
                          head_cell: "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem] flex-1",
                          row: "flex w-full mt-2",
                          cell: "text-center text-sm p-0 relative flex-1 focus-within:relative focus-within:z-20",
                          day: "h-9 w-9 p-0 font-normal aria-selected:opacity-100",
                          day_today: "bg-accent text-accent-foreground",
                          day_outside: "text-muted-foreground opacity-50",
                          day_disabled: "text-muted-foreground opacity-50 line-through",
                          day_hidden: "invisible"
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>
          )}

          {/* Visual Separator */}
          <div className="border-t border-border my-3 sm:my-4" />
          
          {/* Guest Selection Row - Below dates with visual separation.

              Two controls side by side, mirroring the date row above, and deliberately NOT stacked.
              Measured on the dateless entry screen: at 390x692 there are 70px between this row and
              the sticky bar, and at the documented 360x640 floor there are FOUR. A stacked second
              control needs ~76px, so it would sit under the bar on a real phone - the same failure
              the date fields were rewritten to avoid. Two up costs nothing: label plus h-11 is the
              same row height as the single select this replaces, and the columns land at exactly the
              date-button width.

              No leading icon, also deliberate. The date labels carry none - their glyphs sit inside
              the controls - so the old Users icon made this the only row that broke the pattern. */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5 sm:space-y-2">
              <div className="flex items-center gap-2">
                <HelpTooltip content={occupancyHelp}>
                  <label className="text-sm font-medium">{t('booking.adults', 'Adults')}</label>
                </HelpTooltip>
              </div>
              <Select value={adults.toString()} onValueChange={handleAdultsChange}>
                <SelectTrigger className="w-full h-11">
                  <SelectValue placeholder={t('booking.selectAdults', 'Select adults')} />
                </SelectTrigger>
                <SelectContent>
                  {adultOptions}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium">{t('booking.children', 'Children')}</label>
              </div>
              <Select value={children.toString()} onValueChange={handleChildrenChange}>
                <SelectTrigger className="w-full h-11">
                  <SelectValue placeholder={t('booking.selectChildren', 'Select children')} />
                </SelectTrigger>
                <SelectContent>
                  {childOptions}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Minimum Stay Warning */}
          {showMinStayWarning && (
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-yellow-800 text-sm">
                {t('booking.pleaseSelectCheckoutDate', 'Please select checkout date (minimum {{nights}} nights required)', { nights: checkInMinStay })}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* While the price is being worked out. The answer itself is not drawn here any more: a refusal
          is explained by DateAlternatives, which the page places under this picker on phones and in
          the workspace column on desktop. */}
      {checkInDate && checkOutDate && isLoadingPricing && (
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              <span className="text-sm">{t('booking.calculatingPrice', 'Calculating your price...')}</span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// V2.1.1: Inline Memoized Components for Surgical Number Updates
// These components only re-render when their specific props change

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
  currentLang 
}: { 
  checkInDate: Date | null; 
  checkOutDate: Date | null; 
  t: (key: string, fallback: string, options?: any) => string;
  currentLang: string;
}) {
  if (!checkInDate || !checkOutDate) return null;
  
  const locale = currentLang === 'ro' ? ro : undefined;
  
  return (
    <p className="text-sm text-muted-foreground">
      {t('booking.arrivingLeaving', 'Arriving {{arrivalDate}} and leaving {{departureDate}}', {
        arrivalDate: format(checkInDate, "EEEE, MMMM d", { locale }),
        departureDate: format(checkOutDate, "EEEE, MMMM d", { locale })
      })}
    </p>
  );
});
