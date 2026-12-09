/**
 * @fileoverview Booking Check Page with Path-Based Language Detection
 * @module app/booking/check/[slug]/[[...path]]/page
 * 
 * @description
 * Server component for booking availability checking with path-based language detection.
 * Migrated from search parameter approach to eliminate race conditions and achieve
 * consistency with property pages architecture.
 * 
 * @architecture
 * Location: Booking flow entry point
 * Layer: Server-side page component (App Router)
 * Pattern: Path-based language detection (/booking/check/slug/ro)
 * 
 * @dependencies
 * - Internal: Property utilities, language system, booking components
 * - External: Next.js App Router, Firebase Firestore
 * 
 * @relationships
 * - Renders: BookingPageV2 or V1 booking system based on feature flags
 * - Provides: Language detection, property data, theme configuration
 * - Children: BookingClientLayout, BookingPageV2
 * 
 * @url-structure
 * /booking/check/property-slug/[language]?checkIn=date&checkOut=date&currency=code
 * 
 * @examples
 * /booking/check/prahova-mountain-chalet/ro?checkIn=2025-06-24&checkOut=2025-06-27
 * /booking/check/prahova-mountain-chalet?checkIn=2025-06-24&checkOut=2025-06-27 (defaults to English)
 * 
 * @migration-notes
 * Migrated from search parameter approach (?lang=ro) to path-based approach (/ro)
 * to eliminate client-side race conditions and achieve consistency with property pages.
 * Migration completed 2025-06-05 as part of language system unification.
 * 
 * @v2-dependency: CORE
 * @v2-usage: Primary booking entry point
 * @v2-first-used: 2025-06-05
 * 
 * @since v2.0.0
 * @author RentalSpot Team
 */

// src/app/booking/check/[slug]/[[...path]]/page.tsx
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ThemeProvider } from '@/contexts/ThemeContext';
// Import all needed utilities
import { getPropertyBySlug, getPropertyHeroImage } from '@/lib/property-utils';
import { toClientProperty } from '@/lib/client-property';
import { db } from '@/lib/firebase'; // Import db for data fetching
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import BookingClientLayout from './booking-client-layout';
import { AvailabilityErrorHandler } from '../../error-handler';
import { serverTranslateContent } from '@/lib/server-language-utils';
import { BookingPageV2 } from '@/components/booking-v2';
import type { EntryStay } from '@/components/booking-v2/components';
import { buildExampleStays } from '@/lib/landing/exampleStays';
import { StaySearchBeacon } from './stay-search-beacon';
import { getChannels } from '@/services/channelService';
import { getPublishedReviewsForProperty } from '@/services/reviewService';
import { pickBookingReview } from '@/lib/booking/reviewForBooking';
import type { OtaLink } from '@/components/booking-v2/components';
import { SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE } from '@/lib/language-constants';
import { LanguageHtmlUpdater } from '@/components/language-html-updater';
import { LanguageProvider } from '@/lib/language-system';
import { getServerTranslations } from '@/lib/language-system/server-translations';
import type { SupportedLanguage } from '@/lib/language-system/language-types';
import { loggers } from '@/lib/logger';

const logger = loggers.booking;

interface BookingCheckPageProps {
  params: Promise<{ 
    slug: string;
    path?: string[];
  }>;
  searchParams: Promise<{
    checkIn?: string;
    checkOut?: string;
    checkin?: string;
    checkout?: string;
    guests?: string;
    currency?: string;
    // Note: lang/language removed - now handled via path
  }>;
}

