// Language constants shared across the application.
//
// ONE REGISTRY, and every list below is derived from it. A language's `status` decides where it may
// appear, so a language can be added for one campaign page without opening it everywhere at once:
//
//   live     the whole guest site: routes (/ro/...), detection, sitemap, hreflang, the language menu,
//            footer links, booking actions (and therefore emails). Needs a complete UI dictionary.
//   landing  campaign landing pages only (/lp/{campaign}/{code}). Nothing else routes it, lists it or
//            stores it on a booking. Its dictionary may be partial: the server fills the gaps from
//            `fallback`, and the landing page test fails on any word left in the fallback language.
//   draft    nowhere yet. For translations in progress.
//
// See docs/language-system.md for every place these lists are read.

export type LanguageStatus = 'live' | 'landing' | 'draft';

export interface LanguageInfo {
  code: string;
  status: LanguageStatus;
  /** How the language names itself, for the switcher and for links between language versions. */
  name: string;
  /** Short label next to the name in the switcher. */
  flag: string;
  dir: 'ltr' | 'rtl';
  /**
   * BCP 47 locale for dates on landing pages (and, from Phase 2, everywhere). Note that
   * `languageToLocale()` in lib/utils still says en-US for English; landing pages use en-GB.
   */
  dateLocale: string;
  /** Where text missing in this language comes from. */
  fallback: string | null;
}

export const LANGUAGES: readonly LanguageInfo[] = [
  { code: 'en', status: 'live', name: 'English', flag: 'EN', dir: 'ltr', dateLocale: 'en-GB', fallback: null },
  { code: 'ro', status: 'live', name: 'Română', flag: 'RO', dir: 'ltr', dateLocale: 'ro-RO', fallback: 'en' },
  { code: 'ru', status: 'landing', name: 'Русский', flag: 'RU', dir: 'ltr', dateLocale: 'ru-RU', fallback: 'en' },
];

/** The live languages: everything that routes, lists, detects or stores a language reads this. */
export const SUPPORTED_LANGUAGES: string[] = LANGUAGES.filter((l) => l.status === 'live').map((l) => l.code);
export const DEFAULT_LANGUAGE = 'en';

/** Languages a campaign landing page may be served in: live plus landing-only. */
export const LANDING_LANGUAGES: string[] = LANGUAGES
  .filter((l) => l.status === 'live' || l.status === 'landing')
  .map((l) => l.code);

// How each live language names itself, for the switcher and for plain links between language versions
export const LANGUAGE_OPTIONS = LANGUAGES
  .filter((l) => l.status === 'live')
  .map(({ code, name, flag }) => ({ code, name, flag }));

export function getLanguageInfo(code: string | null | undefined): LanguageInfo | undefined {
  return LANGUAGES.find((l) => l.code === code);
}

export function isLiveLanguage(code: string | null | undefined): boolean {
  return getLanguageInfo(code)?.status === 'live';
}
