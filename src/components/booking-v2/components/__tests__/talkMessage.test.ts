/**
 * The prefilled WhatsApp message is now the page's primary conversion route, so what it says is
 * load-bearing rather than cosmetic.
 *
 * The regression that prompted these: the quoted total was sent as `pricing.totalPrice` +
 * `pricing.currency` — the pricing API's BASE currency, not the one on screen. A visitor reading
 * "1,415 lei" could send "284 EUR", so the conversation opened with the owner and the guest
 * disagreeing about the price. The fix is that the caller now passes the already-formatted string the
 * screen renders, and `shownTotal` is deliberately typed as a string for exactly that reason: there
 * is no raw number here to convert wrongly.
 */
import { buildTalkMessageLines } from '../GuestContactActions';

/** Stand-in for the real `t`: renders the fallback with {{var}} interpolation, like LanguageProvider. */
const t = (_key: string, fallback: string, vars?: Record<string, string | number>) =>
  Object.entries(vars ?? {}).reduce(
    (out, [k, v]) => out.replace(new RegExp(`{{${k}}}`, 'g'), String(v)),
    fallback,
  );

const base = { propertyName: 'Prahova Mountain Chalet', guestCount: 5, t } as const;

describe('buildTalkMessageLines', () => {
  it('carries dates, party size and the quoted total', () => {
    const lines = buildTalkMessageLines({
      ...base, variant: 'general', stay: '14 sept – 17 sept', shownTotal: '1,415 lei',
    });
    expect(lines).toEqual([
      "Hello! I'm interested in Prahova Mountain Chalet.",
      'Dates: 14 sept – 17 sept, 5 guests.',
      'Quoted total: 1,415 lei.',
    ]);
  });

  it('quotes the total exactly as given, with no second currency label', () => {
    // The template used to be "{{total}} {{currency}}". Passing a formatted string into that would
    // have produced "1,415 lei RON."
    const [, , quoted] = buildTalkMessageLines({
      ...base, variant: 'general', stay: '2 oct – 4 oct', shownTotal: '1,253 lei',
    });
    expect(quoted).toBe('Quoted total: 1,253 lei.');
    expect(quoted).not.toMatch(/RON|EUR|USD/);
  });

  it('passes a euro total through unchanged, so the message follows the currency switcher', () => {
    const lines = buildTalkMessageLines({
      ...base, variant: 'general', stay: 'Oct 2 – Oct 4', shownTotal: '€253',
    });
    expect(lines[2]).toBe('Quoted total: €253.');
  });

  it('omits the total line entirely when there is no price', () => {
    const lines = buildTalkMessageLines({
      ...base, variant: 'general', stay: '14 sept – 17 sept', shownTotal: null,
    });
    expect(lines).toHaveLength(2);
    expect(lines.join('\n')).not.toMatch(/total/i);
  });

  it('omits the dates line when the visitor has no dates', () => {
    const lines = buildTalkMessageLines({ ...base, variant: 'general', stay: null, shownTotal: null });
    expect(lines).toEqual(["Hello! I'm interested in Prahova Mountain Chalet."]);
  });

  it('asks rather than states in the no-dates entry state', () => {
    const lines = buildTalkMessageLines({ ...base, variant: 'no-dates', stay: null, shownTotal: null });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('Which dates do you have free?');
  });

  it('names the attempted stay and the party when the dates came back taken', () => {
    const lines = buildTalkMessageLines({
      ...base, variant: 'unavailable', stay: '23 sept - 30 sept', shownTotal: null,
    });
    expect(lines).toEqual(['Hello! I tried 23 sept - 30 sept at Prahova Mountain Chalet, for 5 guests, but those dates show as taken. What else is free?']);
  });

  it('never says "taken" for a stay that only fell short of the minimum', () => {
    // 4-6 Jan 2027 under a 3-night minimum: every night was free. The old text told the owner the
    // dates "show as taken", so the conversation opened on something false.
    const lines = buildTalkMessageLines({
      ...base, guestCount: 3, variant: 'min-stay', stay: '4 ian - 6 ian', shownTotal: null, minNights: 3,
    });
    expect(lines).toEqual([
      "Hello! I'm interested in Prahova Mountain Chalet, 4 ian - 6 ian, for 3 guests. The site shows a 3-night minimum for these dates. What would you suggest?",
    ]);
    expect(lines[0]).not.toMatch(/taken/i);
  });

  it('writes a party of one as one guest, not "1 guests"', () => {
    const [line] = buildTalkMessageLines({
      ...base, guestCount: 1, variant: 'unavailable', stay: '4 ian - 6 ian', shownTotal: null,
    });
    expect(line).toContain('for 1 guest,');
  });

  it('falls back to the general message when min-stay has no number to quote', () => {
    const [line] = buildTalkMessageLines({
      ...base, variant: 'min-stay', stay: '4 ian - 6 ian', shownTotal: null, minNights: null,
    });
    expect(line).toBe("Hello! I'm interested in Prahova Mountain Chalet.");
  });

  it('falls back to the general message when unavailable has no stay to name', () => {
    // Guard against "I tried null at ..." — the variant needs a stay, and without one it must not
    // produce a sentence with a hole in it.
    const lines = buildTalkMessageLines({ ...base, variant: 'unavailable', stay: null, shownTotal: null });
    expect(lines[0]).not.toContain('null');
    expect(lines[0]).toContain("I'm interested in");
  });

  it('never emits an unreplaced placeholder', () => {
    for (const variant of ['general', 'unavailable', 'min-stay', 'no-dates'] as const) {
      const lines = buildTalkMessageLines({
        ...base, variant, stay: '14 sept - 17 sept', shownTotal: '1,415 lei', minNights: 3,
      });
      expect(lines.join('\n')).not.toMatch(/\{\{|\}\}/);
    }
  });
});
