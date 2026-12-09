/**
 * GuestContactActions — the two low-friction ways off the booking page.
 *
 * `TalkActions` is a WhatsApp + phone pair; `OtaAlternatives` offers the property's own OTA
 * listings. They exist for the same reason and are deliberately weighted differently, so this file
 * holds both and the hierarchy stays visible in one place.
 *
 * WHY THIS EXISTS. The page already had a "Contact Host" action, but it opened a four-field form
 * (name, surname, email, phone) before anyone could say a word — which is the friction, not the
 * cure. Measured 17-25 Aug: 33 people reached the booking page and ONE pressed any of the three
 * action buttons. So this replaces that button rather than joining it; the form is still reachable
 * from a text link underneath, for people who would rather write than talk.
 *
 * THE HIERARCHY IS THE DESIGN. Four weights, never five equals:
 *   1. WhatsApp      filled, accent      the only filled button on the page   ← here
 *   2. Book now      muted fill
 *   3. Hold dates / Call   outlined                                          ← here
 *   4. OtaAlternatives  neutral chips, no accent, foot of the page           ← here
 *
 * THE TOP TWO WERE SWAPPED ON 2026-09-10, AND THE EVIDENCE IS WHY. Book Now held the filled slot
 * because it is the transaction. But of 304 bookings in this database, 34 direct, **not one carries
 * a Stripe payment id** — and the checkout has been live since 2025-05-03. Sixteen months, sixteen
 * direct bookings, every single one a WhatsApp or phone conversation that ended in a bank transfer
 * ("a platit avans 860 lei"). Meanwhile 53 people were shown a real price after `form_start` shipped
 * on 24 Aug and none typed a character; the instrument was verified working by typing into the live
 * field, so that zero is behaviour, not a bug.
 *
 * So the filled button now points at the route that actually closes. The card checkout is still here,
 * one weight down, for anyone who prefers it. If self-serve booking ever starts producing, swap them
 * back — but swap them back on evidence, not on the principle that a checkout ought to be primary.
 * The OTA chips share no colour with the CTAs above them: pressed by mistake, an Airbnb booking
 * costs ~8% more than a direct one (see `OtaAlternatives` for the arithmetic). They first shipped as
 * bare underlined links with a "↗" and read as an unstyled browser default, so they are now proper
 * chips — quiet, but built.
 *
 * MULTI-PROPERTY. Nothing here is specific to one property: the phone comes from
 * `property.contactPhone` and the OTA links from the `channels` collection. A property with no
 * phone renders no talk buttons; one with no active listings renders no OTA block. Both degrade to
 * nothing rather than to a broken link.
 */
"use client";

import React from 'react';
import { useBooking } from '../contexts';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/contexts/CurrencyContext';
import { trackUiEvent } from '@/lib/tracking';
import { trackMetaContact } from '@/lib/meta-tracking';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { readRefusal } from '../utils/refusal';

/** Where on the page the control was pressed. Reported so the dead-end rescue can be counted apart. */
export type TalkPosition = 'summary_panel' | 'mobile_bar' | 'mobile_header' | 'unavailable_dates' | 'entry_bar' | 'entry_panel';

export interface OtaLink {
  /** Channel id — 'airbnb', 'booking.com', 'vrbo'. */
  id: string;
  /** Human label as configured on the channel doc ("Airbnb", "Booking.com"). */
  label: string;
  url: string;
}

/**
 * The WhatsApp mark, in `currentColor`.
 *
 * Deliberately NOT brand green: two branded greens fighting the property's own accent looks cheap,
 * and the glyph is recognisable from its shape alone — which is what lets it sit inside the
 * property theme instead of overriding it.
 */
function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2zm0 18.15h-.01a8.2 8.2 0 01-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.18 8.18 0 01-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.83 2.42a8.19 8.19 0 012.41 5.83c0 4.54-3.7 8.22-8.24 8.22zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.54.06-.25-.13-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.47c-.16 0-.43.06-.65.31-.22.25-.86.84-.86 2.05s.88 2.38 1 2.54c.12.16 1.73 2.64 4.19 3.7.59.25 1.04.4 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.22-.16-.47-.28z" />
    </svg>
  );
}

function PhoneGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.13.96.36 1.9.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  );
}

/** wa.me wants digits only — no '+', no spaces, no punctuation. */
function waDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export type TalkVariant = 'general' | 'unavailable' | 'min-stay' | 'no-dates';

/** Minimal shape of the translator, so the message builder below stays testable without a provider. */
type Translate = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

