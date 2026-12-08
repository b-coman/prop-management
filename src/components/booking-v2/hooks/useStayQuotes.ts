"use client";

/**
 * useStayQuotes - the real price of a few candidate stays, from the same endpoint the page itself
 * prices with (`/api/check-pricing`, i.e. quoteStay), so a suggested stay shows exactly the total the
 * guest will see after tapping it: cleaning and every per-night rule included. Never a sum computed
 * here - see the quote-prices-include-cleaning lesson.
 *
 * WHY A MODULE-LEVEL CACHE. The page renders its refusal panel twice (a phone/tablet copy and a
 * desktop copy, one hidden by CSS), and the guest often taps between the same few ranges. Keying the
 * request itself (stay + party) means each distinct quote is fetched once per visit, however many
 * places ask for it, and a second tap on a range already seen is instant.
 */
import { useEffect, useState } from 'react';

export type StayQuote =
  | { status: 'loading' }
  | { status: 'priced'; total: number; currency: string }
  | { status: 'unavailable' }
  | { status: 'error' };

export interface StayToQuote {
  checkIn: string;  // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
}

/** Prices move only when the owner reprices, so a few minutes of reuse within one visit is safe. */
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; promise: Promise<StayQuote> }>();

export const stayQuoteKey = (slug: string, stay: StayToQuote, adults: number, children: number) =>
  `${slug}|${stay.checkIn}|${stay.checkOut}|${adults}|${children}`;

function requestQuote(slug: string, stay: StayToQuote, adults: number, children: number): Promise<StayQuote> {
  const key = stayQuoteKey(slug, stay, adults, children);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;

  const promise = fetch('/api/check-pricing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      propertyId: slug,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      guests: adults + children,
      adults,
      children,
    }),
  })
    .then(async (response): Promise<StayQuote> => {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) return { status: 'error' };
      if (data.available && data.pricing?.totalPrice > 0) {
        return { status: 'priced', total: data.pricing.totalPrice, currency: data.pricing.currency };
      }
      // Sold since the page loaded its calendar. The caller drops the option rather than offer a
      // stay that would refuse on the next tap.
      return { status: 'unavailable' };
    })
    .catch((): StayQuote => ({ status: 'error' }));

  cache.set(key, { at: Date.now(), promise });
  // An error is not worth remembering: the next render may well succeed.
  promise.then((quote) => { if (quote.status === 'error') cache.delete(key); });
  return promise;
}

/** Quotes keyed by `stayQuoteKey`. A stay with no entry yet is still loading. */
export function useStayQuotes(
  slug: string | undefined,
  stays: StayToQuote[],
  adults: number,
  children: number,
): Record<string, StayQuote> {
  const [quotes, setQuotes] = useState<Record<string, StayQuote>>({});
  // One string for the whole request set, so the effect re-runs when (and only when) it changes.
  const signature = slug ? stays.map((s) => stayQuoteKey(slug, s, adults, children)).join(',') : '';

  useEffect(() => {
    if (!slug || !signature) return;
    let cancelled = false;
    for (const stay of stays) {
      const key = stayQuoteKey(slug, stay, adults, children);
      requestQuote(slug, stay, adults, children).then((quote) => {
        if (!cancelled) setQuotes((prev) => (prev[key] === quote ? prev : { ...prev, [key]: quote }));
      });
    }
    return () => {
      cancelled = true;
    };
    // `stays` is fully described by `signature`; listing the array itself would re-run every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return quotes;
}
