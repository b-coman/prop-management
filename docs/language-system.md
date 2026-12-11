# Language and currency system

How the guest site chooses, stores, renders and falls back on a language and a currency.

Written 11 Dec 2026 from the code at commit 799eedf and from tests on the live site the same day. The admin interface is out of scope, except where it writes text that guests read. Section 16 lists what Phase 1 (the Russian landing page) changed; the sections before it describe the system as it was.

## 1. Short version

- Two languages are live: English (`en`, the default) and Romanian (`ro`). The list is `SUPPORTED_LANGUAGES` in `src/lib/language-constants.ts`. It's a plain `string[]`, so the language type is `string` and TypeScript can't point to code that assumes two languages.
- On the custom domain the language comes only from the URL. `/` and `/{page}` are English, `/ro` and `/ro/{page}` are Romanian. Nothing looks at the browser language there. A Romanian phone opening `/` gets English (tested live).
- Text comes from three places:
  - the UI dictionary (`public/locales/en.json` and `ro.json`, 585 keys each, both complete)
  - multilingual fields in Firestore (`{en, ro}` objects)
  - English and Romanian written straight into about 30 code files
- Currency comes from the browser's time zone, not from the language. Europe/Bucharest shows the property's currency (lei). Anything else shows euros. Rates are fixed: 1 USD = 0.92 EUR = 4.58 RON. Stripe charges what the visitor sees.
- Adding a code to `SUPPORTED_LANGUAGES` turns on routing, sitemap entries and footer links for it at once, but much of the text and formatting would still be English. Section 11 lists both sides.

## 2. How a request gets its language

The middleware (`src/middleware.ts`) runs first and sets the `x-language` request header. The root layout (`src/app/layout.tsx`) writes it into `<html lang>` and seeds the root `LanguageProvider` with that language and its dictionary. Most pages then mount their own `LanguageProvider` with the language they read from their own URL. `LanguageHtmlUpdater` corrects `<html lang>` in the browser after load.

| URL on prahova-chalet.ro | Middleware does | `x-language` | Page reads its language from | Notes |
|---|---|---|---|---|
| `/`, `/{page}` | rewrites to `/properties/{slug}/{page}` | en | path | sets cookie `preferredLanguage=en` |
| `/ro`, `/ro/{page}` | rewrites to `/properties/{slug}/ro/{page}` | ro | path | sets cookie `preferredLanguage=ro` |
| `/booking/check/{slug}` | passes through (more than one segment) | en | path | |
| `/booking/check/{slug}/ro` | passes through | en | path (`ro`) | server HTML says `lang="en"`, the browser fixes it after load (seen live) |
| `/lp/{campaign}/{lang}` | no rewrite, also sets `x-campaign-slug` | the path language if live, else en | path, then the campaign's `defaultLanguage`, then en | |
| `/lp/{campaign}` | same | en | the campaign's `defaultLanguage` | a Romanian campaign gets `lang="en"` in the server HTML (seen live) |
| `/lp/{campaign}/ru` today | same | en | `ru` isn't live, so the campaign default (ro) | serves the Romanian page (seen live) |
| `/properties/{slug}[/{lang}]` | no rewrite | path language or en | path | used on the app's own domain |
| `/g/...`, `/guide/...` | rate limit only | not set | the booking's language | |
| `/admin/...` | adds the no-track header | not set | | admin has its own rules |

On localhost and the main app host, `handleLanguageRouting` also redirects `/properties/{slug}` to the cookie or Accept-Language language. That, and the generic RentalSpot root page (`src/app/page.tsx`), are the only places Accept-Language is read. Neither applies to prahova-chalet.ro.

Links built in the browser follow the same pattern. The site header prefixes menu links with `/{lang}` on a custom domain and sends "Check availability" to `/booking/check/{slug}/{lang}`. For a language the domain doesn't route, those links would 404 or open the English booking page.

## 3. Where a language is stored

| Where | Written by | Read by | Effect on prahova-chalet.ro |
|---|---|---|---|
| cookie `preferredLanguage` (httpOnly, 1 year) | middleware, on every custom-domain page, set to the path language | middleware `detectPreferredLanguage` (localhost and main host only), `src/app/page.tsx` | none: written, never read on the domain |
| `localStorage.preferredLanguage` | the language dropdown (`switchLanguage`) | browser detection, only when a provider has no `initialLanguage` | almost none (section 4) |
| `bookings.language`, `inquiries.language` | booking and inquiry actions, from the booking page's current language. Zod: `z.enum(SUPPORTED_LANGUAGES)`, default en | email service, guest guide, guest service | decides the language of every guest email and of the guide |
| `languageOverride` on a guide | admin guide editor | guest guide | forces the guide's language |
| `landingPages.defaultLanguage` | seeds, landing editor | landing route | used when the URL has no language segment |

