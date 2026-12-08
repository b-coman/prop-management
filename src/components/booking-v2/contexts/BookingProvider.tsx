/**
 * BookingProvider V2.1 - Simplified State Management with Automatic Pricing
 * 
 * @file-status: ACTIVE
 * @v2-role: CORE - Primary state management for booking system V2
 * @created: 2025-05-31
 * @updated: 2025-06-02 (V2.1.1 - Fixed error clearing on input changes)
 * @description: Provides clean, simplified state management for the booking flow.
 *               Replaces the complex BookingContext.tsx with circular dependencies.
 *               V2.1 adds automatic pricing when dates are available.
 *               V2.1.1 fixes pricing error persistence by clearing errors on input changes.
 * @dependencies: Property type, session storage hooks, API services
 * @replaces: src/contexts/BookingContext.tsx
 * @v2.1-changes: Added debounced automatic pricing trigger, clear pricing on date/guest changes
 * @v2.1.1-changes: Fixed condition to clear both pricing data AND errors when inputs change
 */

"use client";

import React, { createContext, useContext, useCallback, useEffect, useReducer } from 'react';
import { useSessionStorage } from '@/hooks/use-session-storage';
import type { Property, PricingResponse, CurrencyCode } from '@/types';
import { loggers } from '@/lib/logger';
import { splitHeadcount, clampParty, type OccupancyLimits } from '@/lib/occupancy';

// ===== Types =====

interface BookingState {
  // Property & Basic Info
  property: Property;
  propertySlug: string;
  
  // Date Selection State
  checkInDate: Date | null;
  checkOutDate: Date | null;
  /**
   * The TOTAL, and always `adults + children`. Kept as the single number every existing consumer
   * reads - the collapsed mobile banner, the WhatsApp message, PricingSummary, MobilePriceDrawer,
   * the pricing fetch - so splitting the party below changed none of them.
   */
  guestCount: number;
  adults: number;
  children: number;
  
  // API Data State
  unavailableDates: Date[];
  /** Nights whose minimum stay is stricter than the property default (YYYY-MM-DD -> nights). */
  minimumStays: Record<string, number>;
  isLoadingUnavailable: boolean;
  unavailableError: string | null;
  
  pricing: PricingResponse | null;
  isLoadingPricing: boolean;
  pricingError: string | null;
  
  // UI State
  selectedAction: 'book' | 'hold' | 'contact' | null;
  showMinStayWarning: boolean;
  
  // Form State
  guestInfo: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    message?: string;
  };
  
  // Coupon State (for BookingForm)
  appliedCoupon: any | null;
}

interface BookingActions {
  // Date Management
  setCheckInDate: (date: Date | null) => void;
  setCheckOutDate: (date: Date | null) => void;
  setGuestCount: (count: number) => void;
  /** Setting either one re-clamps the pair; see clampParty in @/lib/occupancy. */
  setAdults: (adults: number) => void;
  setChildren: (children: number) => void;
  
  // API Calls
  fetchUnavailableDates: () => Promise<void>;
  fetchPricing: () => Promise<void>;
  
  // UI Actions
  setSelectedAction: (action: 'book' | 'hold' | 'contact' | null) => void;
  clearPricingError: () => void;
  dismissMinStayWarning: () => void;
  
  // Form Management
  updateGuestInfo: (info: Partial<BookingState['guestInfo']>) => void;
  
  // Individual form field setters (for V1 compatibility)
  setFirstName: (name: string) => void;
  setLastName: (name: string) => void;
  setEmail: (email: string) => void;
  setPhone: (phone: string) => void;
  setMessage: (message: string) => void;
  
  // V1 compatibility - expose individual fields directly
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  message: string;
  pricingDetails: PricingResponse | null;
  
  // Coupon Management
  setAppliedCoupon: (coupon: any | null) => void;
  
  resetBookingState: () => void;
}

type BookingContextType = BookingState & BookingActions;

// ===== Context =====

/** The occupancy rules as this property states them. `maxAdults` is optional; not every property caps adults. */
const limitsOf = (p: any): OccupancyLimits => ({ maxGuests: p?.maxGuests ?? 10, maxAdults: p?.maxAdults ?? null });

const BookingContext = createContext<BookingContextType | null>(null);

// ===== Reducer =====

