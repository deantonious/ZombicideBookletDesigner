import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from './missionLibrary.generated';
import { GENERATED_TILES, GENERATED_TOKENS } from './gameManifest.generated';
import { tokenImageUrl } from './assetManifest';
import { DEFAULT_GENERATOR_SETTINGS, planCampaign, type GeneratorSettings } from '../generator/campaignGenerator';
import { CLASSIC_EXPANSION_IDS, isClassicExpansion } from '../generator/expansions';
import { filterLibrary, libraryMissionToMission } from '../generator/librarySelector';
import { eligibleProceduralTiles } from '../generator/mapGenerator';
import { migrateSettings } from '../generator/settingsStorage';

const classic = MISSION_LIBRARY.filter((m) => m.source === 'classic');
const classicTiles = new Map(GENERATED_TILES.filter((t) => t.game === 'classic').map((t) => [t.id, `classic-${t.expansionId}`]));
const ALL_CLASSIC = [...CLASSIC_EXPANSION_IDS];

const wide = (over: Partial<GeneratorSettings> = {}): GeneratorSettings => ({
  ...DEFAULT_GENERATOR_SETTINGS,
  mode: 'curated',
  minMinutes: 0,
  maxMinutes: 600,
  missionCount: 8,
  ...over,
});

describe('Classic (1st edition) library missions (source "classic")', () => {
  it('has the imported set with unique ids, codes and the classic tag', () => {
    expect(classic.length).toBeGreaterThanOrEqual(140);
    expect(new Set(classic.map((m) => m.code)).size).toBe(classic.length);
    for (const m of classic) {
      expect(m.id, m.id).toMatch(/^classic-/);
      expect(m.tags, m.id).toContain('classic');
    }
  });

  it('only uses generated Classic tile ids, and its materials are exactly the Classic boxes of its tiles', () => {
    for (const m of classic) {
      for (const t of m.tiles) expect(classicTiles.has(t.tileName), `${m.id} ${t.tileName}`).toBe(true);
      expect(m.materials.length, m.id).toBeGreaterThan(0);
      for (const mat of m.materials) expect(ALL_CLASSIC, `${m.id} ${mat}`).toContain(mat);
      for (const t of m.tiles) expect(m.materials, `${m.id} ${t.tileName}`).toContain(classicTiles.get(t.tileName));
    }
  });

  it('is map-ready only with a consistent map (valid rotation, one board per physical tile, no shared cell, confidence >= 0.5)', () => {
    const basePairs = [['1B', '3B'], ['1C', '3C'], ['2B', '6B'], ['2C', '6C'], ['4B', '5B'], ['4C', '5C'], ['4D', '5D'], ['4E', '5E'], ['5F', '7B']];
    const physical = (name: string): string => {
      const code = name.replace(/^classic-[a-z-]+?-(\d+[A-Z])$/, '$1');
      if (name.startsWith('classic-base-')) return `base:${basePairs.find((p) => p.includes(code))!.join('|')}`;
      if (/^classic-(rue-morgue|angry-neighbors)-/.test(name)) return name.replace(/[RV]$/, '');
      return name;
    };
    const ready = classic.filter((m) => m.mapReady);
    // no Classic mission is text-only: the 152 maps are read by tile-art correlation or hand-verified (classic-manual.json `verifiedMap`)
    expect(classic.filter((m) => !m.mapReady).map((m) => m.id)).toEqual([]);
    expect(ready.length).toBe(classic.length);
    for (const m of ready) {
      expect(m.tiles.length, m.id).toBeGreaterThan(0);
      expect(m.tiles.every((t) => t.confidence >= 0.5 && [0, 90, 180, 270].includes(t.rotation)), m.id).toBe(true);
      const cells = m.tiles.map((t) => `${t.gridX},${t.gridY}`);
      expect(new Set(cells).size, m.id).toBe(cells.length);
      // a tile printed "(x2)" may repeat; otherwise every physical board once
      const phys = m.tiles.map((t) => physical(t.tileName));
      if (new Set(m.tiles.map((t) => t.tileName)).size === m.tiles.length) expect(new Set(phys).size, m.id).toBe(phys.length);
    }
  });

  it('turns into an editable mission with Classic tile names and its printed tokens', () => {
    const lm = classic.find((m) => m.mapReady)!;
    const mission = libraryMissionToMission(lm, 4, { includeTokens: true });
    expect(mission.map.tiles.map((t) => t.tileName)).toEqual(lm.tiles.map((t) => t.tileName));
    expect(mission.map.tokens.map((t) => t.tokenName).sort()).toEqual((lm.tokens ?? []).map((t) => t.tokenName).sort());
    expect(mission.map.tokens.length).toBeGreaterThan(0);
    expect(libraryMissionToMission(lm, 4).map.tokens).toEqual([]);
    expect(mission.source?.libraryId).toBe(lm.id);
  });

  describe('printed tokens (detect-classic-tokens.py)', () => {
    const ready = classic.filter((m) => m.mapReady);
    const classicTokenIds = new Set(GENERATED_TOKENS.filter((t) => t.game === 'classic').map((t) => t.id));
    const isStart = (n: string) => n === 'classic-extras-Starting-Area';
    const isSpawn = (n: string) => /^classic-(base|prison-outbreak)-Spawn-Point-/.test(n) || n.startsWith('classic-rue-morgue-Spawn-Locator-');
    /** Map-ready missions whose page prints no Player starting area on the map picture (checked by eye on the page images). */
    const NO_START_PRINTED = new Set<string>(['classic-a17', 'classic-a23', 'classic-c23', 'classic-c35', 'classic-ce03']);
    /** Map-ready missions whose page prints no zombie spawn zone on the map picture. */
    const NO_SPAWN_PRINTED = new Set<string>(['classic-a02', 'classic-a40']);

    it('every map-ready Classic mission carries tokens, a start area and a spawn zone', () => {
      expect(ready.filter((m) => !m.tokens?.length).map((m) => m.id)).toEqual([]);
      expect(ready.filter((m) => !NO_START_PRINTED.has(m.id) && !m.tokens!.some((t) => isStart(t.tokenName))).map((m) => m.id)).toEqual([]);
      expect(ready.filter((m) => !NO_SPAWN_PRINTED.has(m.id) && !m.tokens!.some((t) => isSpawn(t.tokenName))).map((m) => m.id)).toEqual([]);
    });

    it('only uses Classic token art that exists (manifest entry and image url)', () => {
      for (const m of ready) {
        for (const t of m.tokens ?? []) {
          expect(classicTokenIds.has(t.tokenName), `${m.id} ${t.tokenName}`).toBe(true);
          expect(tokenImageUrl(t.tokenName), t.tokenName).toMatch(/\.png$/);
          expect(t.scale === undefined || (t.scale > 0.05 && t.scale < 1.5), `${m.id} ${t.tokenName} scale ${t.scale}`).toBe(true);
          expect(Number.isFinite(t.rotation) && t.rotation >= 0 && t.rotation < 360,`${m.id} ${t.tokenName} r${t.rotation}`).toBe(true);
        }
      }
    });

    it('keeps every token on the map (inside the tile bounding box, edge tokens may overhang by 0.2 tile)', () => {
      const GRID = 128;
      for (const m of ready) {
        const x0 = Math.min(...m.tiles.map((t) => t.gridX)) - 0.2;
        const y0 = Math.min(...m.tiles.map((t) => t.gridY)) - 0.2;
        const x1 = Math.max(...m.tiles.map((t) => t.gridX)) + 1.2;
        const y1 = Math.max(...m.tiles.map((t) => t.gridY)) + 1.2;
        for (const t of m.tokens ?? []) {
          expect(t.x / GRID >= x0 && t.x / GRID <= x1 && t.y / GRID >= y0 && t.y / GRID <= y1, `${m.id} ${t.tokenName} (${t.x}, ${t.y})`).toBe(true);
        }
      }
    });
  });

  it('is off by default and not owned by default', () => {
    expect(DEFAULT_GENERATOR_SETTINGS.sources).not.toContain('classic');
    expect(DEFAULT_GENERATOR_SETTINGS.ownedExpansions.some(isClassicExpansion)).toBe(false);
  });

  it('keeps "classic" in a stored sources list when migrating settings', () => {
    const out = migrateSettings({ sources: ['wm', 'classic'], ownedExpansions: ['base', 'classic-base'], settingsVersion: 7 }, DEFAULT_GENERATOR_SETTINGS);
    expect(out.sources).toContain('classic');
    expect(out.ownedExpansions).toContain('classic-base');
  });

  it('a default wizard plan never contains a Classic mission, even with every 2E expansion owned', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      for (const owned of [DEFAULT_GENERATOR_SETTINGS.ownedExpansions, ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2', 'sg']]) {
        const slots = planCampaign({ ...DEFAULT_GENERATOR_SETTINGS, mode: 'curated', minMinutes: 0, maxMinutes: 600, missionCount: 10, ownedExpansions: owned, seed }, MISSION_LIBRARY);
        for (const s of slots) if (s.libraryId) expect(s.libraryId.startsWith('classic-'), `${seed} ${s.libraryId}`).toBe(false);
      }
    }
  });

  it('is only admitted when the source is on AND the boxes are owned', () => {
    const base = { ...wide(), sources: ['classic' as const] };
    expect(filterLibrary(MISSION_LIBRARY, { ...base, ownedExpansions: ['base', 'zc', 'fh'] }).length).toBe(0);
    const baseOnly = filterLibrary(MISSION_LIBRARY, { ...base, ownedExpansions: ['classic-base'] });
    expect(baseOnly.length).toBeGreaterThan(20);
    expect(baseOnly.every((m) => m.materials.every((x) => x === 'classic-base'))).toBe(true);
    const all = filterLibrary(MISSION_LIBRARY, { ...base, ownedExpansions: ALL_CLASSIC });
    expect(all.length).toBeGreaterThan(baseOnly.length);
    expect(all.length).toBe(classic.length);
    // source off: nothing even when every box is owned
    expect(filterLibrary(MISSION_LIBRARY, { ...base, sources: ['wm'], ownedExpansions: ALL_CLASSIC }).every((m) => m.source === 'wm')).toBe(true);
  });

  it('enabling Classic and owning the boxes yields Classic missions in a plan', () => {
    const slots = planCampaign(wide({ sources: ['classic'], ownedExpansions: ['base', ...ALL_CLASSIC], seed: 'classic-on', missionCount: 6 }), MISSION_LIBRARY);
    const curated = slots.filter((s) => s.kind === 'curated');
    expect(curated.length).toBeGreaterThan(0);
    for (const s of curated) expect(s.libraryId!.startsWith('classic-')).toBe(true);
  });

  it('the procedural generator never uses Classic tiles', () => {
    const tiles = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz', ...ALL_CLASSIC]);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.some((t) => t.startsWith('classic'))).toBe(false);
    expect(eligibleProceduralTiles(ALL_CLASSIC)).toEqual([]);
  });
});

