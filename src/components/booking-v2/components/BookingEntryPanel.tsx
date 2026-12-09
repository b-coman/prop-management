/**
 * BookingEntryPanel — what the booking page shows before any dates are chosen.
 *
 * WHY IT EXISTS. Arriving with no dates is the MOST COMMON way into this funnel, not an edge case:
 * measured over August 2026, `?currency=RON` (35 views) and the bare path (20) were the top two
 * entries, against 11 for the busiest dated URL — roughly 40% of all booking-page entries. What that
 * traffic used to meet was a grey calendar glyph, the heading "Select Your Dates", and the sentence
 * "choose your dates in the control panel" — copy written for the desktop two-column layout, where
 * this card fills the empty right-hand workspace and the picker really is in a panel to its left. On
 * a phone there is no panel: the fields are 200px above, so the screen asked the same question twice
 * and spent its entire first screen doing it.
 *
 * WHAT REPLACES IT. The two things a dateless visitor actually needs:
 *
 *   1. A REASON. One seasonal photograph and one sentence, both chosen by the current month. Nothing
 *      generic: the copy names what the place is like in *this* season, in the owner's own register.
 *   2. A WAY IN. Two real openings, with real totals. Someone who arrives without dates usually does
 *      not have any — asking them to invent some is the friction. These come from
 *      `buildExampleStays`, the same reasoner the campaign landing pages use, so every window is
 *      genuinely free, satisfies the per-date minimum stay, and carries the REAL quoted total. A
 *      tap fills the picker BELOW and the page prices it immediately.
 *
 * ORDER MATTERS AND IT IS DELIBERATE. On a phone this sits ABOVE the date picker, not under it. The
 * first version put it below, and on a real device (Safari's chrome takes ~18% of the screen, which
 * an iframe does not model) the first opening was sliced in half by the sticky bar. Offering two
 * priced windows before three empty fields is also simply the better order for someone who does not
 * have dates yet. Desktop shows it boxed, straight under the picker (since 9 Dec; before that it
 * floated in the workspace column, see BookingPageV2).
 *
 * Talking: on phones and tablets it lives in the sticky bar the container renders beneath this - see
 * `entry_bar`. Desktop has no sticky bar, so `withTalk` adds WhatsApp and Call at the foot of the box
 * there, as the refusal panel does. Before that, a desktop visitor without dates had no way to ask.
 *
 * DEGRADES TO NOTHING, NEVER TO A LIE. `buildExampleStays` returns `[]` rather than throwing when
 * there is no honest inventory to show, and the season strip renders only if the property actually
 * has a photo tagged for this time of year. Either half can be absent and the panel still reads.
 */
"use client";

import React, { useMemo } from 'react';
import { SafeImage } from '@/components/ui/safe-image';
import { CalendarDays } from 'lucide-react';
import { useBooking } from '../contexts';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/contexts/CurrencyContext';
import { trackUiEvent } from '@/lib/tracking';
import { formatShortRange } from '@/lib/date-short';
import type { PropertyImage } from '@/types';
import { TalkActions } from './GuestContactActions';

/** One proposed opening, resolved server-side. Mirrors `ExampleStay` minus the multilingual label. */
export interface EntryStay {
  start: string;   // YYYY-MM-DD
  end: string;     // YYYY-MM-DD
  nights: number;
  label: string;   // already resolved to the request language
  priceHint?: number | null;
  guests?: number | null;
}

/**
 * Month → (season copy key, photo tags), northern hemisphere.
 *
 * The tags are ordered by preference and fall back to the next one, because a property is not
 * obliged to own a photo for every season — `fireplace` exists once in this library and `autumn`
 * seven times. A season with no usable photo simply shows its sentence alone.
 */
const SEASONS: { months: number[]; key: string; fallback: string; tags: string[] }[] = [
  { months: [8, 9, 10], key: 'booking.seasonAutumn', tags: ['autumn', 'fire', 'evening', 'garden'],
    fallback: 'Autumn is quiet up here. Warm days, fires in the evening, and the grill going late.' },
  { months: [11, 0, 1], key: 'booking.seasonWinter', tags: ['fireplace', 'evening', 'interior', 'living-room'],
    fallback: 'On winter evenings, everyone gathers around the fire.' },
  { months: [2, 3, 4], key: 'booking.seasonSpring', tags: ['garden', 'landscape', 'view', 'exterior'],
    fallback: 'In spring the hill turns green. It is the quietest time of the year.' },
  { months: [5, 6, 7], key: 'booking.seasonSummer', tags: ['playground', 'hammock', 'bbq', 'kids'],
    fallback: 'In summer the children never come indoors. Swing, grill, and shade until evening.' },
];

/** Noon UTC, the normalisation every other date setter on this page uses. */
const atNoonUtc = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
};

