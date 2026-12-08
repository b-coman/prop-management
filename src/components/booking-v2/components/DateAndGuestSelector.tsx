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
import { buildDateSuggestions, type SuggestionReason } from '@/lib/booking/date-suggestions';
import { trackUiEvent } from '@/lib/tracking';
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
    fetchPricing,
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
          <CardHeader className="hidden md:block">
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              {t('booking.selectDatesAndGuests', 'Select dates and guests')}
            </CardTitle>
            <div className="space-y-1">
              {checkInMinStay > 1 && (
                <p className="text-sm text-muted-foreground">
                  {t('booking.minimumNightsRequired', 'Minimum {{nights}} nights required', { nights: checkInMinStay })}
                </p>
              )}
            </div>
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
                  `formatDateShort` on mobile, so only the PLACEHOLDER had to shrink to fit. */}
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
                          "w-full justify-start text-left font-normal h-11 px-3 sm:px-4 md:min-w-[200px] lg:min-w-[180px]",
                          !checkInDate && "text-muted-foreground"
                        )}
                      >
                        <Calendar className="mr-2 h-4 w-4" />
                        {checkInDate ? (
                          <>
                            <span className="block sm:hidden">{formatDateShort(checkInDate)}</span>
                            <span className="hidden sm:block xl:hidden">{formatDateMedium(checkInDate)}</span>
                            <span className="hidden xl:block">{formatDateFull(checkInDate)}</span>
                          </>
                        ) : (
                          <>
                            <span className="block sm:hidden">{t('booking.pickDate', 'Pick a date')}</span>
                            <span className="hidden sm:block">{t('booking.selectYourDates', 'Select your dates')}</span>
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
                          "w-full justify-start text-left font-normal h-11 px-3 sm:px-4 md:min-w-[200px] lg:min-w-[180px]",
                          !checkOutDate && "text-muted-foreground"
                        )}
                        disabled={!checkInDate}
                      >
                        <Calendar className="mr-2 h-4 w-4" />
                        {checkOutDate ? (
                          <>
                            <span className="block sm:hidden">{formatDateShort(checkOutDate)}</span>
                            <span className="hidden sm:block xl:hidden">{formatDateMedium(checkOutDate)}</span>
                            <span className="hidden xl:block">{formatDateFull(checkOutDate)}</span>
                          </>
                        ) : (
                          <>
                            <span className="block sm:hidden">{t('booking.pickDate', 'Pick a date')}</span>
                            <span className="hidden sm:block">{t('booking.selectDate', 'Select date')}</span>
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

      {/* V2.6: Minimal Status Display - Summary moved to pricing sidebar */}
      {checkInDate && checkOutDate && (isLoadingPricing || pricingError) && (
        <Card>
          <CardContent className="py-4">
            {/* Loading State - Show while checking pricing */}
            {isLoadingPricing && (
              <div className="text-center">
                <PricingStatusDisplay
                  isLoadingPricing={isLoadingPricing}
                  pricingError={pricingError}
                  fetchPricing={fetchPricing}
                  checkInDate={checkInDate}
                  checkOutDate={checkOutDate}
                  unavailableDates={unavailableDates}
                  minimumStays={minimumStays}
                  property={property}
                  setCheckInDate={setCheckInDate}
                  setCheckOutDate={setCheckOutDate}
                  t={t}
                  currentLang={currentLang}
                />
              </div>
            )}

            {/* Error State - Show pricing errors */}
            {!isLoadingPricing && pricingError && (
              <div className="text-center">
                <PricingStatusDisplay
                  isLoadingPricing={isLoadingPricing}
                  pricingError={pricingError}
                  fetchPricing={fetchPricing}
                  checkInDate={checkInDate}
                  checkOutDate={checkOutDate}
                  unavailableDates={unavailableDates}
                  minimumStays={minimumStays}
                  property={property}
                  setCheckInDate={setCheckInDate}
                  setCheckOutDate={setCheckOutDate}
                  t={t}
                  currentLang={currentLang}
                />
              </div>
            )}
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

// Availability helpers now live in src/lib/booking/date-suggestions.ts (pure + unit-tested), so the
// search rules exist in exactly one place. A near-identical dead copy also sits in
// src/lib/error-messages.ts — that module has no importers.

const PricingStatusDisplay = memo(function PricingStatusDisplay({
  isLoadingPricing,
  pricingError,
  fetchPricing,
  checkInDate,
  checkOutDate,
  unavailableDates,
  minimumStays,
  property,
  setCheckInDate,
  setCheckOutDate,
  t,
  currentLang
}: {
  isLoadingPricing: boolean;
  pricingError: string | null;
  fetchPricing: () => void;
  checkInDate: Date | null;
  checkOutDate: Date | null;
  unavailableDates: Date[];
  minimumStays: Record<string, number>;
  property: any;
  setCheckInDate: (date: Date | null) => void;
  setCheckOutDate: (date: Date | null) => void;
  t: (key: string, fallback: string, options?: any) => string;
  currentLang: string;
}) {
  if (isLoadingPricing) {
    return (
      <div className="flex items-center justify-center py-4">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        <span className="text-sm">{t('booking.calculatingPrice', 'Calculating your price...')}</span>
      </div>
    );
  }

  if (pricingError) {
    // Parse error message format (e.g., "booking.minimumStayRequiredFromDate:2")
    let errorKey = pricingError;
    let errorParams: any = {};
    
    if (pricingError.includes(':')) {
      const [key, param] = pricingError.split(':');
      errorKey = key;
      
      // Extract parameters based on error type
      if (key === 'booking.minimumStayRequiredFromDate') {
        errorParams = { nights: parseInt(param) };
      } else if (key === 'booking.unavailableDatesEnhanced') {
        errorParams = { count: parseInt(param) };
      }
    }
    
    // Translate the error message
    const translatedError = errorKey.startsWith('booking.') 
      ? t(errorKey, pricingError, errorParams)
      : pricingError;
    
    // Alternatives come from the shared, unit-tested engine (src/lib/booking/date-suggestions).
    // It searches BOTH directions, can propose keeping the guest's own dates with a shorter stay, and
    // for a minimum-stay shortfall offers extending the checkout OR arriving earlier.
    const minimumStay = property?.defaultMinimumStay || 1;

    const suggestions = checkInDate && checkOutDate
      ? buildDateSuggestions({
          checkIn: checkInDate,
          checkOut: checkOutDate,
          unavailableDates: unavailableDates || [],
          minStay: minimumStay,
          minStayByNight: minimumStays,
        })
      : [];

    const reasonLabel = (reason: SuggestionReason, nights: number): string => {
      switch (reason) {
        case 'extend-to-minimum':
          return t('booking.suggestionExtendToMinimum', 'Same arrival, {{nights}} nights', { nights });
        case 'shift-earlier-to-minimum':
          return t('booking.suggestionShiftEarlierToMinimum', 'Arrive earlier');
        case 'shorter-stay':
          return t('booking.suggestionShorterStay', 'Your dates, shorter stay');
        case 'weekend':
          return t('booking.suggestionFreeWeekend', 'Free weekend');
        case 'earlier-window':
          return t('booking.suggestionEarlierWindow', 'Just before');
        case 'later-window':
        default:
          return t('booking.suggestionLaterWindow', 'Just after');
      }
    };

    return (
      <div className="text-center py-4">
        {/* THE HELP MUST NOT WEAR THE ERROR PALETTE.
            This block used to be bg-red-50 / border-red-200 / text-red-800 throughout — including
            the suggestions, which are the one genuinely useful thing on the screen. Red means stop,
            and these options are the opposite of stop: they are the way forward, and dressing them
            as part of the failure buried them. The news stays one quiet line; the alternatives now
            read as offers. */}
        <div className="space-y-3">
          <p className="text-left text-sm text-muted-foreground">{translatedError}</p>

          {suggestions.length > 0 && (
            /* Stacked full-width rows, not centred content-width pills. Wrapped pills left the
               options floating as small islands inside a much wider card — see the 27 Aug phone
               screenshots. A list of dates is a list: one per row, aligned, scannable, and each one
               a full-width tap target. */
            <div className="flex flex-col gap-2">
              {suggestions.map((suggestion, index) => {
                const nightCount = suggestion.nights;
                const nightLabel = nightCount === 1
                  ? t('booking.night', 'night')
                  : t('booking.nights', 'nights');

                return (
                  <button
                    key={index}
                    onClick={() => {
                      // Apply UTC noon normalization (same as handleCheckInChange/handleCheckOutChange)
                      const ciYear = suggestion.checkIn.getFullYear();
                      const ciMonth = suggestion.checkIn.getMonth();
                      const ciDay = suggestion.checkIn.getDate();
                      const normalizedCheckIn = new Date(Date.UTC(ciYear, ciMonth, ciDay, 12, 0, 0, 0));

                      const coYear = suggestion.checkOut.getFullYear();
                      const coMonth = suggestion.checkOut.getMonth();
                      const coDay = suggestion.checkOut.getDate();
                      const normalizedCheckOut = new Date(Date.UTC(coYear, coMonth, coDay, 12, 0, 0, 0));

                      setCheckInDate(normalizedCheckIn);
                      setCheckOutDate(normalizedCheckOut);

                      // The rescue was untracked, which made it unanswerable whether it works at
                      // all — and roughly a third of everyone who reaches this page lands in the
                      // state it serves. Carries WHICH kind of alternative was taken, so "just
                      // after" and "your dates, shorter stay" can be told apart: they are different
                      // concessions and people will not accept them equally.
                      trackUiEvent('suggestion_click', {
                        suggestion_reason: suggestion.reason,
                        stay_nights: nightCount,
                        stay_dates: `${normalizedCheckIn.toISOString().slice(0, 10)}_${normalizedCheckOut.toISOString().slice(0, 10)}`,
                      });
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/5 cursor-pointer min-h-[48px]"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <CalendarDays className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                        {formatShortDate(suggestion.checkIn, currentLang)} – {formatShortDate(suggestion.checkOut, currentLang)}
                      </span>
                      {/* Say WHY this option is being offered — "Just before" reads very differently
                          from "Your dates, shorter stay", and the guest can pick on meaning rather
                          than having to diff two date ranges in their head. */}
                      <span className="truncate text-xs text-muted-foreground">
                        {reasonLabel(suggestion.reason, nightCount)}
                      </span>
                    </span>
                    <span className="flex-shrink-0 text-xs text-muted-foreground">
                      {nightCount} {nightLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null; // No message needed - pricing calculates automatically
});