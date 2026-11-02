import { describe, expect, it } from 'vitest';
import { TILE_NAMES, TOKEN_CATEGORIES, TOKEN_EXPANSIONS, tileExpansion, tokenImageUrl, defaultTokenScale } from './assetManifest';
import { LIBRARY_ONLY_TILES } from './tileZones';
import { eligibleProceduralTiles } from '../generator/mapGenerator';
import { EXPANSION_TABS } from '../components/map/useGameSelector';
import { MISSION_LIBRARY } from './missionLibrary.generated';
import { filterLibrary, type LibraryFilter } from '../generator/librarySelector';
import en from '../locales/en.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';

const SG_TILES = ['36V', '37R', '37V', '38V', '39R'];
const SG_TOKENS = ['Door-Closed-White', 'Spawn-White', 'Objective-White', 'SquidGame-SpecialZone', 'SquidGame-YoungHee'];

describe('Squid Game expansion (sg)', () => {
  it('registers the faces with shipped art under the sg expansion', () => {
    for (const t of SG_TILES) {
      expect(TILE_NAMES, t).toContain(t);
      expect(tileExpansion(t), t).toBe('sg');
    }
    // 36R, 38R and 39V only exist as token-covered rulebook pictures: not shipped
    for (const t of ['36R', '38R', '39V']) expect(TILE_NAMES).not.toContain(t);
    expect(tileExpansion('35V')).toBe('pariz');
    expect(EXPANSION_TABS.map((e) => e.id)).toContain('sg');
  });

  it('has the art on disk (tiles and tokens)', () => {
    const tiles = Object.keys(import.meta.glob('/public/images/tiles/*.png', { query: '?url' }));
    for (const t of SG_TILES) expect(tiles, t).toContain(`/public/images/tiles/${t}.png`);
    const tokens = Object.keys(import.meta.glob('/public/images/tokens/*.png', { query: '?url' }));
    for (const t of SG_TOKENS) expect(tokens, t).toContain(`/public/images/tokens/${t}.png`);
  });

  it('keeps the faces out of the procedural generator pool', () => {
    expect([...LIBRARY_ONLY_TILES].sort()).toEqual([...SG_TILES].sort());
    expect(eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2', 'sg']).filter((n) => SG_TILES.includes(n))).toEqual([]);
  });

  it('adds the tokens to the picker catalog with sg provenance, urls, scales and names', () => {
    const all = TOKEN_CATEGORIES.flatMap((c) => c.names);
    for (const tk of SG_TOKENS) {
      expect(all, tk).toContain(tk);
      expect(TOKEN_EXPANSIONS[tk], tk).toEqual(['sg']);
      expect(tokenImageUrl(tk)).toContain(`images/tokens/${tk}.png`);
      expect(defaultTokenScale(tk)).toBeGreaterThan(0);
      for (const loc of [en, es, fr]) expect((loc.tokens.names as Record<string, string>)[tk], tk).toBeTruthy();
    }
    for (const loc of [en, es, fr]) expect(loc.tokens.expansionSG).toBeTruthy();
  });
});

describe('wm-50 in the generator library', () => {
  const base = { sources: ['wm'] as LibraryFilter['sources'], includeTags: [], excludeTags: [], survivors: 6, minMinutes: 0, maxMinutes: 999, mapReadyOnly: true };

  it('is only offered when the Squid Game expansion is owned', () => {
    expect(filterLibrary(MISSION_LIBRARY, { ...base, ownedExpansions: ['base', 'zc', 'fh', 'rio', 'pariz'] }).map((m) => m.id)).not.toContain('wm-50');
    expect(filterLibrary(MISSION_LIBRARY, { ...base, ownedExpansions: ['base', 'sg'] }).map((m) => m.id)).toContain('wm-50');
  });
});
