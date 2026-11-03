import { describe, expect, it } from 'vitest';
import { tileImageUrl, TILE_NAMES } from './assetManifest';
import { VIVID_ORIGINAL_TILES } from './tileVariants.generated';

describe('tileImageUrl colour modes', () => {
  it('faded mode keeps faded originals and fades full-colour ones', () => {
    expect(tileImageUrl('1R', 'faded')).toMatch(/images\/tiles\/1R\.png$/);
    expect(tileImageUrl('36V', 'faded')).toMatch(/images\/tiles-faded\/36V\.webp$/);
  });
  it('vivid mode restores faded originals and keeps full-colour ones', () => {
    expect(tileImageUrl('1R', 'vivid')).toMatch(/images\/tiles-vivid\/1R\.webp$/);
    expect(tileImageUrl('36V', 'vivid')).toMatch(/images\/tiles\/36V\.png$/);
  });
  it('defaults to the persisted setting (faded)', () => {
    expect(tileImageUrl('1R')).toBe(tileImageUrl('1R', 'faded'));
  });
  it('every catalog tile has its variant file on disk', () => {
    const art = Object.keys(import.meta.glob('/public/images/tiles-{faded,vivid}/*.webp', { query: '?url' }));
    for (const n of TILE_NAMES) {
      const dir = VIVID_ORIGINAL_TILES.has(n) ? 'tiles-faded' : 'tiles-vivid';
      expect(art, n).toContain(`/public/images/${dir}/${n}.webp`);
    }
  });
});
