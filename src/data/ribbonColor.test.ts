import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  normalizeHex,
  resolveRibbonColor,
  RIBBON_PALETTE,
  RIBBON_STAIN_MIN_CONTRAST,
  ribbonStainColor,
} from './ribbonColor';

const ACCENT = '#CD3E20';

describe('normalizeHex', () => {
  it('accepts 3- and 6-digit hex with or without leading #', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC');
    expect(normalizeHex('abc')).toBe('#AABBCC');
    expect(normalizeHex('#21f')).toBe('#2211FF');
    expect(normalizeHex('#aabbcc')).toBe('#AABBCC');
    expect(normalizeHex('aabbcc')).toBe('#AABBCC');
    expect(normalizeHex('  #ed287f  ')).toBe('#ED287F');
  });

  it('rejects invalid inputs', () => {
    expect(normalizeHex('')).toBeNull();
    expect(normalizeHex('#12')).toBeNull();
    expect(normalizeHex('#1234')).toBeNull();
    expect(normalizeHex('#gggggg')).toBeNull();
    expect(normalizeHex('zz')).toBeNull();
  });
});

describe('resolveRibbonColor', () => {
  it('returns undefined when absent or invalid', () => {
    expect(resolveRibbonColor({})).toBeUndefined();
    expect(resolveRibbonColor({ ribbonColor: undefined })).toBeUndefined();
    expect(resolveRibbonColor({ ribbonColor: '' })).toBeUndefined();
    expect(resolveRibbonColor({ ribbonColor: 'not-a-color' })).toBeUndefined();
  });

  it('normalizes valid stored values', () => {
    expect(resolveRibbonColor({ ribbonColor: '#21f' })).toBe('#2211FF');
    expect(resolveRibbonColor({ ribbonColor: 'ed287f' })).toBe('#ED287F');
  });
});

describe('contrastRatio and ribbonStainColor', () => {
  it('keeps the accent stain for default yellow and high-contrast values', () => {
    expect(contrastRatio('#FFCC01', ACCENT)).toBeGreaterThan(RIBBON_STAIN_MIN_CONTRAST);
    expect(contrastRatio('#FFCC01', ACCENT)).toBeCloseTo(3.2, 1);
    expect(ribbonStainColor(undefined, ACCENT)).toBe(ACCENT);
    expect(ribbonStainColor('#FFCC01', ACCENT)).toBe(ACCENT);
  });

  it('switches the stain separator to white for every expansion palette colour', () => {
    const expansions = RIBBON_PALETTE.filter((entry) => entry.hex !== undefined);
    expect(expansions.length).toBe(5);
    for (const entry of expansions) {
      expect(contrastRatio(entry.hex!, ACCENT), entry.id).toBeLessThan(RIBBON_STAIN_MIN_CONTRAST);
      expect(ribbonStainColor(entry.hex, ACCENT), entry.id).toBe('#FFFFFF');
    }
  });

  it('pins expected contrast values for expansion colours against #CD3E20', () => {
    expect(contrastRatio('#ED287F', ACCENT)).toBeCloseTo(1.2, 1);
    expect(contrastRatio('#1DAB4A', ACCENT)).toBeCloseTo(1.6, 1);
    expect(contrastRatio('#6D9547', ACCENT)).toBeCloseTo(1.4, 1);
    expect(contrastRatio('#217CB8', ACCENT)).toBeCloseTo(1.1, 1);
    expect(contrastRatio('#E53A41', ACCENT)).toBeCloseTo(1.2, 1);
  });
});
