/** @jest-environment node */
/**
 * The landing page's labels moved from inline `t(lang, en, ro)` in the renderer to the dictionaries.
 *
 * 1. English and Romanian must read exactly as before: the old inline strings are pinned below.
 * 2. Russian must have no English left in it: every label differs from the English one and carries no
 *    Latin letters, apart from the brand names a Russian page writes in Latin too.
 * 3. Every language has the plural words its own plural rules ask for.
 */
import { buildLandingLabels } from '../labels';
import { pluralForm } from '@/lib/plural';
import { LANGUAGES } from '@/lib/language-constants';
import en from '../../../../public/locales/en.json';
import ro from '../../../../public/locales/ro.json';
import ru from '../../../../public/locales/ru.json';

// The renderer's inline labels as they were on 11 Dec 2026 (commit 799eedf).
const BEFORE = {
  en: {
    wholeChalet: 'Whole chalet,', from: 'from', perNight: ' / night', availableDates: 'Available dates',
    checkDates: 'Check dates', messageWhatsApp: 'Message us on WhatsApp', callUs: 'Call us',
    otherDates: 'Looking for other dates?', staysTitle: 'Stays that fit this window',
    staysSubtitle: 'Real dates, ready to book.', bestValue: 'Best value', bookThis: 'Book this',
    weekTooMuch: 'Or, if a full week is too much', seeAllPhotos: 'See all the photos', ratingFrom: 'from',
    closingDefault: 'Call us for the best price, or check the dates online.', seeAvailability: 'See availability',
  },
  ro: {
    wholeChalet: 'Toată casa,', from: 'de la', perNight: ' / noapte', availableDates: 'Date libere',
    checkDates: 'Vezi datele', messageWhatsApp: 'Scrie-ne pe WhatsApp', callUs: 'Sună-ne',
    otherDates: 'Caut alte date', staysTitle: 'Sejururi potrivite pentru această perioadă',
    staysSubtitle: 'Date reale, gata de rezervare.', bestValue: 'Cea mai bună ofertă', bookThis: 'Rezervă',
    weekTooMuch: 'Sau, dacă o săptămână întreagă e prea mult', seeAllPhotos: 'Vezi toate pozele', ratingFrom: 'din',
    closingDefault: 'Sună-ne pentru cel mai bun preț, sau vezi datele online.', seeAvailability: 'Vezi disponibilitatea',
  },
};

describe('landing labels: en and ro unchanged', () => {
  for (const lang of ['en', 'ro'] as const) {
    it(`${lang} reads exactly as the old inline labels`, () => {
      const labels = buildLandingLabels(lang, { city: 'Comarnic', linkLanguage: lang });
      for (const [key, text] of Object.entries(BEFORE[lang])) {
        expect([key, (labels as unknown as Record<string, string>)[key]]).toEqual([key, text]);
      }
    });
  }

  it('closing title as before, with and without a town', () => {
    expect(buildLandingLabels('en', { city: 'Comarnic', linkLanguage: 'en' }).closingTitle).toBe('See you in Comarnic');
    expect(buildLandingLabels('en', { city: null, linkLanguage: 'en' }).closingTitle).toBe('Ready when you are');
    expect(buildLandingLabels('ro', { city: 'Comarnic', linkLanguage: 'ro' }).closingTitle).toBe('Te așteptăm la Comarnic');
    expect(buildLandingLabels('ro', { city: null, linkLanguage: 'ro' }).closingTitle).toBe('Te așteptăm');
  });

  it('night counts as before for every count up to 120', () => {
    const enL = buildLandingLabels('en', { linkLanguage: 'en' });
    const roL = buildLandingLabels('ro', { linkLanguage: 'ro' });
    for (let n = 0; n <= 120; n++) {
      expect(pluralForm(enL.nights, n, enL.dateLocale)).toBe(n === 1 ? 'night' : 'nights');
      expect(pluralForm(roL.nights, n, roL.dateLocale)).toBe(n === 1 ? 'noapte' : 'nopți');
    }
  });

  it('review counts as before, except that 1 is now singular', () => {
    const enL = buildLandingLabels('en', { linkLanguage: 'en' });
    const roL = buildLandingLabels('ro', { linkLanguage: 'ro' });
    for (let n = 2; n <= 300; n++) {
      expect(pluralForm(enL.reviews, n, enL.dateLocale)).toBe('reviews');
      expect(pluralForm(roL.reviews, n, roL.dateLocale)).toBe('recenzii');
    }
    expect(pluralForm(enL.reviews, 1, enL.dateLocale)).toBe('review');
    expect(pluralForm(roL.reviews, 1, roL.dateLocale)).toBe('recenzie');
  });
});