export interface TalkMessageInput {
  variant: TalkVariant;
  propertyName: string;
  /** Pre-formatted date range ("14 sept - 17 sept"), or null when the visitor has no dates yet. */
  stay: string | null;
  guestCount: number;
  /** The minimum the stay fell short of, for the 'min-stay' variant. */
  minNights?: number | null;
  /**
   * The total EXACTLY as the screen renders it ("1,415 lei") — already converted and formatted, not
   * a raw number with a separate currency code. Null when there is no price to quote.
   */
  shownTotal: string | null;
  t: Translate;
}

/**
 * Builds the prefilled message, as lines. Pure and exported so it can be tested without mounting
 * three context providers, and so the deferred share-to-group control reuses this rather than
 * becoming a sixth hand-rolled copy of the same text (there are already five wa.me builders in this
 * repo).
 */
export function buildTalkMessageLines({ variant, propertyName, stay, guestCount, shownTotal, minNights, t }: TalkMessageInput): string[] {
  if (variant === 'no-dates') {
    // The entry state has no dates and no price to quote, so the prefill has to ASK rather than
    // state. Someone arriving without dates is usually not being coy about the calendar - they do
    // not have one yet, which is exactly the question the owner can answer in a sentence.
    return [t('booking.waNoDates', `Hello! I am interested in ${propertyName}. Which dates do you have free?`, { property: propertyName })];
  }
  // The party size rides along in both refusal messages: it is the first thing the owner needs in
  // order to propose anything, and without it every one of these conversations opened with a question.
  const party = guestCount === 1
    ? t('booking.waOneGuest', '1 guest')
    : t('booking.waGuests', `${guestCount} guests`, { guests: guestCount });
  if (variant === 'unavailable' && stay) {
    return [t('booking.waUnavailable', `Hello! I tried ${stay} at ${propertyName}, for ${party}, but those dates show as taken. What else is free?`, { stay, property: propertyName, party })];
  }
  // A stay under the minimum is NOT taken - the dates are free and only the length fails. This used to
  // reuse the "taken" text, so the owner was told dates were booked when they were open.
  if (variant === 'min-stay' && stay && minNights) {
    return [t('booking.waMinStay', `Hello! I'm interested in ${propertyName}, ${stay}, for ${party}. The site shows a ${minNights}-night minimum for these dates. What would you suggest?`, { stay, property: propertyName, party, nights: minNights })];
  }

  const lines = [t('booking.waGreeting', `Hello! I'm interested in ${propertyName}.`, { property: propertyName })];
  if (stay) lines.push(t('booking.waDates', `Dates: ${stay}, ${guestCount} guests.`, { stay, guests: guestCount }));
  if (shownTotal) lines.push(t('booking.waQuoted', `Quoted total: ${shownTotal}.`, { total: shownTotal }));
  return lines;
}

/**
 * Hook shared by every talk control: the tel: and wa.me hrefs, or null when the property has no
 * phone configured (in which case nothing renders anywhere).
 *
 * THE PREFILLED TEXT IS THE WHOLE TRICK. Without it every conversation opens with "Bună ziua" and
 * the owner has to ask for the dates, the party size and which property — slower for him than the
 * form this replaces. With it, the first message already carries the answer.
 */
export function useTalkLinks(variant: TalkVariant = 'general') {
  const { property, checkInDate, checkOutDate, guestCount, pricing, pricingError } = useBooking();
  const { t, currentLang } = useLanguage();
  // Before the `!phone` bail-out on purpose: hooks cannot run conditionally.
  const { formatPrice, convertToSelectedCurrency } = useCurrency();

  const phone = property?.contactPhone;
  if (!phone) return null;

  const locale = currentLang === 'ro' ? ro : undefined;
  const dateFmt = currentLang === 'ro' ? 'd MMM' : 'MMM d';
  const propertyName = typeof property.name === 'string' ? property.name : property.name?.en ?? '';

  const stay = checkInDate && checkOutDate
    ? `${format(checkInDate, dateFmt, { locale })} - ${format(checkOutDate, dateFmt, { locale })}`
    : null;
  const refusal = readRefusal(pricingError);
  const minNights = refusal?.kind === 'min-stay' ? refusal.nights : null;

  /**
   * THE SAME NUMBER THE SCREEN SHOWS. This used to send `pricing.totalPrice` with `pricing.currency`
   * — the PRICING API's base currency, not the one the visitor is looking at. So someone reading
   * "1,415 lei" on the sticky bar could send "Total afișat: 284 EUR", and the owner would open the
   * conversation already disagreeing with the guest about the price. Converted and formatted through
   * the same two helpers the bar itself uses, so the two cannot drift apart again.
   */
  const shownTotal = pricing?.totalPrice
    ? formatPrice(convertToSelectedCurrency(pricing.totalPrice, pricing.currency))
    : null;

  const lines = buildTalkMessageLines({ variant, propertyName, stay, guestCount, shownTotal, minNights, t });

  return {
    tel: `tel:${phone}`,
    whatsapp: `https://wa.me/${waDigits(phone)}?text=${encodeURIComponent(lines.join('\n'))}`,
  };
}

