import { describe, expect, it } from 'vitest';
import { computeTagLabelMetrics, formatObjectiveBadgeNumber } from './cardSvgParts';

describe('formatObjectiveBadgeNumber', () => {
  it('zero-pads single digit numbers to two digits', () => {
    expect(formatObjectiveBadgeNumber(1)).toBe('#01');
    expect(formatObjectiveBadgeNumber(9)).toBe('#09');
    expect(formatObjectiveBadgeNumber(12)).toBe('#12');
    expect(formatObjectiveBadgeNumber(105)).toBe('#105');
  });
});

describe('computeTagLabelMetrics', () => {
  const base = {
    fontFamily: 'CardCondensed, Interstate, Arial, sans-serif',
    fontWeight: 700,
    fontSizeMm: 3.5,
    minFontSizeMm: 1.8,
    padXMm: 2.6,
    heightMm: 5.4,
    minWidthMm: 14,
    maxWidthMm: 50,
  };

  it('grows width for longer labels and clamps to maxWidthMm', () => {
    const shortM = computeTagLabelMetrics({ ...base, text: 'A1' });
    const midM = computeTagLabelMetrics({ ...base, text: 'SECURITY OFFICE' });
    const longM = computeTagLabelMetrics({
      ...base,
      text: 'THIS IS AN EXTREMELY LONG OBJECTIVE LOCATION LABEL THAT MUST SHRINK',
    });

    expect(shortM.widthMm).toBe(base.minWidthMm);
    expect(midM.widthMm).toBeGreaterThan(shortM.widthMm);
    expect(midM.widthMm).toBeLessThanOrEqual(base.maxWidthMm);
    expect(longM.widthMm).toBeLessThanOrEqual(base.maxWidthMm);
    expect(longM.fontSizeMm).toBeLessThan(base.fontSizeMm);
    expect(longM.fontSizeMm).toBeGreaterThanOrEqual(base.minFontSizeMm);
  });
});
