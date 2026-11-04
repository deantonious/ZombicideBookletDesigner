import { describe, expect, it } from 'vitest';
import { parseRichText, TEXT_SYMBOLS } from './richText';
import { TOKEN_NAMES } from '../../data/assetManifest';

describe('parseRichText', () => {
  it('returns plain text untouched', () => {
    expect(parseRichText('hello')).toEqual(['hello']);
    expect(parseRichText('')).toEqual([]);
  });
  it('parses mixed text', () => {
    const r = parseRichText('Roll [d6] to open the [door].');
    expect(r.map((p) => (typeof p === 'string' ? p : p.token))).toEqual(['Roll ', 'd6', ' to open the ', 'door', '.']);
  });
  it('handles adjacent tokens', () => {
    const r = parseRichText('[d1]-[d2]:');
    expect(r.map((p) => (typeof p === 'string' ? p : p.token))).toEqual(['d1', '-', 'd2', ':']);
  });
  it('keeps unknown tokens literal and merges text', () => {
    expect(parseRichText('a [foo] b [d7]')).toEqual(['a [foo] b [d7]']);
    expect(parseRichText('x [foo][d1]')).toEqual(['x [foo]', TEXT_SYMBOLS[0]]);
  });
  it('is case sensitive (lowercase only)', () => {
    expect(parseRichText('[D1] [Noise]')).toEqual(['[D1] [Noise]']);
  });
});

describe('TEXT_SYMBOLS', () => {
  it('uses only existing token names', () => {
    for (const s of TEXT_SYMBOLS.filter((x) => x.kind === 'image')) {
      expect(TOKEN_NAMES).toContain(s.tokenName);
    }
  });
  it('has unique tokens', () => {
    expect(new Set(TEXT_SYMBOLS.map((s) => s.token)).size).toBe(TEXT_SYMBOLS.length);
  });
});