## 4. Detection: what actually runs

- Every page with a provider passes `initialLanguage` from its path. The root layout passes `x-language`. When `initialLanguage` is in `SUPPORTED_LANGUAGES`, the provider uses it and skips every other check.
- Browser language (`navigator.language`) and localStorage are only consulted when no `initialLanguage` is given. The root layout always gives one, so on the guest site this only happens inside the 404 page's own provider.
- Tested live on 11 Dec, four ways:
  - the raw server response for `Accept-Language: ro-RO` and `ru-RU`: English page, `lang="en"`, no redirect, cookie `preferredLanguage=en`
  - Chromium with a `ro-RO` and a `ru-RU` locale: English after load
  - a returning visitor with a `ro-RO` browser who had picked Romanian from the menu before (`localStorage.preferredLanguage=ro`): English
  - GA4, 12 Sep to 11 Dec: 89 sessions from Romanian-language browsers started on the English pages (566 on `/ro` pages). In the other direction, 183 sessions from English-language browsers started on `/ro` pages, so browser language is a weak sign of who reads Romanian.
- `docs/website-fine-tuning-context.md` (10 Jul 2026) says a Romanian browser is switched to Romanian in the browser. Going by the code history, that was mostly wrong even then. The property page's own provider already took its language from the URL, so the page content was English. Only things outside it, the cookie notice and `<html lang>`, followed the browser, and that stopped on 19 Aug 2026 (c384297), when the root provider started receiving the server's language.
- I changed nothing: detection is a don't-touch area. It's a question for the owner in `plans/multilingual.md`.

## 5. How text is rendered

### 5.1 UI dictionary

- Files: `public/locales/en.json` and `ro.json`. 585 keys each, about 1,950 English words. On 11 Dec no key was missing on either side, no value was empty, and every `{{placeholder}}` matched.
- Server: `getServerTranslations(lang)` in `src/lib/language-system/server-translations.ts` imports both files into a fixed map. An unknown language gets the English dictionary. `serverT()` falls back to the English string, then the `fallback` argument, then the key.
- Browser: the provider starts with the dictionary the server passed, so the first paint is in the right language. After mount it still fetches `/locales/{lang}.json` and sets the same content again. After 150 ms it preloads the other live languages, for instant switching.
- Browser `t(key, fallback)`: the current language's dictionary, then the `fallback` argument, then the raw key. There's no English step in the browser. So the two sides differ for a key missing in Romanian: the server shows the English string, the browser shows the fallback argument or the key. No key is missing today, so it never shows.

### 5.2 Multilingual fields in Firestore

- Shape: a plain string, or an object `{en, ro, ...}`. The zod schema `multilingualString` (string, or a record of strings) keeps any language code. The `MultilingualString` type says `en` is required.
- Server, `serverTranslateContent(value, lang)` in `src/lib/server-language-utils.ts`:
  1. the requested language, if non-empty
  2. `en`, if non-empty
  3. the first live language whose value is a string, even an empty one
  4. any string, then `slug`, then `''`
- Browser, `tc(value)`:
  1. the requested language, if present; an empty string counts as present ("intentionally blank")
  2. `en`, if present; empty counts
  3. the first live language with a non-empty value
  4. the fallback argument
- So an empty string behaves differently on the two sides. `{en: 'X', ro: ''}` on a Romanian page shows "X" when the server renders it and "" when `tc()` renders it. `{en: '', ro: 'Y'}` on a page in a third language shows "" on both sides.
- `getLocalizedString()` in `src/lib/multilingual-utils.ts` is a third copy with its own rules (requested if truthy, then en if truthy, then the first key). Stripe product names and the guide use it.
- `textInLanguage()` in `src/lib/site-property.ts` is for SEO descriptions. It takes only the requested language and never another one. A plain string counts as English.
- Landing pages resolve every field on the server (`src/lib/landing/getLanding.ts`) into plain strings for one language, so the browser never sees the other languages.

### 5.3 Text written in code