// Optional: Function to generate metadata dynamically
export async function generateMetadata({ params, searchParams }: BookingCheckPageProps): Promise<Metadata> {
  // In Next.js 15, we need to await params and searchParams before accessing properties
  const { slug, path } = await params;
  const resolvedSearchParams = await searchParams;
  
  // Extract language from path (same logic as property pages)
  let detectedLanguage = DEFAULT_LANGUAGE;
  if (path && path.length > 0 && SUPPORTED_LANGUAGES.includes(path[0])) {
    detectedLanguage = path[0];
  }
    
  const property = await getPropertyBySlug(slug);
  if (!property) {
    return { 
      title: 'Availability Check - Not Found',
      other: {
        'html-lang': detectedLanguage
      }
    };
  }
  
  const propertyName = serverTranslateContent(property.name, detectedLanguage);
  
  // Create localized metadata
  const titles = {
    en: `Check Availability - ${propertyName}`,
    ro: `Verifică Disponibilitatea - ${propertyName}`
  };
  
  const descriptions = {
    en: `Check booking availability for ${propertyName} for your selected dates.`,
    ro: `Verifică disponibilitatea pentru rezervare la ${propertyName} pentru datele selectate.`
  };
  
  return {
    title: titles[detectedLanguage as keyof typeof titles] || titles.en,
    description: descriptions[detectedLanguage as keyof typeof descriptions] || descriptions.en,
    other: {
      'html-lang': detectedLanguage
    }
  };
}

