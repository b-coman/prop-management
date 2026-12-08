/**
 * What kind of "no" the booking page got for the chosen dates.
 *
 * The provider reports a business refusal and a technical failure through the same `pricingError`
 * string, told apart only by shape: a refusal is a translation key (`booking.datesUnavailable`,
 * `booking.minimumStayRequiredFromDate:3`), anything else is a raw message. Several parts of the page
 * need to know which it was - the panel that explains it, the sticky bar, the WhatsApp text - so the
 * reading lives here once instead of as a `startsWith` in each of them.
 *
 * The two refusals need different answers. Taken dates are a calendar fact ("someone else has them").
 * A stay under the minimum is about length: the dates are free, and saying they are "unavailable" or
 * "taken" is simply false.
 */
export type Refusal =
  | { kind: 'min-stay'; nights: number }
  | { kind: 'taken' }
  | { kind: 'other'; message: string };

const TAKEN_KEYS = ['booking.unavailableDatesEnhanced', 'booking.oneUnavailableDate', 'booking.datesUnavailable'];

export function readRefusal(pricingError: string | null | undefined): Refusal | null {
  if (!pricingError) return null;
  const [key, param] = pricingError.split(':');
  if (key.startsWith('booking.minimumStay')) {
    const nights = parseInt(param ?? '', 10);
    // A minimum-stay key without its number is still a minimum-stay refusal; the panel falls back to
    // wording that does not need the number rather than to "unavailable", which would be wrong.
    return { kind: 'min-stay', nights: Number.isFinite(nights) ? nights : 0 };
  }
  if (TAKEN_KEYS.includes(key)) return { kind: 'taken' };
  return { kind: 'other', message: pricingError };
}