type BookingAction = 
  | { type: 'SET_CHECK_IN_DATE'; payload: Date | null }
  | { type: 'SET_CHECK_OUT_DATE'; payload: Date | null }
  | { type: 'SET_GUEST_COUNT'; payload: number }
  | { type: 'SET_PARTY'; payload: { adults: number; children: number } }
  | { type: 'SET_UNAVAILABLE_DATES'; payload: { dates: Date[]; minimumStays?: Record<string, number>; loading: boolean; error: string | null } }
  | { type: 'SET_PRICING'; payload: { pricing: PricingResponse | null; loading: boolean; error: string | null } }
  | { type: 'SET_SELECTED_ACTION'; payload: 'book' | 'hold' | 'contact' | null }
  | { type: 'SET_MIN_STAY_WARNING'; payload: boolean }
  | { type: 'UPDATE_GUEST_INFO'; payload: Partial<BookingState['guestInfo']> }
  | { type: 'SET_APPLIED_COUPON'; payload: any | null }
  | { type: 'CLEAR_PRICING_ERROR' }
  | { type: 'RESET_STATE' };

function bookingReducer(state: BookingState, action: BookingAction): BookingState {
  switch (action.type) {
    case 'SET_CHECK_IN_DATE':
      return { ...state, checkInDate: action.payload };
    
    case 'SET_CHECK_OUT_DATE':
      return { ...state, checkOutDate: action.payload };
    
    case 'SET_PARTY': {
      const { adults, children } = clampParty(action.payload, limitsOf(state.property));
      return { ...state, adults, children, guestCount: adults + children };
    }

    case 'SET_GUEST_COUNT': {
      // A bare total, from a `?guests=` link, a session stored before the split existed, or a
      // suggested stay tapped on the entry panel. Resolve it to a legal party rather than trust it:
      // 7 people cannot be 7 adults here.
      const { adults, children } = splitHeadcount(action.payload, limitsOf(state.property));
      return { ...state, adults, children, guestCount: adults + children };
    }
    
    case 'SET_UNAVAILABLE_DATES':
      return {
        ...state,
        unavailableDates: action.payload.dates,
        minimumStays: action.payload.minimumStays ?? state.minimumStays,
        isLoadingUnavailable: action.payload.loading,
        unavailableError: action.payload.error
      };
    
    case 'SET_PRICING':
      return {
        ...state,
        pricing: action.payload.pricing,
        isLoadingPricing: action.payload.loading,
        pricingError: action.payload.error
      };
    
    case 'SET_SELECTED_ACTION':
      return { ...state, selectedAction: action.payload };
    
    case 'SET_MIN_STAY_WARNING':
      return { ...state, showMinStayWarning: action.payload };
    
    case 'UPDATE_GUEST_INFO':
      return {
        ...state,
        guestInfo: { ...state.guestInfo, ...action.payload }
      };
    
    case 'SET_APPLIED_COUPON':
      return { ...state, appliedCoupon: action.payload };
    
    case 'CLEAR_PRICING_ERROR':
      return { ...state, pricingError: null };
    
    case 'RESET_STATE':
      return {
        ...state,
        checkInDate: null,
        checkOutDate: null,
        ...splitHeadcount(state.property.baseOccupancy || 2, limitsOf(state.property)),
        guestCount: state.property.baseOccupancy || 2,
        selectedAction: null,
        pricing: null,
        pricingError: null,
        guestInfo: {
          firstName: '',
          lastName: '',
          email: '',
          phone: '',
          message: ''
        },
        appliedCoupon: null
      };
    
    default:
      return state;
  }
}

// ===== Provider Component =====

interface BookingProviderProps {
  children: React.ReactNode;
  property: Property;
  initialCurrency?: CurrencyCode;
}

