/**
 * Server-side access to the UI translation dictionaries.
 *
 * The client provider fetches `/locales/{lang}.json` after mount. Until that lands, every
 * `t(key, fallback)` renders its ENGLISH fallback — which meant a Romanian page was server-rendered,
 * and first-painted, in English ("7 guests / 3 bedrooms / From"). Passing the dictionary down from
 * the server as `initialTranslations` removes that window entirely.
 *
 * Static imports (not `fs`) on purpose: the JSON is bundled with the server build, so there is no
 * file-tracing or working-directory dependency on Cloud Run, and no read at request time.
 */
import en from '../../../public/locales/en.json';
import ro from '../../../public/locales/ro.json';
import ru from '../../../public/locales/ru.json';
import { DEFAULT_LANGUAGE, getLanguageInfo, isLiveLanguage } from '@/lib/language-constants';

type Dictionary = Record<string, unknown>;

const FILES: Record<string, Dictionary> = {
  en: en as Dictionary,
  ro: ro as Dictionary,
  ru: ru as Dictionary,
};

/** `over` on top of `base`, key by key. An empty string in `over` counts as not translated yet. */
function fillFrom(base: Dictionary, over: Dictionary): Dictionary {
  const out: Dictionary = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const under = base[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = fillFrom(under && typeof under === 'object' ? (under as Dictionary) : {}, value as Dictionary);
    } else if (value !== '' && value != null) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * A live language's file is served as it is: it must be complete, and the en/ro objects are the very
 * same ones this module served before the registry existed. A language that isn't live yet (Russian,
 * on landing pages only) has a partial file, so its gaps are filled from its registry fallback. A
 * gap then shows English, never a raw key like "landing.checkDates", and the landing page test fails
 * on any word left in English.
 */
function dictionaryFor(code: string): Dictionary {
  const file = FILES[code] ?? {};
  if (isLiveLanguage(code)) return file;
  const fallback = getLanguageInfo(code)?.fallback;
  return fallback && fallback !== code ? fillFrom(dictionaryFor(fallback), file) : file;
}

const DICTIONARIES: Record<string, Dictionary> = Object.fromEntries(
  Object.keys(FILES).map((code) => [code, dictionaryFor(code)]),
);

/** The UI dictionary for `language`, falling back to the default language for anything unknown. */
export function getServerTranslations(language: string | undefined): Record<string, unknown> {
  if (language && DICTIONARIES[language]) return DICTIONARIES[language];
  return DICTIONARIES[DEFAULT_LANGUAGE] ?? {};
}

/**
 * `t()` for server code: metadata, JSON-LD, sitemap and llms.txt are built before any provider
 * exists. Same lookup and `{{var}}` substitution as the client `t()`, so a key reads the same on
 * both sides. Falls back to the default language's string, then to `fallback`.
 */
export function serverT(
  language: string | undefined,
  key: string,
  fallback?: string,
  variables?: Record<string, string | number>,
): string {
  const lookup = (dict: Record<string, unknown>): string | undefined => {
    let value: unknown = dict;
    for (const k of key.split('.')) {
      if (!value || typeof value !== 'object') return undefined;
      value = (value as Record<string, unknown>)[k];
    }
    return typeof value === 'string' ? value : undefined;
  };

  let result =
    lookup(getServerTranslations(language)) ??
    lookup(getServerTranslations(DEFAULT_LANGUAGE)) ??
    fallback ??
    key;

  if (variables) {
    for (const [name, value] of Object.entries(variables)) {
      result = result.split(`{{${name}}}`).join(String(value));
    }
  }
  return result;
}