About 30 public files hold both languages inline: `lang === 'ro' ? '...' : '...'`, small `{en, ro}` tables, or `as 'en' | 'ro'` casts. Anything that isn't `ro` gets English. The biggest:

| File | What |
|---|---|
| `src/lib/tag-labels.ts` | photo tag names |
| `src/components/property/reviews-list-section.tsx`, `review-card.tsx` | review labels and dates |
| `src/components/property/property-page-renderer.tsx` | labels, dates |
| `src/lib/landing/exampleStays.ts` | stay card labels |
| `src/app/properties/[slug]/[[...path]]/page.tsx` | page descriptions, og:locale, hreflang |
| `src/components/landing/landing-renderer.tsx` | its own `t(lang, en, ro)`, 22 labels |
| `src/lib/structured-data.ts` | JSON-LD texts and `inLanguage` |
| `src/lib/website/openStays.ts` | free-dates badges |
| `src/app/booking/check/[slug]/[[...path]]/page.tsx` | page title and description |
| booking-v2 components | date-fns locale, a few labels, `as 'en' \| 'ro'` when booking |

To list them all: `grep -rEc "(lang|language|currentLang|locale|Lang)\s*===?\s*'ro'|=== 'en'\s*\?|\bro:\s*['\"\`]" src --include='*.ts' --include='*.tsx'`, excluding admin, growth and tests.

### 5.4 Emails

- `src/services/emailTemplates.ts` has one table per language (`emailTranslations.en` and `.ro`, about 120 phrases).
- A language without a table gets the whole English table. A table that exists but lacks a key prints "undefined": nothing checks it.
- Dates in email payloads use the date-fns `ro` locale for `ro` and English otherwise (`src/services/guestEmailPayloads.ts`).
- The language is `booking.language || 'en'`.

### 5.5 Guest guide

- `src/app/guide/[bookingId]/_lib/fetch-guide.ts`: `booking.language === 'ro' ? 'ro' : 'en'`, unless `languageOverride` is set.
- Dates are ro-RO or en-GB. Contact names and roles go through `getLocalizedString`.

### 5.6 Dates, numbers and plurals

- `languageToLocale()` in `src/lib/utils.ts`: `ro` gives ro-RO, anything else en-US.
- The date-fns `ro` locale is imported directly in 6 files: the booking widget, the booking page's date pickers and contact actions, and `src/lib/date-short.ts`.
- Guest counts (`src/lib/occupancy.ts`): `type Language = 'ro' | 'en'`, and `asLanguage()` turns anything else into English. Only Romanian and English grammar.
- The landing renderer has its own `fmtRange` (ro-RO or en-GB), `nightsWord`, and `money()`, which uses ro-RO grouping for Romanian ("1.658 RON") and en-US otherwise.

## 6. The language menu and switching inside a page

- The dropdown (`src/components/language-selector.tsx`) lists `LANGUAGE_OPTIONS`, which is a separate list from `SUPPORTED_LANGUAGES`. It's in the site header and on the booking page.
- Picking a language calls `switchLanguage`. It saves the choice to localStorage, swaps the dictionary and rewrites the URL with `history.replaceState`, without loading the page again.
- The footer has plain links to the same page in the other languages. They do a full page load, so the server renders the page in the new language. They follow `SUPPORTED_LANGUAGES`, and names come from `LANGUAGE_OPTIONS`, or the code in capitals.
- Tested live on 11 Dec:
  - On `/ro`, picking English: the URL becomes `/` and the header and dictionary text turn English, but `<html lang>` stays `ro`. Text the server already resolved stays Romanian until a reload.
  - On `/lp/craciun-stil-vechi/ro`, picking English: the header buttons turn English, the menu labels and the whole page copy stay Romanian, `<html lang>` becomes `en`, and the URL doesn't change. A mixed page.
- I changed neither. Both are en/ro visitor behaviour, so they're on the owner's list in the plan.

## 7. Search engines and machines

- `src/app/sitemap.ts`: every page in every `SUPPORTED_LANGUAGES` language, each with hreflang alternates and x-default pointing to English. Landing pages aren't in it.
- Property page metadata: a canonical per language, but hreflang is hardcoded to en, ro and x-default, and og:locale is hardcoded to ro_RO or en_US. They don't follow the list.
- Landing pages: `noindex, follow`, no hreflang.
- `src/app/llms.txt/route.ts`: one line per page per live language.
- JSON-LD (`src/lib/structured-data.ts`): `inLanguage` is `ro` or `en`. Texts pick `value[lang] || value.en || value.ro`.

