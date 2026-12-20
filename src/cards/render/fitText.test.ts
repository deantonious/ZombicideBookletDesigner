import { beforeEach, describe, expect, it } from 'vitest';
import { clearFitTextCache, fitText, measureTextWidthMm } from './fitText';
import { wrapSvgText } from './wrapText';

describe('fitText', () => {
  beforeEach(() => clearFitTextCache());

  it('keeps font size unchanged when text already fits', () => {
    const res = fitText({
      text: 'PISTOL',
      maxWidthMm: 40,
      fontSizeMm: 4.5,
      fontFamily: 'CardCondensed, sans-serif',
      fontWeight: 700,
    });
    expect(res.fontSizeMm).toBe(4.5);
    expect(res.letterSpacingEm).toBe(0);
    expect(res.measuredWidthMm).toBeLessThanOrEqual(40);
  });

  it('shrinks font size and then tracking to fit long text', () => {
    const res = fitText({
      text: '+1 FREE RANGED ACTION OVERDRIVE',
      maxWidthMm: 30,
      fontSizeMm: 3.5,
      minFontSizeMm: 1.8,
      fontFamily: 'CardCondensed, sans-serif',
      fontWeight: 700,
      minLetterSpacingEm: -0.04,
    });
    expect(res.fontSizeMm).toBeLessThan(3.5);
    expect(res.fontSizeMm).toBeGreaterThanOrEqual(1.8);
    expect(res.letterSpacingEm).toBeGreaterThanOrEqual(-0.04);
  });

  it('clamps cleanly at minimum size and tracking for extreme text', () => {
    const res = fitText({
      text: 'SUPERCALIFRAGILISTICEXPIALIDOCIOUS_EXTRA_LONG_TITLE_VALUE',
      maxWidthMm: 12,
      fontSizeMm: 4.0,
      minFontSizeMm: 2.0,
      fontFamily: 'CardCondensed, sans-serif',
      minLetterSpacingEm: -0.04,
    });
    expect(res.fontSizeMm).toBe(2.0);
    expect(res.letterSpacingEm).toBe(-0.04);
  });
});

describe('wrapSvgText', () => {
  it('breaks oversized unbroken words to fit maxWidthMm', () => {
    const longWord = 'SUPERCALIFRAGILISTICEXPIALIDOCIOUS';
    const lines = wrapSvgText({
      text: longWord,
      maxWidthMm: 16,
      fontSizeMm: 3,
      fontFamily: 'CardCondensed, sans-serif',
      fontWeight: 500,
    });
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe(longWord);
    for (const line of lines) {
      expect(measureTextWidthMm(line, 3, 'CardCondensed, sans-serif', 500, 'normal', 0)).toBeLessThanOrEqual(16);
    }
  });

  it('breaks oversized words following normal words and honors maxLines', () => {
    const lines = wrapSvgText({
      text: 'Hi AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      maxWidthMm: 14,
      fontSizeMm: 3,
      fontFamily: 'CardCondensed, sans-serif',
      maxLines: 2,
    });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('Hi');
    expect(lines[1].length).toBeGreaterThan(0);
    expect(measureTextWidthMm(lines[1], 3, 'CardCondensed, sans-serif', 400, 'normal', 0)).toBeLessThanOrEqual(14);
  });
});