export function BookingEntryPanel({ stays = [], withTalk = false }: { stays?: EntryStay[]; withTalk?: boolean }) {
  const { property, setCheckInDate, setCheckOutDate, setGuestCount } = useBooking();
  const { t, currentLang } = useLanguage();
  const { formatPrice, convertToSelectedCurrency } = useCurrency();


  const season = useMemo(() => {
    const month = new Date().getMonth();
    const s = SEASONS.find((x) => x.months.includes(month)) ?? SEASONS[0];
    const images: PropertyImage[] = property?.images ?? [];
    // First tag that this property actually has a photo for; featured photos win inside a tag.
    let photo: PropertyImage | undefined;
    for (const tag of s.tags) {
      const matches = images.filter((i) => i.tags?.includes(tag) && i.showInGallery !== false);
      if (matches.length) {
        photo = matches.find((i) => i.isFeatured) ?? matches[0];
        break;
      }
    }
    return { line: t(s.key, s.fallback), photo };
  }, [property?.images, t]);

  const alt = (() => {
    const a = season.photo?.alt;
    if (!a) return '';
    return typeof a === 'string' ? a : (currentLang === 'ro' ? a.ro : a.en) || a.en || a.ro || '';
  })();

  const applyStay = (s: EntryStay, index: number) => {
    setCheckInDate(atNoonUtc(s.start));
    setCheckOutDate(atNoonUtc(s.end));
    if (s.guests) setGuestCount(s.guests);
    trackUiEvent('entry_stay_click', {
      stay_dates: `${s.start}_${s.end}`,
      stay_nights: s.nights,
      stay_position: index + 1,
    });
  };

  if (!season.line && stays.length === 0) return null;

  return (
    <div className="space-y-3">
      {/* The warm half. LANDSCAPE, not square: a photograph of a garden is a landscape, and cropping
          it to a square to match an icon grid was making it read as an icon. 4:3 at 72x54 is large
          enough to be a picture and still leaves the sentence beside it two lines, which is the
          shape this strip is designed around - a third line would push the guest row under the
          sticky bar on a 360x640 viewport. Uses `displayUrl`, the 1000px WebP tier, so it costs a
          few KB. */}
      {season.line && (
        <div className="flex items-center gap-3">
          {season.photo && (
            <div className="relative h-[54px] w-[72px] flex-shrink-0 overflow-hidden rounded-lg bg-muted">
              {/* SafeImage, not a bare next/image: it is what the gallery and the campaign landing
                  pages use here, and it degrades to a labelled placeholder instead of a broken frame
                  if the Storage URL ever fails. This library has history with image delivery on App
                  Hosting, and a warm-up strip is the last thing that should show a broken icon. */}
              <SafeImage
                // thumbnailUrl (400px) FIRST, and it matters more than it looks. App Hosting runs
                // next/image unoptimized, so `sizes` is inert and the browser downloads whatever URL
                // it is given at full size - measured on production: a 1000x667 file rendered into a
                // 72px box. 44 of this property's 48 season-taggable photos carry a thumbnail, and
                // the chain falls through for the four that do not.
                src={season.photo.thumbnailUrl || season.photo.displayUrl || season.photo.url}
                alt={alt}
                fill
                sizes="72px"
                // Not lazy: this is the first content on the entry screen, and lazily fetching the
                // one warm thing on the page is exactly backwards.
                priority
                className="object-cover"
              />
            </div>
          )}
          {/* text-balance: without it a desktop line could leave one word alone on the second line. */}
          <p className="min-w-0 text-balance text-sm leading-relaxed text-muted-foreground">{season.line}</p>
        </div>
      )}

      {/* The useful half. Same row shape as the unavailable-dates alternatives, deliberately: a
          visitor who meets both should recognise the second from the first. The difference is the
          right-hand column — there it is the night count, here it is the PRICE, because that is the
          question a dateless visitor is really asking and the one this page has been worst at
          answering early. */}
      {stays.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">
            {t('booking.entryFreeDates', 'A few dates free right now')}
          </h2>
          <div className="flex flex-col gap-2">
            {stays.map((s, i) => (
              <button
                key={`${s.start}-${s.end}`}
                type="button"
                onClick={() => applyStay(s, i)}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <CalendarDays className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    {formatShortRange(atNoonUtc(s.start), atNoonUtc(s.end), currentLang)}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {s.nights} {s.nights === 1 ? t('common.night', 'night') : t('common.nights', 'nights')}
                    {s.label ? ` · ${s.label}` : ''}
                  </span>
                </span>
                {typeof s.priceHint === 'number' && (
                  <span className="flex-shrink-0 text-sm font-semibold text-foreground">
                    {formatPrice(convertToSelectedCurrency(s.priceHint, property?.baseCurrency || 'EUR'))}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {withTalk && (
        // Desktop only, like the refusal panel's footer: narrower screens have WhatsApp pinned in the
        // sticky bar, and a second copy mid-page would compete with it. `!mt-5`: the parent's
        // space-y-3 would otherwise win and squeeze the divider to 12px.
        <div className="!mt-5 hidden flex-col gap-3 border-t border-border pt-4 lg:flex">
          <p className="text-sm text-muted-foreground">
            {t('booking.askWhatIsFree', "Or ask us, we'll tell you what's free.")}
          </p>
          <TalkActions position="entry_panel" variant="no-dates" />
        </div>
      )}
    </div>
  );
}
