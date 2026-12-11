/**
 * Plural words by the language's own rules, through `Intl.PluralRules`.
 *
 * English and Romanian get by with "1 X, otherwise Xs". Russian has three forms (1 ночь, 2 ночи,
 * 5 ночей, and 21 ночь again), and Hebrew has its own, so a count's word is picked by the plural
 * category the locale assigns to the number, not by `n === 1`.
 *
 * A language lists only the categories it uses; `other` is required and covers the rest.
 */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export function pluralForm(forms: PluralForms, n: number, locale: string): string {
  let category: Intl.LDMLPluralRule = 'other';
  try {
    category = new Intl.PluralRules(locale).select(n);
  } catch {
    // An unknown locale falls back to `other`, which is the plural every language defines.
  }
  return forms[category] ?? forms.other;
}