/**
 * One place to report a talk click, so channel and position are always both present — and so the
 * Meta side cannot be forgotten by a future caller. GA4 gets the detail (which control, where on the
 * page); Meta gets the standard `Contact` event, which is the only mid-funnel intent signal this
 * property produces. See `trackMetaContact` for why it is worth collecting long before it is usable.
 */
export function reportTalkClick(channel: 'whatsapp' | 'call', position: TalkPosition) {
  trackUiEvent('talk_click', { talk_channel: channel, talk_position: position });
  trackMetaContact(channel);
}

/**
 * Call, on its own, as a header icon.
 *
 * The mobile sticky bar can carry ONE secondary action beside the primary CTA without crowding it,
 * and on a 390px screen that slot goes to WhatsApp. That left the priced state with no way to phone
 * at all — the desktop pair holding both is `lg:` only. Audited across all four states at 390px:
 * `tel: 0` on the one state where someone is closest to booking. So calling lives up here, in the
 * header that is sticky on mobile anyway.
 */
export function CallIconButton({ position = 'mobile_header' }: { position?: TalkPosition }) {
  const links = useTalkLinks('general');
  const { t } = useLanguage();
  if (!links) return null;
  return (
    <a
      href={links.tel}
      aria-label={t('booking.callUs', 'Call')}
      onClick={() => reportTalkClick('call', position)}
      // 44px, not the 36px this first shipped at. Audited on production at 390px: it was the only
      // control I added that fell under the guideline, in the header, on the hand-held half of the
      // traffic. Its neighbours are 40px so the header grows ~3px; the icon itself stays 18px.
      className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <PhoneGlyph className="h-[18px] w-[18px]" />
    </a>
  );
}

/**
 * The outlined pair. `compact` renders WhatsApp alone, labelled, as a flexible secondary — for the
 * mobile sticky bar.
 *
 * IT USED TO BE A BARE 44px GLYPH, and the reasoning was that the primary CTA must stay dominant.
 * That held, but it bought dominance by making the alternative unreadable: measured over August,
 * 38 people reached this page from ads, 30 picked dates, 1 started a booking, and the pixel logged
 * 6 Contact events in fourteen days. A silent icon in the corner is not an offer. The label costs
 * the primary nothing here because the slot beside it was freed by moving "Hold dates" out of the
 * bar and into a sentence that can explain its own terms — see `holdNudge` in BookingPageV2.
 * Verified at 320/360/390px on the live page: no truncation, no bar overflow.
 */
export function TalkActions({
  position,
  variant = 'general',
  compact = false,
  solo = false,
  only,
  className = '',
}: {
  position: TalkPosition;
  variant?: TalkVariant;
  compact?: boolean;
  /**
   * One full-width, primary-filled WhatsApp button.
   *
   * Originally for the no-dates entry state, where there was nothing to book yet and so nothing for a
   * talk button to be secondary TO. It now also carries the PRICED state, on both breakpoints, which
   * is the hierarchy swap recorded at the top of this file: 0 of 304 bookings ever came through the
   * card checkout, and every direct one was this conversation. Calling stays in the header icon on
   * mobile and in the pair below the panel on desktop.
   */
  solo?: boolean;
  /**
   * Render only one half of the default pair. Exists so the desktop panel can show Call underneath a
   * promoted WhatsApp without offering WhatsApp twice — two entry points to the same channel is the
   * "five equals" this file's hierarchy note warns about.
   */
  only?: 'whatsapp' | 'call';
  className?: string;
}) {
  const links = useTalkLinks(variant);
  const { t } = useLanguage();
  if (!links) return null;

  const waLabel = t('booking.writeOnWhatsApp', 'Write on WhatsApp');
  const callLabel = t('booking.callUs', 'Call');

  if (solo) {
    return (
      <a
        href={links.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => reportTalkClick('whatsapp', position)}
        className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 ${className}`}
      >
        <WhatsAppGlyph className="h-5 w-5 flex-shrink-0" />
        <span className="truncate">{t('booking.writeToMe', 'Message us on WhatsApp')}</span>
      </a>
    );
  }

  if (compact) {
    return (
      <a
        href={links.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={waLabel}
        onClick={() => reportTalkClick('whatsapp', position)}
        // flex-1 rather than a fixed width: the primary CTA beside this one carries flex-[1.4], so
        // the pair scales together and the label still fits at 320px (measured: 78px of text in a
        // 137px button).
        className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-primary px-3 py-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 ${className}`}
      >
        <WhatsAppGlyph className="h-5 w-5 flex-shrink-0" />
        <span className="truncate">{t('booking.writeToMe', 'Message us on WhatsApp')}</span>
      </a>
    );
  }

  const base =
    'inline-flex flex-1 items-center justify-center gap-2 rounded-md border border-primary px-3 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 min-h-[44px]';

  return (
    <div className={`flex gap-2 ${className}`}>
      {only !== 'call' && (
        <a
          href={links.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => reportTalkClick('whatsapp', position)}
          className={base}
        >
          <WhatsAppGlyph className="h-4 w-4 flex-shrink-0" />
          <span className="truncate">{t('booking.whatsApp', 'WhatsApp')}</span>
        </a>
      )}
      {only !== 'whatsapp' && (
        <a
          href={links.tel}
          onClick={() => reportTalkClick('call', position)}
          className={base}
        >
          <PhoneGlyph className="h-4 w-4 flex-shrink-0" />
          <span className="truncate">{callLabel}</span>
        </a>
      )}
    </div>
  );
}

