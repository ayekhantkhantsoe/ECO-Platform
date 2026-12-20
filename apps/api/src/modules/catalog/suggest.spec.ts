import { editDistance, suggestQuery, tokenize } from './suggest.js';

const vocabulary = new Set(['linen', 'shirt', 'tote', 'canvas', 'قميص']);

describe('suggestQuery', () => {
  it('corrects a misspelt word (C3 "Did you mean linen shirt?")', () => {
    expect(suggestQuery('linnen shirt', vocabulary)).toBe('linen shirt');
    expect(suggestQuery('Shrit', vocabulary)).toBe('shirt');
  });

  it('returns null when every word is known or nothing is close', () => {
    expect(suggestQuery('linen shirt', vocabulary)).toBeNull();
    expect(suggestQuery('helicopter', vocabulary)).toBeNull();
  });

  it('works for Arabic words', () => {
    expect(suggestQuery('قمیص', vocabulary)).toBe('قميص');
  });
});

describe('helpers', () => {
  it('tokenizes Latin and Arabic text', () => {
    expect(tokenize('Linen-shirt, قميص كتان!')).toEqual([
      'linen',
      'shirt',
      'قميص',
      'كتان',
    ]);
  });

  it('counts a swap of two letters as one edit', () => {
    expect(editDistance('shrit', 'shirt')).toBe(1);
    expect(editDistance('tote', 'tote')).toBe(0);
  });
});
