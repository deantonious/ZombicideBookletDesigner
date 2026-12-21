import { describe, expect, it } from 'vitest';
import { GENERATED_TILES } from '../gameManifest.generated';
import { isKnownTileName, isTileImageId, parseTileImageId, tileBadgeText, tileImageId } from './tileArt';

describe('tileArt helpers', () => {
  it('builds and parses tile image ids', () => {
    const id = tileImageId('vivid', '7R');
    expect(id).toBe('tile:vivid/7R');
    expect(isTileImageId(id)).toBe(true);
    expect(isTileImageId('idb:abc')).toBe(false);
    expect(parseTileImageId(id)).toEqual({ colour: 'vivid', name: '7R' });
    expect(parseTileImageId('tile:faded/western-base-10R')).toEqual({
      colour: 'faded',
      name: 'western-base-10R',
    });
    expect(parseTileImageId('tile:neon/7R')).toBeNull();
    expect(parseTileImageId('builtin:foo.png')).toBeNull();
  });

  it('recognizes classic and generated tile names', () => {
    expect(isKnownTileName('1R')).toBe(true);
    expect(isKnownTileName('not-a-tile-999')).toBe(false);
    if (GENERATED_TILES.length > 0) {
      expect(isKnownTileName(GENERATED_TILES[0].id)).toBe(true);
    }
  });

  it('formats tile badge text with zero-padding for classic single-digit tiles', () => {
    expect(tileBadgeText('9R')).toBe('09R');
    expect(tileBadgeText('12V')).toBe('12V');
    expect(tileBadgeText('1SR')).toBe('01SR');
    if (GENERATED_TILES.length > 0) {
      const gen = GENERATED_TILES[0];
      const expected = gen.id.slice(gen.game.length + gen.expansionId.length + 2);
      expect(tileBadgeText(gen.id)).toBe(expected);
    }
  });
});
