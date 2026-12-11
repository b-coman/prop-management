/**
 * The registry drives every language list. Adding a landing-only language must not change what the
 * live site routes, lists, detects or stores, so the live lists are pinned to their values from
 * before the registry existed (11 Dec 2026).
 */
import {
  LANGUAGES, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, LANDING_LANGUAGES, LANGUAGE_OPTIONS,
  getLanguageInfo, isLiveLanguage,
} from '../language-constants';

describe('language registry', () => {
  it('keeps the live site exactly English and Romanian', () => {
    expect(SUPPORTED_LANGUAGES).toEqual(['en', 'ro']);
    expect(DEFAULT_LANGUAGE).toBe('en');
    expect(LANGUAGE_OPTIONS).toEqual([
      { code: 'en', name: 'English', flag: 'EN' },
      { code: 'ro', name: 'Română', flag: 'RO' },
    ]);
  });

  it('serves Russian on landing pages only', () => {
    expect(LANDING_LANGUAGES).toEqual(['en', 'ro', 'ru']);
    expect(isLiveLanguage('ru')).toBe(false);
    expect(isLiveLanguage('ro')).toBe(true);
    expect(isLiveLanguage('xx')).toBe(false);
  });

  it('gives every language a direction, a date locale and a fallback that exists', () => {
    for (const l of LANGUAGES) {
      expect(['ltr', 'rtl']).toContain(l.dir);
      expect(() => new Intl.DateTimeFormat(l.dateLocale)).not.toThrow();
      if (l.code === DEFAULT_LANGUAGE) expect(l.fallback).toBeNull();
      else expect(getLanguageInfo(l.fallback)).toBeDefined();
    }
  });

  it('keeps the date locales landing pages always printed in', () => {
    // fmtRange used ro-RO for Romanian and en-GB for everything else before the registry.
    expect(getLanguageInfo('en')?.dateLocale).toBe('en-GB');
    expect(getLanguageInfo('ro')?.dateLocale).toBe('ro-RO');
  });

  it('has no duplicate codes', () => {
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(LANGUAGES.length);
  });
});