/**
 * "You can also book on Airbnb / Booking.com / VRBO."
 *
 * WHY OFFER THEM AT ALL. The naive fear is cannibalisation, but the arithmetic is milder than the
 * commission rates suggest: because the OTAs are priced ABOVE direct, the higher gross absorbs most
 * of the commission. A 2-night stay quoted 1,145 RON direct is ~1,294 on Airbnb, and 18.755% of
 * that still leaves 1,051 — so a defection costs ~8%, not ~19%. Break-even therefore needs the link
 * to rescue extra bookings worth only ~1% of direct volume, which the trust signal alone plausibly
 * clears. Some people will not hand their card to a site they have never heard of, and would rather
 * pay more inside an app they already trust. That is a booking either way.
 *
 * NO PRICE ARGUMENT HERE, AND THAT IS DELIBERATE. Two versions of one were tried and both were
 * wrong. "Usually 10-15% less" was invented — the only figure in the data is
 * `targetDirectDiscountPct: 0.1`, a TARGET from the 17 Aug parity findings, not a measurement, and
 * 2 of 17 windows still price higher direct. Replacing it with the structural fact ("no platform
 * commission here") was true but still wrong in KIND: a line arguing for direct, placed directly
 * under the alternative, turns a courtesy into a hedge. The visitor has just been shown our price
 * further up the same page; they do not need to be told what it means. Offer the option plainly and
 * let the number they already saw do the work. A defection costs ~8% anyway — not worth an argument.
 *
 * WHERE IT GOES. Foot of the content column, never beside our own price — next to "1,145 RON" it
 * invites a comparison we don't control; at the foot it reads as reassurance to someone who was
 * leaving anyway.
 */
export function OtaAlternatives({
  links,
  className = '',
}: {
  links: OtaLink[];
  className?: string;
}) {
  const { t } = useLanguage();
  const { pricing } = useBooking();
  if (!links.length) return null;

  return (
    <div className={`border-t border-border pt-4 lg:pt-6 ${className}`}>
      {/* Same heading as "Câteva date libere acum" and "Cauți altceva?": 14px/600, left. It used to
          be 500 and centred, which was not a decision so much as a leftover - and styling something
          inconsistently is a poor way to de-emphasise it, because it reads as an oversight rather
          than as a choice. The block stays subordinate through the rule above it and the quiet
          chips below, not through a title that looks accidental. */}
      <p className="text-sm font-semibold text-foreground">
        {t('booking.bookAlsoOn', 'You can also book on')}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-start gap-2">
        {links.map((l) => (
          <a
            key={l.id}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={() =>
              trackUiEvent('ota_click', {
                ota_channel: l.id,
                // What we were quoting here at the moment they chose to leave.
                direct_total: pricing?.totalPrice ?? undefined,
                currency: pricing?.currency ?? undefined,
              })
            }
            // `foreground/70`, not `muted-foreground`. The old zinc-500 measured 4.8:1 on white, so it
            // passed AA and was perfectly readable - it just looked DISABLED rather than quiet, which
            // is a different failure. One step darker reads as a deliberate link. It goes no further
            // than that on purpose: a booking that leaves through these costs ~8% against direct, so
            // the target is legible, never prominent.
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground/70 transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            {l.label}
            {/* A drawn arrow, not "↗". U+2197 is in an emoji block, so iOS renders it as a blue
                emoji tile — three of them turned this row into something that looked broken. */}
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-shrink-0 opacity-60">
              <path d="M7 17 17 7M8 7h9v9" />
            </svg>
          </a>
        ))}
      </div>
    </div>
  );
}
