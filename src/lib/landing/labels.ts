/**
 * The landing page's fixed labels, in the page's language, resolved on the server.
 *
 * They used to live in the renderer as `t(lang, en, ro)`, which gave every language but Romanian the
 * English text. Now they are dictionary keys (`landing.*` in public/locales), so a language is added
 * by translating, not by editing code.
 *
 * Resolved here rather than with the client `t()` so that, like every other text on a landing page,
 * they stay in the page's language: the header's language menu on an en/ro landing page swaps the
 * client dictionary, and the labels must not follow it while the page copy stays put. Server-only:
 * importing the dictionaries into the client renderer would ship all of them to every visitor.
 */
import { serverT } from '@/lib/language-system/server-translations';
import { getLanguageInfo } from '@/lib/language-constants';
import type { PluralForms } from '@/lib/plural';
import type { LandingLabels } from './contracts';

function plural(lang: string, key: string): PluralForms {
  const other = serverT(lang, `${key}.other`);
  const forms: PluralForms = { other };
  for (const category of ['zero', 'one', 'two', 'few', 'many'] as const) {
    const word = serverT(lang, `${key}.${category}`, other);
    if (word !== other) forms[category] = word;
  }
  return forms;
}

export function buildLandingLabels(
  lang: string,
  opts: { city?: string | null; linkLanguage: string },
): LandingLabels {
  const t = (key: string, variables?: Record<string, string>) => serverT(lang, key, undefined, variables);
  return {
    dateLocale: getLanguageInfo(lang)?.dateLocale ?? 'en-GB',
    reviews: plural(lang, 'landing.reviews'),
    nights: plural(lang, 'landing.nights'),
    wholeChalet: t('landing.wholeChalet'),
    from: t('landing.from'),
    perNight: t('landing.perNight'),
    availableDates: t('landing.availableDates'),
    checkDates: t('landing.checkDates'),
    messageWhatsApp: t('landing.messageWhatsApp'),
    callUs: t('landing.callUs'),
    otherDates: t('landing.otherDates'),
    staysTitle: t('landing.staysTitle'),
    staysSubtitle: t('landing.staysSubtitle'),
    bestValue: t('landing.bestValue'),
    bookThis: t('landing.bookThis'),
    weekTooMuch: t('landing.weekTooMuch'),
    seeAllPhotos: t('landing.seeAllPhotos'),
    ratingFrom: t('landing.ratingFrom'),
    closingTitle: opts.city ? t('landing.seeYouIn', { city: opts.city }) : t('landing.readyWhenYouAre'),
    closingDefault: t('landing.closingDefault'),
    seeAvailability: t('landing.seeAvailability'),
    contact: t('footer.contact'),
    rights: t('footer.rights'),
    privacyPolicy: t('footer.privacyPolicy'),
    terms: t('footer.terms'),
    cookieSettings: t('footer.cookieSettings'),
    legalLanguageNote: t(`landing.legalIn.${opts.linkLanguage}`),
  };
}