## 8. Fonts and scripts

- The chalet's theme is `forest`, which uses Lora from Google Fonts. Lora has Cyrillic, and Google only downloads it when the page uses those characters. Live check: every text element on the chalet's pages uses Lora first.
- Inter is the fallback font. The root layout loads it through `next/font` with only the `latin` and `latin-ext` subsets. The landing page also loads Inter from Google Fonts, which does include Cyrillic.
- Other theme fonts: Montserrat and Playfair Display have Cyrillic. DM Sans doesn't. None of the five has Hebrew.
- Nothing sets `dir` on `<html>`. Everything is left-to-right.

## 9. Admin editors (where guest text is written)

- `src/app/admin/website/_components/multilingual-input.tsx` is the shared field for the website editor (about 20 block forms and the navigation), the landing editor and the guide editor.
- Its `normalize()` always returns `{en, ro}`. As soon as a field is edited, any other language in it is dropped. A plain string is treated as English. A language that wasn't typed in is written as `''`.
- The landing editor's own `asMl()` treats a plain string as Romanian, while the input treats it as English. Two rules for the same value.
- Saves use `set(..., {merge: true})`.
  - Inside a map, Firestore merges key by key, so an extra language already in the database survives an edit.
  - Arrays are written whole, so an edited item loses the language the input dropped. This covers house rules, photo captions, location distances, menu items and landing `exampleStays`. Items that weren't edited go back unchanged.
- The landing editor's "regenerate stays" replaces `exampleStays` entirely.
- A seed that writes a whole document with `set()`, like `scripts/seed-craciun-stil-vechi-landing.ts`, replaces everything edited in admin.

## 10. Currency

### 10.1 The list and the rates

- `SUPPORTED_CURRENCIES = ['USD', 'EUR', 'RON']` in `src/types/index.ts`.
- Rates are constants in `src/contexts/CurrencyContext.tsx`: USD 1, EUR 0.92, RON 4.58. There are no live rates.
- So 1 EUR = 4.98 RON on the site. The Moldova prices use EUR = round(RON / 4.58 × 0.92).

### 10.2 How a currency is chosen (browser only)

| Step | Where | Rule |
|---|---|---|
| start | `CurrencyProvider` in the root layout | sessionStorage `selectedDisplayCurrency`, else USD. USD only lasts until the page sets a default. |
| the page sets a default | property page renderer, landing renderer, booking page: `setDefaultCurrency(property.baseCurrency)` | If the visitor hasn't chosen (`sessionStorage.userCurrencyChoice` unset): time zone Europe/Bucharest gives the property's base currency (RON for the chalet), anything else gives EUR. Saved to sessionStorage. |
| the visitor picks | currency dropdown, `setSelectedCurrency` | saved for the session, and marks `userCurrencyChoice` |
| a booking link has `?currency=` | `booking-client-layout.tsx`, `setSelectedCurrencyTemporary` | used on that page, not saved |

- Language plays no part. A Russian browser in Chisinau sees euros. A Russian browser in Bucharest sees lei.
- The server doesn't know the visitor's currency, so the server HTML shows base-currency values and the browser converts them after load.

### 10.3 Formatting

- RON: "2,415 lei", always en-US grouping, whatever the language.
- EUR and USD: `Intl.NumberFormat(undefined, ...)`, which uses the browser's own locale. Live on 11 Dec: an en-GB browser sees "€485" and a ru-RU browser sees "485 €". A four-digit euro amount would read "1 253 €" on a Russian browser and "1.253 €" on a Romanian one, not the "2,415" format.
- Landing pages format money themselves (section 5.6): "1.658 RON" on Romanian landing pages.
- The header's mobile line "From 350 lei/night" isn't converted. On an English phone outside Romania it shows lei while the rest of the page shows euros (seen live).

### 10.4 Paying

- The booking page sends the selected currency to `createCheckoutSession` and `createHoldCheckoutSession`, which charge in it. The booking's `pricing.currency` is checked against the payment currency. What the visitor sees is what Stripe charges.
- Stripe Checkout gets no `locale`, so its page follows the browser language.

### 10.5 Landing pages

- `landingPages.currency`, when set, goes into every booking link as `currency=`. Otherwise the property's base currency does.
- Stay cards print `priceHint` in the base currency (RON) only. That's why euro pages type their prices into the copy.