describe('landing labels: Russian', () => {
  const ruL = buildLandingLabels('ru', { city: 'Comarnic', linkLanguage: 'ro' });
  const enL = buildLandingLabels('en', { city: 'Comarnic', linkLanguage: 'ro' });
  const strings = Object.entries(ruL).filter(([, v]) => typeof v === 'string') as Array<[string, string]>;
  // Brand and currency names a Russian page writes in Latin letters too.
  const ALLOWED_LATIN = ['WhatsApp', 'cookie'];

  it('has no label left in English', () => {
    for (const [key, text] of strings) {
      if (key === 'dateLocale') continue;
      expect([key, text]).not.toEqual([key, (enL as unknown as Record<string, string>)[key]]);
    }
  });

  it('has no Latin letters apart from brand names', () => {
    for (const [key, text] of strings) {
      if (key === 'dateLocale') continue;
      const rest = ALLOWED_LATIN.reduce((t, word) => t.split(word).join(''), text);
      expect([key, rest.match(/[A-Za-z]+/g)]).toEqual([key, null]);
    }
  });

  it('counts nights and reviews in Russian', () => {
    const word = (n: number) => pluralForm(ruL.nights, n, ruL.dateLocale);
    expect([1, 2, 5, 11, 21, 22, 25].map(word)).toEqual(['ночь', 'ночи', 'ночей', 'ночей', 'ночь', 'ночи', 'ночей']);
    const rev = (n: number) => pluralForm(ruL.reviews, n, ruL.dateLocale);
    expect([1, 3, 110, 101].map(rev)).toEqual(['отзыв', 'отзыва', 'отзывов', 'отзыв']);
  });

  it('names the legal pages as Romanian when the page links into the Romanian site', () => {
    expect(ruL.legalLanguageNote).toBe('на румынском');
  });
});

describe('dictionaries', () => {
  type Dict = Record<string, unknown>;
  const flat = (o: Dict, p = ''): Array<[string, string]> =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v as Dict, `${p}${k}.`) : [[`${p}${k}`, String(v)]]));
  const placeholders = (s: string): string[] => [...(s.match(/{{\w+}}/g) ?? [])].sort();
  const enFlat = new Map(flat(en as Dict));

  it('ro, a live language, has every English key, non-empty, with the same placeholders', () => {
    const roFlat = new Map(flat(ro as Dict));
    for (const [key, text] of enFlat) {
      // Plural sets are checked by category below: ro has `few`, which en doesn't.
      if (/\.(zero|one|two|few|many|other)$/.test(key)) continue;
      expect([key, roFlat.has(key)]).toEqual([key, true]);
      expect([key, roFlat.get(key) === '']).toEqual([key, false]);
      expect([key, placeholders(roFlat.get(key)!)]).toEqual([key, placeholders(text)]);
    }
  });

  it('ru has every landing key, and no placeholder English lacks', () => {
    const ruFlat = new Map(flat(ru as Dict));
    for (const [key] of enFlat) {
      if (!key.startsWith('landing.') || /\.(zero|one|two|few|many|other)$/.test(key)) continue;
      expect([key, ruFlat.has(key)]).toEqual([key, true]);
    }
    // A translation may drop a placeholder its grammar can't carry (ru `seeYouIn` names no town),
    // but it must never use one the code doesn't supply.
    for (const [key, text] of ruFlat) {
      for (const ph of placeholders(text)) {
        expect({ key, ph, inEnglish: placeholders(enFlat.get(key) ?? '').includes(ph) }).toEqual({ key, ph, inEnglish: true });
      }
    }
  });

  it('ru has every cookie notice key and every footer key the small footer shows', () => {
    // The cookie notice reads its own keys; a key added in English and not here would show English.
    const ruFlat = new Map(flat(ru as Dict));
    const needed = [...enFlat.keys()].filter((k) => k.startsWith('cookieConsent.'))
      .concat(['footer.contact', 'footer.rights', 'footer.privacyPolicy', 'footer.terms', 'footer.cookieSettings']);
    for (const key of needed) expect([key, ruFlat.has(key) && ruFlat.get(key) !== '']).toEqual([key, true]);
  });

  it('every plural set covers the categories its language uses', () => {
    const files: Record<string, Dict> = { en: en as Dict, ro: ro as Dict, ru: ru as Dict };
    for (const lang of LANGUAGES) {
      const landing = (files[lang.code]?.landing ?? {}) as Record<string, Record<string, string>>;
      const needed = new Intl.PluralRules(lang.dateLocale).resolvedOptions().pluralCategories;
      for (const set of ['nights', 'reviews']) {
        for (const category of needed) {
          if (category === 'other') { expect([lang.code, set, landing[set]?.other]).not.toContain(undefined); continue; }
          // A missing category falls back to `other`; that's only right if the language means it.
          if (lang.code === 'ru') expect([lang.code, set, category, landing[set]?.[category]]).not.toContain(undefined);
        }
      }
    }
  });
});
