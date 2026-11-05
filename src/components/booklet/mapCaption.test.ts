import { describe, expect, it } from 'vitest';
import { mapCaptionBelow } from './MapCaption';

describe('mapCaptionBelow', () => {
  it('is below only for an attached top legend', () => {
    expect(mapCaptionBelow(true, 'top', 'attached')).toBe(true);
    expect(mapCaptionBelow(true, 'top', undefined)).toBe(true);
  });
  it('is above for every other legend side, no legend, or a detached legend', () => {
    for (const side of ['bottom', 'left', 'right']) expect(mapCaptionBelow(true, side, 'attached')).toBe(false);
    expect(mapCaptionBelow(false, 'top', 'attached')).toBe(false);
    expect(mapCaptionBelow(true, 'top', 'free')).toBe(false);
  });
});