## 11. What follows the language list and what doesn't

Adding a code to `SUPPORTED_LANGUAGES` switches all of these on at once:

- middleware: `/{code}/...` on the domain, `/properties/{slug}/{code}`, `/lp/{campaign}/{code}`, and `x-language` from the path
- the provider accepting the code, and browser detection
- route parsing in the property, booking and landing pages
- sitemap entries and their hreflang, and llms.txt
- footer language links, with the code in capitals as the name until `LANGUAGE_OPTIONS` has it
- the zod `language` field in the booking and inquiry actions, so the code gets stored on bookings
- background preloading of `/locales/{code}.json`, which 404s if the file doesn't exist

These don't follow it and need work for each new language:

- `LANGUAGE_OPTIONS`: the dropdown and the language names
- `server-translations.ts`: a fixed import map
- property page hreflang and og:locale: hardcoded en/ro
- `occupancy.ts` grammar, `languageToLocale()`, the 6 date-fns imports, and the landing renderer's date, money and plural helpers
- the landing renderer's labels, and the other inline text in about 30 files
- emails (a new table), the guide (`=== 'ro'`), email dates
- the `Ml` and `MultilingualString` types, and the admin input
- fonts (fine for Cyrillic on the chalet, nothing for Hebrew) and `dir`
- `src/app/admin/guests/actions.ts`: `z.enum(['en', 'ro'])`, admin only

## 12. Rules that must always hold

Each rule, and whether it holds today.

1. **On the custom domain the language comes from the URL**, and the same URL always serves the same language. Holds.
2. **Existing URLs keep working**: `/`, `/{page}`, `/ro`, `/ro/{page}`, `/booking/check/{slug}[/ro]`, `/lp/{campaign}[/{lang}]`. Ads, emails, guides and the sitemap point at them. Holds.
3. **`<html lang>` matches the text on screen, in the server HTML too.** Broken in three places:
   - the Romanian booking page, where the server says `en`
   - `/lp/{campaign}` without a language segment, where the server says `en`
   - after switching from the dropdown on a property page, where it stays `ro`
4. **No visitor sees a raw key, "undefined" or an empty text where copy belongs.** Holds for en/ro because both dictionaries are complete. Nothing enforces it.
5. **A language is offered (routes, menu, sitemap, hreflang, detection) only when its text is complete.** Holds for en/ro. Nothing enforces it.
6. **One page, one language.** Broken after the dropdown switch on landing pages.
7. **A booking's emails and guide are in the language the guest booked in**, otherwise English. Holds.
8. **Admin never deletes a language it doesn't edit.** Broken (section 9). Fixed in Phase 1 (section 16).
9. **Currency follows place, not language**, and a visitor's explicit choice wins for the session. Holds.
10. **What the visitor sees is what Stripe charges.** Holds.
11. **One set of rates everywhere** (USD 1, EUR 0.92, RON 4.58): the booking page, checkout and the landing seeds. Holds.
12. **Numbers use the "2,415" format in every language**, until the owner says otherwise. Holds for lei on the main site. Not for euros on non-English browsers, and not on Romanian landing pages ("1.658 RON").
13. **No "lei" for a Moldovan audience**, euros instead. Holds on the Moldova landing page. MDL isn't supported.
14. **No language or currency rule names a property** (multi-property). Holds in the language system. Content is per property.

## 13. Known quirks, left alone on purpose

From the brief and `docs/website-fine-tuning-context.md`, plus what I found on 11 Dec. Don't change these without asking the owner.

- The booking page's currency label can show "$ USD" while prices are in lei. Parked. The landing page header shows it too.
- The landing page's gallery link points at `/ro/gallery`.
- Romanian browsers on `/` get English (section 4).
- The three `<html lang>` mismatches and the dropdown behaviour (sections 2 and 6).
- The mobile header's "From 350 lei" stays in lei on English pages abroad (section 10.3). The code converts the price to the visitor's currency and then labels it with the property's (`formatPrice(displayPrice, baseCurrency)` in `generic-header-multipage.tsx`), and the label keeps the server's text through hydration. So the visitor sees either the server's "350 lei" or the wrong "70 lei", depending on timing. Sampled live on 11 Dec: 5 of 8 loads "350 lei", 3 of 8 "70 lei". The same race leaves the currency dropdown at "$ USD" or not.
- Euro amounts follow the browser's number format (section 10.3).
- The server and the browser fall back differently for a missing dictionary key and for an empty field (sections 5.1 and 5.2).
- `/lp/craciun-stil-vechi/ru` already answers today: the route ignores `ru` and serves the Romanian page, with `lang="en"` in the server HTML.

