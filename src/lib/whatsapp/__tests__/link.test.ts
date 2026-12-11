import { waDigits, waLink } from '../link';

describe('waDigits', () => {
  it('keeps digits only', () => {
    expect(waDigits('+40 723-200-868')).toBe('40723200868');
  });
});

describe('waLink', () => {
  it('encodes the prefilled message', () => {
    expect(waLink('+40723200868', 'Bună ziua! 7-10 ianuarie'))
      .toBe('https://wa.me/40723200868?text=Bun%C4%83%20ziua!%207-10%20ianuarie');
  });

  it('drops the text parameter when there is no message', () => {
    expect(waLink('+40723200868')).toBe('https://wa.me/40723200868');
    expect(waLink('+40723200868', '')).toBe('https://wa.me/40723200868');
  });
});