export function BookingProvider({ 
  children, 
  property,
  initialCurrency
}: BookingProviderProps) {
  const propertySlug = property.slug;
  
  // Validate required property fields
  useEffect(() => {
    if (!property.baseOccupancy) {
      loggers.bookingContext.error('Missing required field: baseOccupancy', {
        propertyId: property.id,
        propertySlug: property.slug
      });
    }
    
    if (!property.maxGuests) {
      loggers.bookingContext.error('Missing required field: maxGuests', {
        propertyId: property.id,
        propertySlug: property.slug
      });
    }
    
    if (!property.defaultMinimumStay) {
      loggers.bookingContext.error('Missing required field: defaultMinimumStay', {
        propertyId: property.id,
        propertySlug: property.slug
      });
    }
  }, [property]);

  // Initial state
  const initialState: BookingState = {
    property,
    propertySlug,
    checkInDate: null,
    checkOutDate: null,
    guestCount: property.baseOccupancy || 2,
    ...splitHeadcount(property.baseOccupancy || 2, limitsOf(property)),
    unavailableDates: [],
    minimumStays: {},
    isLoadingUnavailable: false,
    unavailableError: null,
    pricing: null,
    isLoadingPricing: false,
    pricingError: null,
    selectedAction: null,
    showMinStayWarning: false,
    guestInfo: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      message: ''
    },
    appliedCoupon: null
  };

  const [state, dispatch] = useReducer(bookingReducer, initialState);

  // Session storage for critical data
  const [storedCheckIn, setStoredCheckIn] = useSessionStorage<Date | null>(
    `booking_${propertySlug}_checkIn`, 
    null
  );
  const [storedCheckOut, setStoredCheckOut] = useSessionStorage<Date | null>(
    `booking_${propertySlug}_checkOut`, 
    null
  );
  const [storedGuestCount, setStoredGuestCount] = useSessionStorage<number>(
    `booking_${propertySlug}_guests`, 
    property.baseOccupancy || 2
  );
  // The defaults are only used when a key is ABSENT, which is exactly a session stored before the
  // split existed. So the migration is the default itself: no version flag, no one-off script.
  const legacyParty = splitHeadcount(storedGuestCount, limitsOf(property));
  const [storedAdults, setStoredAdults] = useSessionStorage<number>(
    `booking_${propertySlug}_adults`,
    legacyParty.adults
  );
  const [storedChildren, setStoredChildren] = useSessionStorage<number>(
    `booking_${propertySlug}_children`,
    legacyParty.children
  );
  const [storedAction, setStoredAction] = useSessionStorage<string | null>(
    `booking_${propertySlug}_action`, 
    null
  );
  const [storedGuestInfo, setStoredGuestInfo] = useSessionStorage(
    `booking_${propertySlug}_guestInfo`,
    initialState.guestInfo
  );

  // Parse URL parameters on mount only
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const urlParams = new URLSearchParams(window.location.search);
    
    // Parse dates from URL (support both camelCase and lowercase for Google Vacation Rentals compatibility)
    const checkInParam = urlParams.get('checkIn') || urlParams.get('checkin');
    const checkOutParam = urlParams.get('checkOut') || urlParams.get('checkout');
    const guestsParam = urlParams.get('guests');
    
    if (checkInParam) {
      try {
        const checkInDate = new Date(checkInParam);
        if (!isNaN(checkInDate.getTime())) {
          dispatch({ type: 'SET_CHECK_IN_DATE', payload: checkInDate });
          setStoredCheckIn(checkInDate);
        }
      } catch (error) {
        loggers.bookingContext.warn('Invalid checkIn date in URL', { checkInParam });
      }
    } else if (storedCheckIn) {
      dispatch({ type: 'SET_CHECK_IN_DATE', payload: storedCheckIn });
    }
    
    if (checkOutParam) {
      try {
        const checkOutDate = new Date(checkOutParam);
        if (!isNaN(checkOutDate.getTime())) {
          dispatch({ type: 'SET_CHECK_OUT_DATE', payload: checkOutDate });
          setStoredCheckOut(checkOutDate);
        }
      } catch (error) {
        loggers.bookingContext.warn('Invalid checkOut date in URL', { checkOutParam });
      }
    } else if (storedCheckOut) {
      dispatch({ type: 'SET_CHECK_OUT_DATE', payload: storedCheckOut });
    }
    
    // `?adults=&children=` states a party outright; `?guests=` is a bare total and every link, ad and
    // bookmark in the wild still carries it, so it keeps working - resolved through splitHeadcount.
    const adultsParam = urlParams.get('adults');
    const childrenParam = urlParams.get('children');
    if (adultsParam) {
      const a = parseInt(adultsParam);
      const c = parseInt(childrenParam ?? '0');
      if (!isNaN(a)) {
        const party = clampParty({ adults: a, children: isNaN(c) ? 0 : c }, limitsOf(property));
        dispatch({ type: 'SET_PARTY', payload: party });
        setStoredAdults(party.adults);
        setStoredChildren(party.children);
        setStoredGuestCount(party.adults + party.children);
      }
    } else if (guestsParam) {
      const guestCount = parseInt(guestsParam);
      if (!isNaN(guestCount) && guestCount >= 1 && guestCount <= property.maxGuests) {
        const party = splitHeadcount(guestCount, limitsOf(property));
        dispatch({ type: 'SET_PARTY', payload: party });
        setStoredAdults(party.adults);
        setStoredChildren(party.children);
        setStoredGuestCount(guestCount);
      }
    } else if (storedAdults || storedChildren) {
      dispatch({ type: 'SET_PARTY', payload: { adults: storedAdults, children: storedChildren } });
    } else if (storedGuestCount) {
      dispatch({ type: 'SET_GUEST_COUNT', payload: storedGuestCount });
    }
    
    // Restore other stored state
    if (storedAction && ['book', 'hold', 'contact'].includes(storedAction)) {
      dispatch({ type: 'SET_SELECTED_ACTION', payload: storedAction as any });
    }
    
    if (storedGuestInfo) {
      dispatch({ type: 'UPDATE_GUEST_INFO', payload: storedGuestInfo });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run on mount

  // Action handlers
  const setCheckInDate = useCallback((date: Date | null) => {
    dispatch({ type: 'SET_CHECK_IN_DATE', payload: date });
    setStoredCheckIn(date);
    
    // V2.1: Clear pricing and errors when dates change
    if (state.pricing || state.pricingError) {
      dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: false, error: null } });
    }
    
    // Clear checkout if it violates minimum stay
    if (date && state.checkOutDate) {
      const daysBetween = Math.ceil((state.checkOutDate.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
      if (daysBetween < (property.defaultMinimumStay || 1)) {
        dispatch({ type: 'SET_CHECK_OUT_DATE', payload: null });
        setStoredCheckOut(null);
        dispatch({ type: 'SET_MIN_STAY_WARNING', payload: true });
      }
    }
  }, [state.checkOutDate, state.pricing, state.pricingError, property.defaultMinimumStay, setStoredCheckIn, setStoredCheckOut]);

  const setCheckOutDate = useCallback((date: Date | null) => {
    dispatch({ type: 'SET_CHECK_OUT_DATE', payload: date });
    setStoredCheckOut(date);

    // The "please pick a check-out" warning is answered the moment one is picked. Nothing cleared it
    // before, so it stayed under a fully chosen stay, asking for a date that was already there.
    if (date) {
      dispatch({ type: 'SET_MIN_STAY_WARNING', payload: false });
    }

    // V2.1: Clear pricing and errors when dates change
    if (state.pricing || state.pricingError) {
      dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: false, error: null } });
    }
  }, [state.pricing, state.pricingError, setStoredCheckOut]);

  /** Kept for callers that only know a total - BookingEntryPanel does this when a stay is tapped. */
  const setGuestCount = useCallback((count: number) => {
    const party = splitHeadcount(count, limitsOf(property));
    dispatch({ type: 'SET_GUEST_COUNT', payload: count });
    setStoredGuestCount(party.adults + party.children);
    setStoredAdults(party.adults);
    setStoredChildren(party.children);

    // V2.1: Clear pricing and errors when guest count changes
    if (state.pricing || state.pricingError) {
      dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: false, error: null } });
    }
  }, [property, state.pricing, state.pricingError, setStoredGuestCount, setStoredAdults, setStoredChildren]);

  const setParty = useCallback((next: { adults: number; children: number }) => {
    const party = clampParty(next, limitsOf(property));
    dispatch({ type: 'SET_PARTY', payload: party });
    setStoredAdults(party.adults);
    setStoredChildren(party.children);
    setStoredGuestCount(party.adults + party.children);

    if (state.pricing || state.pricingError) {
      dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: false, error: null } });
    }
  }, [property, state.pricing, state.pricingError, setStoredAdults, setStoredChildren, setStoredGuestCount]);

  /** Raising adults can leave no room for the chosen children; clampParty gives way on children. */
  const setAdults = useCallback((adults: number) => {
    setParty({ adults, children: state.children });
  }, [setParty, state.children]);

  const setChildren = useCallback((children: number) => {
    setParty({ adults: state.adults, children });
  }, [setParty, state.adults]);

  const fetchUnavailableDates = useCallback(async () => {
    dispatch({ type: 'SET_UNAVAILABLE_DATES', payload: { dates: [], loading: true, error: null } });
    
    try {
      const response = await fetch(`/api/check-availability?propertySlug=${propertySlug}&months=12`);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();
      const dates = data.unavailableDates.map((dateStr: string) => new Date(dateStr));
      const minimumStays: Record<string, number> = data.minimumStays ?? {};
      
      dispatch({ type: 'SET_UNAVAILABLE_DATES', payload: { dates, minimumStays, loading: false, error: null } });
      
      loggers.bookingContext.debug('Unavailable dates fetched successfully', {
        propertySlug,
        dateCount: dates.length
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      dispatch({ type: 'SET_UNAVAILABLE_DATES', payload: { dates: [], loading: false, error: errorMessage } });
      
      loggers.bookingContext.error('Failed to fetch unavailable dates', error, {
        propertySlug
      });
    }
  }, [propertySlug]);

  const fetchPricing = useCallback(async () => {
    // Use console.log temporarily to ensure we see the logs
    console.log('[V2] fetchPricing called', {
      checkIn: state.checkInDate,
      checkOut: state.checkOutDate,
      guestCount: state.guestCount
    });
    loggers.bookingContext.debug('[V2] fetchPricing called', {
      checkIn: state.checkInDate,
      checkOut: state.checkOutDate,
      guestCount: state.guestCount
    });
    
    if (!state.checkInDate || !state.checkOutDate) {
      loggers.bookingContext.warn('Cannot fetch pricing without dates', {
        checkIn: state.checkInDate,
        checkOut: state.checkOutDate
      });
      return;
    }
    
    dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: true, error: null } });
    
    try {
      const response = await fetch('/api/check-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId: propertySlug,
          checkIn: state.checkInDate.toISOString().split('T')[0],
          checkOut: state.checkOutDate.toISOString().split('T')[0],
          guests: state.guestCount,
          adults: state.adults,
          children: state.children
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        // Handle validation errors (4xx) differently from server errors (5xx)
        if (response.status >= 400 && response.status < 500) {
          // Client error (validation failure) - log as warning
          loggers.bookingContext.warn('Pricing validation failed', {
            error: data.error,
            status: response.status,
            propertySlug,
            dates: { checkIn: state.checkInDate, checkOut: state.checkOutDate },
            guestCount: state.guestCount
          });
          dispatch({ type: 'SET_PRICING', payload: { 
            pricing: null, 
            loading: false, 
            error: data.error || 'Invalid booking parameters'
          } });
          return;
        }
        // Server error - throw to be caught and logged as error
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      
      if (!data.available) {
        dispatch({ type: 'SET_PRICING', payload: { 
          pricing: null, 
          loading: false, 
          error: data.reason === 'minimum_stay' && data.minimumStay
            ? `booking.minimumStayRequiredFromDate:${data.minimumStay}`
            : data.reason === 'unavailable_dates' && data.unavailableDates?.length > 1
            ? `booking.unavailableDatesEnhanced:${data.unavailableDates.length}`
            : data.reason === 'unavailable_dates'
            ? 'booking.oneUnavailableDate'
            : 'booking.datesUnavailable'
        } });
        return;
      }
      
      dispatch({ type: 'SET_PRICING', payload: { pricing: data.pricing, loading: false, error: null } });
      
      console.log('[V2] Pricing fetched successfully', {
        propertySlug,
        total: data.pricing.totalPrice,
        nights: data.pricing.numberOfNights,
        response: data
      });
      loggers.bookingContext.debug('[V2] Pricing fetched successfully', {
        propertySlug,
        total: data.pricing.totalPrice,
        nights: data.pricing.numberOfNights,
        response: data
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      dispatch({ type: 'SET_PRICING', payload: { pricing: null, loading: false, error: errorMessage } });
      
      loggers.bookingContext.error('Failed to fetch pricing', error, {
        propertySlug,
        dates: { checkIn: state.checkInDate, checkOut: state.checkOutDate },
        guestCount: state.guestCount
      });
    }
  }, [state.checkInDate, state.checkOutDate, state.guestCount, propertySlug]);

  const setSelectedAction = useCallback((action: 'book' | 'hold' | 'contact' | null) => {
    dispatch({ type: 'SET_SELECTED_ACTION', payload: action });
    setStoredAction(action);
  }, [setStoredAction]);

  const clearPricingError = useCallback(() => {
    dispatch({ type: 'CLEAR_PRICING_ERROR' });
  }, []);

  const dismissMinStayWarning = useCallback(() => {
    dispatch({ type: 'SET_MIN_STAY_WARNING', payload: false });
  }, []);

  const updateGuestInfo = useCallback((info: Partial<BookingState['guestInfo']>) => {
    dispatch({ type: 'UPDATE_GUEST_INFO', payload: info });
    setStoredGuestInfo({ ...state.guestInfo, ...info });
  }, [state.guestInfo, setStoredGuestInfo]);

  // Individual setters for V1 compatibility
  const setFirstName = useCallback((name: string) => {
    updateGuestInfo({ firstName: name });
  }, [updateGuestInfo]);

  const setLastName = useCallback((name: string) => {
    updateGuestInfo({ lastName: name });
  }, [updateGuestInfo]);

  const setEmail = useCallback((email: string) => {
    updateGuestInfo({ email });
  }, [updateGuestInfo]);

  const setPhone = useCallback((phone: string) => {
    updateGuestInfo({ phone });
  }, [updateGuestInfo]);

  const setMessage = useCallback((message: string) => {
    updateGuestInfo({ message });
  }, [updateGuestInfo]);

  // Coupon management
  const setAppliedCoupon = useCallback((coupon: any | null) => {
    dispatch({ type: 'SET_APPLIED_COUPON', payload: coupon });
  }, []);

  const resetBookingState = useCallback(() => {
    dispatch({ type: 'RESET_STATE' });
    // Clear session storage
    setStoredCheckIn(null);
    setStoredCheckOut(null);
    setStoredGuestCount(property.baseOccupancy || 2);
    setStoredAction(null);
    setStoredGuestInfo(initialState.guestInfo);
  }, [property.baseOccupancy, setStoredCheckIn, setStoredCheckOut, setStoredGuestCount, setStoredAction, setStoredGuestInfo]);

  // Fetch unavailable dates on mount
  useEffect(() => {
    fetchUnavailableDates();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run on mount

  // V2.1 Enhancement: Automatic pricing when dates are available
  useEffect(() => {
    // Only trigger automatic pricing if we have valid dates and guest count
    if (!state.checkInDate || !state.checkOutDate || !state.guestCount) {
      return;
    }

    // Only trigger if we don't already have pricing data
    if (state.pricing) {
      return;
    }

    // Debounce automatic pricing to prevent excessive API calls
    const timeoutId = setTimeout(async () => {
      try {
        loggers.bookingContext.debug('[V2.1] Auto-triggering pricing fetch', {
          checkIn: state.checkInDate,
          checkOut: state.checkOutDate,
          guestCount: state.guestCount
        });

        // Sequential pattern: Check if dates are still available, then fetch pricing
        await fetchPricing();
      } catch (error) {
        loggers.bookingContext.error('[V2.1] Auto-pricing failed', error, {
          checkIn: state.checkInDate,
          checkOut: state.checkOutDate,
          guestCount: state.guestCount
        });
      }
    }, 500); // 500ms debounce delay

    // Cleanup timeout on dependency change or unmount
    return () => clearTimeout(timeoutId);
  }, [state.checkInDate, state.checkOutDate, state.guestCount, state.pricing, fetchPricing]);

  const contextValue: BookingContextType = {
    ...state,
    // V1 compatibility - expose individual fields
    firstName: state.guestInfo.firstName,
    lastName: state.guestInfo.lastName,
    email: state.guestInfo.email,
    phone: state.guestInfo.phone,
    message: state.guestInfo.message || '',
    pricingDetails: state.pricing, // Forms expect this name
    // Actions
    setCheckInDate,
    setCheckOutDate,
    setGuestCount,
    setAdults,
    setChildren,
    fetchUnavailableDates,
    fetchPricing,
    setSelectedAction,
    clearPricingError,
    dismissMinStayWarning,
    updateGuestInfo,
    // Individual setters for V1 compatibility
    setFirstName,
    setLastName,
    setEmail,
    setPhone,
    setMessage,
    setAppliedCoupon,
    resetBookingState
  };

  return (
    <BookingContext.Provider value={contextValue}>
      {children}
    </BookingContext.Provider>
  );
}

// ===== Hook =====

export function useBooking(): BookingContextType {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error('useBooking must be used within a BookingProvider');
  }
  return context;
}