## 14. Corrections to the brief (`plans/multilingual-brief.md`)

- The dropdown reads `LANGUAGE_OPTIONS`, not `SUPPORTED_LANGUAGES`. Adding `ru` to the list alone wouldn't add "Русский" to the menu, but it would add an "RU" link to the footer.
- hreflang and og:locale on property pages are hardcoded to en/ro. Only the sitemap's hreflang follows the list.
- The browser's `tc()` accepts an empty string at the first step too, not only at the later ones.
- Arrays lose the extra language only for items that are actually edited.
- The chalet's font (Lora) already covers Cyrillic. Adding the `cyrillic` subset to Inter isn't needed for the chalet, and it would add a font download to every en/ro page.
- `npx tsc --noEmit` shows 61 errors in 11 test files, not 13. All are in test files.

## 15. Baseline, 11 Dec 2026

- jest: 18 failing suites, 64 failing tests. The language-system ones are `unified-system.test.tsx` (7) and `performance.test.tsx` (1).
- `npx tsc --noEmit`: 61 errors, all in 11 test files.
- `npm run build`: passes.
- Live snapshot at 390 and 1440 px of: the en and ro home, gallery and booking pages (with and without dates), the 5 published landing pages, the draft `aug-heat` (404, as it should), `/lp/craciun-stil-vechi` with no language and with `/ru`, and a Russian browser on `/`. For each page: server and browser `<html lang>`, title, hreflang, canonical, visible text, prices and links. Taken with `plans/multilingual-tools/snapshot.js`, stored in `plans/multilingual-tools/baseline-2026-12-11/` with the jest failure names and the tsc output. All local and git-ignored.

## 16. What Phase 1 changed (Russian landing page, 11 Dec 2026)

- **One registry.** `LANGUAGES` in `src/lib/language-constants.ts` gives each language a status (`live`, `landing`, `draft`), a direction, a date locale and a fallback. `SUPPORTED_LANGUAGES` and `LANGUAGE_OPTIONS` are derived from the live entries and keep their exact values (`en`, `ro`). A test pins them. Russian is `landing`.
- **Only the landing route takes Russian.** `LANDING_LANGUAGES` (live plus landing) is read by the middleware's `/lp` branch, the landing route and the provider's check of a server-given language. Nothing else routes, lists, detects or stores Russian. A campaign answers `/ru` only if its headline has Russian text; any other campaign redirects `/ru` to its own page, keeping the query string.
- **Dictionaries.** `public/locales/ru.json` holds only what a landing page shows. The server fills its gaps from the registry fallback (English), so a gap shows English, never a raw key; tests and the page check fail on any English left. Live languages are served exactly as before.
- **For a landing-only language the provider keeps the server's dictionary** instead of re-fetching the partial file. en/ro keep the old path, re-fetch included: skipping it for them too changed timing after mount, and the mobile header's price label is decided by a race between hydration and the currency default (see section 13), so it was put back.
- **Landing labels** moved from inline `t(lang, en, ro)` in the renderer to `landing.*` keys, resolved on the server (`src/lib/landing/labels.ts`), so they stay in the page language. en/ro text is word for word the same (tested), with one correction: a count of exactly 1 now reads "1 review" / "1 recenzie" (was "1 reviews" / "1 recenzii"). No page shows a count of 1 today.
- **Plurals** go through `Intl.PluralRules` (`src/lib/plural.ts`). `occupancy.ts` has Russian guest counts.
- **A landing page in a language the site lacks** gets a small header and footer (no menu, no language or currency dropdown), links into the site with full page loads, and links into `siteLanguage` (a new optional landing field; the Moldova page sets `ro`). Its dates read "7-10 января" and its rating "4,9"; en/ro keep their exact formats, including the en dash in date ranges.
- **Admin.** `multilingual-input.tsx` keeps every language in a value, shows a tab for any extra language, and no longer writes `''` for a language nobody typed in. So a field edited from now on with one language missing shows the other language on the guest page instead of a blank.
- **The Moldova seed** writes Romanian and Russian from one run, and refuses to overwrite a page edited in admin unless given `--force`.