// Main Page Component
export default async function BookingCheckPage({ params, searchParams }: BookingCheckPageProps) {
  // In Next.js 15, we need to await params and searchParams before accessing properties
  const { slug, path } = await params;
  const resolvedParams = await searchParams;
  // Support both camelCase and lowercase params (Google Vacation Rentals uses lowercase)
  const checkIn = resolvedParams.checkIn || resolvedParams.checkin;
  const checkOut = resolvedParams.checkOut || resolvedParams.checkout;
  const currency = resolvedParams.currency;
  
  // Path-based language detection (consistent with property pages)
  let detectedLanguage = DEFAULT_LANGUAGE;
  let actualPath = path || [];
  
  // Check if the first path segment is a supported language
  if (actualPath.length > 0 && SUPPORTED_LANGUAGES.includes(actualPath[0])) {
    detectedLanguage = actualPath[0];
    actualPath = actualPath.slice(1); // Remove language from path for future use
  }

  logger.info('Booking check page requested', {
    slug,
    checkIn: checkIn || 'Not provided',
    checkOut: checkOut || 'Not provided',
    languagePath: path ? path.join('/') : 'Not provided',
    detectedLanguage
  });

  if (!slug) {
    logger.error('Slug is missing from params - returning 404');
    notFound();
  }

  logger.debug('Fetching property data from database', { slug });
  const property = await getPropertyBySlug(slug);

  if (!property) {
    logger.error('Property not found - returning 404', undefined, { slug });
    notFound(); // Property slug is invalid
  }

  logger.debug('Property found', { propertyName: property.name, slug });

  // The property's own OTA listings, for the "also on Airbnb / Booking.com" line at the foot of the
  // page. Read from the `channels` collection so it stays per-property and follows whatever the
  // owner has actually listed — a delisted channel (Travelminit, Aug 2026) has active:false and
  // drops out on its own. Never fatal: a channels read that fails costs us a footer, not the page.
  let otaLinks: OtaLink[] = [];
  try {
    const channels = await getChannels(slug);
    otaLinks = channels.active
      .filter((c) => c.channelId !== 'direct' && !!c.listingUrl)
      .map((c) => ({ id: c.channelId, label: c.displayName, url: c.listingUrl as string }));
  } catch (err) {
    logger.warn('Could not read channels for OTA links', { slug, error: (err as Error)?.message });
  }

  // Real openings for the NO-DATES entry state — the busiest way into this funnel (roughly 40% of
  // booking-page entries in Aug 2026). Computed here, server-side, because `buildExampleStays` reads
  // the availability and price calendars through the Admin SDK; it is the same reasoner the campaign
  // landing pages use, so a window it proposes is genuinely free, meets the per-date minimum stay,
  // and carries the REAL quoted total rather than a "from" price the booking page would then contradict.
  //
  // Skipped entirely when the visitor already arrived with dates — that costs a calendar read on every
  // ad click, and the panel it feeds does not render in that state anyway.
  let entryStays: EntryStay[] = [];
  if (!checkIn || !checkOut) {
    try {
      // 60-day horizon, not the reasoner's 150-day default. That default is built for a campaign,
      // which has a period and is right to reach for the biggest occasion inside it; run unbounded
      // from "today" it proposed 28 Nov and 1 Jan to someone browsing on 31 August, because the
      // occasion score beats proximity. A visitor checking availability now is asking about soon.
      const stays = await buildExampleStays(slug, { kind: 'season' }, { maxStays: 2, minNights: 2, seasonHorizonDays: 60 });
      entryStays = stays.map((st) => ({
        start: st.start,
        end: st.end,
        nights: st.nights,
        label: serverTranslateContent(st.label, detectedLanguage) || '',
        priceHint: st.priceHint ?? null,
        guests: st.guests ?? null,
      }));
    } catch (err) {
      // Never fatal: no openings costs a panel, not the page.
      logger.warn('Could not build entry stays', { slug, error: (err as Error)?.message });
    }
  }

  /**
   * The three things an OTA listing says and this page did not: what happens if you cancel, that a
   * deposit is possible, and that other people have stayed. Resolved here because reviews need the
   * Admin SDK and the policy needs the request's language.
   *
   * Each piece fails independently and silently — a missing review costs a quote, not the page. The
   * whole block renders nothing when a property has none of them, which is the same discipline
   * `buildExampleStays` follows.
   */
  const cancellationPolicy = serverTranslateContent(property.cancellationPolicy, detectedLanguage) || null;
  const ratings = property.ratings && property.ratings.count > 0
    ? { average: property.ratings.average, count: property.ratings.count }
    : null;

  let bookingReview: { author: string; rating: number; text: string; source: string } | null = null;
  try {
    const published = await getPublishedReviewsForProperty(slug, 40);
    /**
     * `date` arrives as a Firestore Timestamp, an ISO string or a `{_seconds}` object depending on
     * how the row was imported — all three shapes exist in this collection (see CLAUDE.md). Only the
     * ordering tiebreak uses it, so an unparseable date degrades to 0 rather than throwing.
     */
    const epochSeconds = (d: unknown): number => {
      if (!d) return 0;
      const asDate = (d as { toDate?: () => Date }).toDate?.()
        ?? (typeof (d as { _seconds?: number })._seconds === 'number'
          ? new Date((d as { _seconds: number })._seconds * 1000)
          : new Date(d as string));
      const ms = asDate instanceof Date ? asDate.getTime() : NaN;
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
    };

    const picked = pickBookingReview(
      published.map((r) => ({
        id: r.id,
        author: r.guestName || '',
        rating: Number(r.rating) || 0,
        text: r.comment || '',
        source: String(r.source || ''),
        at: epochSeconds(r.date),
      })),
      detectedLanguage,
    );
    if (picked) {
      bookingReview = { author: picked.author, rating: picked.rating, text: picked.text, source: picked.source };
    }
  } catch (err) {
    logger.warn('Could not pick a booking-page review', { slug, error: (err as Error)?.message });
  }

  // Basic validation for search params (only dates now)
  if (!checkIn || !checkOut) {
    logger.warn('Missing date parameters in URL', {
      checkIn: checkIn || 'MISSING',
      checkOut: checkOut || 'MISSING'
    });
  } else {
    // Additional validation to catch invalid date formats
    try {
      const checkInDate = new Date(checkIn);
      const checkOutDate = new Date(checkOut);

      if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
        logger.error('Invalid date format detected in URL params', undefined, {
          checkIn,
          checkOut,
          checkInValid: !isNaN(checkInDate.getTime()),
          checkOutValid: !isNaN(checkOutDate.getTime())
        });
      } else {
        const nights = Math.round((checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24));
        logger.debug('Valid dates parsed from URL params', {
          checkIn: checkInDate.toISOString().split('T')[0],
          checkOut: checkOutDate.toISOString().split('T')[0],
          nights
        });

        if (nights <= 0) {
          logger.warn('Check-out date is before or same as check-in date', { nights });
        }

        if (checkInDate < new Date()) {
          logger.warn('Check-in date is in the past', { checkIn: checkInDate.toISOString() });
        }
      }
    } catch (error) {
      logger.error('Error parsing dates from URL params', error as Error, { checkIn, checkOut });
    }
  }

  logger.debug('Rendering booking check page', { slug, detectedLanguage });

  // Extract property name for display using server-side multilingual handling
  const propertyName = serverTranslateContent(property.name) || property.slug;
  
  // Pre-fetch hero image directly on the server side - this is more reliable
  let heroImage = null;
  try {
    logger.debug('Pre-fetching hero image', { slug: property.slug });
    heroImage = await getPropertyHeroImage(property.slug, true);
    logger.debug('Hero image fetched', { slug: property.slug, hasImage: !!heroImage });
  } catch (error) {
    logger.error('Error pre-fetching hero image', error as Error, { slug: property.slug });
    // Continue without the hero image if it fails
  }
  // December to February (the winter months of the seasonal line in BookingEntryPanel), the house
  // photo is the property's first photo tagged both 'winter' and 'exterior'. The hero is a summer
  // facade, and it sat under "În serile de iarnă..." on every winter visit. A property opts in by
  // tagging a photo; without one the hero stays. The 3:1 frame crops from the centre, so pick a
  // photo with the house in the middle (for Prahova: the snowy path shot, first of the three).
  if ([11, 0, 1].includes(new Date().getMonth())) {
    const winterHouse = (property.images ?? []).find(
      (img) => !img.archived && img.tags?.includes('winter') && img.tags?.includes('exterior'),
    );
    if (winterHouse) heroImage = winterHouse.displayUrl || winterHouse.url || heroImage;
  }

  // Get property theme ID for consistent theming
  const propertyThemeId = property.themeId;
  
  // V2 booking system is now the standard
  return (
    <>
      <LanguageHtmlUpdater initialLanguage={detectedLanguage} />
      {/* Counted for the website's free periods widget ("high demand"), from the browser only:
          crawlers render this page too. */}
      {typeof checkIn === 'string' && typeof checkOut === 'string' && (
        <StaySearchBeacon propertyId={slug} checkIn={checkIn} checkOut={checkOut} />
      )}
      <Suspense fallback={<div>Loading booking system...</div>}>
        {/* Same pattern as the property pages: a page-scoped provider carrying the language this
            route already resolved from its path, PLUS that language's dictionary. The root layout's
            provider cannot supply either — middleware's `x-language` is the default for
            /booking/check/{slug}/{lang} — so without this the Romanian booking page rendered its
            English `t()` fallbacks ("3 Guests (Standard)") until the client fetch landed. */}
        <LanguageProvider
          initialLanguage={detectedLanguage as SupportedLanguage}
          initialTranslations={getServerTranslations(detectedLanguage)}
          pageType="booking"
        >
          <BookingClientLayout
            propertySlug={property.slug}
            themeId={propertyThemeId}
            heroImage={heroImage}
            initialLanguage={detectedLanguage}
          >
            <BookingPageV2
              property={toClientProperty(property)}
              initialCurrency={currency as any}
              initialLanguage={detectedLanguage}
              themeId={propertyThemeId}
              otaLinks={otaLinks}
              entryStays={entryStays}
              cancellationPolicy={cancellationPolicy}
              ratings={ratings}
              review={bookingReview}
              heroImage={heroImage}
            />
          </BookingClientLayout>
        </LanguageProvider>
      </Suspense>
    </>
  );
}