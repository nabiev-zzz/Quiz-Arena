import { normalizeUzbekLatin } from './uzbek-latin';

describe('normalizeUzbekLatin', () => {
  it('converts Uzbek digraphs and apostrophe letters', () => {
    expect(normalizeUzbekLatin('Shahar, chiroyli, g‘alaba, o‘quvchi')).toBe('Şahar, çiroyli, ğalaba, öquvçi');
  });

  it('supports straight and alternate apostrophes and uppercase letters', () => {
    expect(normalizeUzbekLatin("G'oya, Oʻzbekiston, SH va CH")).toBe('Ğoya, Özbekiston, Ş va Ç');
  });

  it('does not change standalone g', () => {
    expect(normalizeUzbekLatin('gap va gilos')).toBe('gap va gilos');
  });
});