describe('Classic token hand fixes (scripts/missions/token-fixes)', () => {
  type Ref = { tokenName: string; x?: number; y?: number };
  type Fix = { add?: Ref[]; remove?: Ref[]; replace?: { from: Ref; to?: { tokenName?: string } }[] };
  const fixFiles = import.meta.glob<Fix>('../../scripts/missions/token-fixes/*.json', { eager: true, import: 'default' });
  const names = new Set(GENERATED_TOKENS.filter((t) => t.id.startsWith('classic-')).map((t) => t.id));
  const ids = new Set(classic.map((m) => m.id));

  it('every fix file names a known Classic mission and known token names (stale remove/replace fail the build)', () => {
    expect(Object.keys(fixFiles).length).toBeGreaterThan(0);
    for (const [file, fx] of Object.entries(fixFiles)) {
      const id = file.replace(/^.*\//, '').replace(/\.json$/, '');
      expect(ids.has(id), file).toBe(true);
      const refs = [
        ...(fx.add ?? []).map((a) => a.tokenName),
        ...(fx.remove ?? []).map((a) => a.tokenName),
        ...(fx.replace ?? []).flatMap((a) => [a.from.tokenName, a.to?.tokenName ?? a.from.tokenName]),
      ];
      for (const n of refs) expect(names.has(n), `${file} ${n}`).toBe(true);
      for (const a of fx.add ?? []) expect(typeof a.x === 'number' && typeof a.y === 'number', `${file} add coordinates`).toBe(true);
    }
  });

  it('a03 carries its hand-added second car', () => {
    const cars = classic.find((m) => m.id === 'classic-a03')!.tokens!.filter((t) => t.tokenName.includes('Car-'));
    expect(cars.length).toBe(2);
  });
});
