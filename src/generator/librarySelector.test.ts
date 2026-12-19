import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { GRID_SIZE } from '../data/mapGeometry';
import { TOKEN_NAMES } from '../data/assetManifest';
import { describe, expect, it } from 'vitest';
import { FIXTURE_LIBRARY } from './__fixtures__/library';
import { filterLibrary, libraryMissionToMission, type LibraryFilter } from './librarySelector';
import { DEFAULT_GENERATOR_SETTINGS, planCampaign, type GeneratorSettings } from './campaignGenerator';

const BASE: LibraryFilter = {
  ownedExpansions: ['base'],
  sources: ['wm', 'kvm', 'kvmgn', 'dd', 'fanmade'],
  includeTags: [],
  excludeTags: [],
  survivors: 4,
  minMinutes: 0,
  maxMinutes: 999,
  mapReadyOnly: false,
};
const ids = (f: Partial<LibraryFilter>) => filterLibrary(FIXTURE_LIBRARY, { ...BASE, ...f }).map((m) => m.id);

describe('filterLibrary', () => {
  it('requires owned materials', () => {
    expect(ids({})).not.toContain('fan-e');
    expect(ids({})).not.toContain('rio-f');
    expect(ids({ ownedExpansions: ['base', 'fh'] })).toContain('fan-e');
  });

  it('filters by source, tags, survivors, duration and map readiness', () => {
    expect(ids({ sources: ['kvm'] })).toEqual(['kvm-d']);
    expect(ids({ includeTags: ['boss'] })).toEqual(['wm-c']);
    expect(ids({ excludeTags: ['boss'] })).not.toContain('wm-c');
    // Group size is no longer a filter: other sizes stay eligible (they just rank lower when picking).
    expect(ids({ survivors: 1 })).toContain('wm-b');
    expect(ids({ survivors: 1 })).toContain('kvm-d');
    expect(ids({ minMinutes: 70, maxMinutes: 120 })).toEqual(['wm-c']);
    expect(ids({ mapReadyOnly: true })).not.toContain('kvm-d');
  });
});

describe('libraryMissionToMission', () => {
  it('maps fields', () => {
    const lm = FIXTURE_LIBRARY.find((m) => m.id === 'fan-e')!;
    const m = libraryMissionToMission(lm, 9);
    expect(m.survivors).toBe(6);
    expect(m.duration).toBe(45);
    expect(m.description).toBe('Intro for fan-e.');
    expect(m.source).toEqual({ libraryId: 'fan-e', code: 'FAN-E', author: 'Jane Doe' });
    expect(m.objectivesOrdered).toBe(true);
    expect(m.map.tokens).toEqual([]);
    expect(m.map.tiles).toHaveLength(2);
    expect(m.map.tiles[0].id).toBeTruthy();
    expect(m.objectives).toHaveLength(2);
    expect('objectiveCards' in m).toBe(false);
    expect('notes' in m).toBe(false);
  });

  it('passes objective cards and notes through only when non-empty', () => {
    const lm = FIXTURE_LIBRARY.find((m) => m.id === 'fan-e')!;
    const m = libraryMissionToMission(
      { ...lm, objectiveCards: [{ story: 'Oops.', text: 'You lose.' }], notes: [] },
      4,
    );
    expect(m.objectiveCards).toHaveLength(1);
    expect(m.objectiveCards![0]).toMatchObject({ story: 'Oops.', text: 'You lose.' });
    expect(m.objectiveCards![0].id).toBeTruthy();
    expect('notes' in m).toBe(false);
  });
});

const DETECTED = import.meta.glob<{ default: { tokenName: string; board: number; x: number; y: number }[] }>('../../scripts/missions/tokens/*.json', { eager: true });

describe('library tokens', () => {
  // Classic missions use Classic token art, may overhang the board edge and have their own checks (classicMissions.test.ts)
  const withTokens = MISSION_LIBRARY.filter((m) => m.source !== 'classic' && m.tokens && m.tokens.length > 0);
  it('exist for many missions and are flagged partial', () => {
    expect(withTokens.length).toBeGreaterThan(40);
    for (const m of withTokens) {
      expect(m.mapReady).toBe(true);
      expect(m.tokensPartial).toBe(true);
    }
  });
  it('use catalog names and lie on a tile of the mission', () => {
    for (const m of withTokens) {
      for (const t of m.tokens!) {
        expect(TOKEN_NAMES, `${m.id} ${t.tokenName}`).toContain(t.tokenName);
        const gx = t.x / GRID_SIZE;
        const gy = t.y / GRID_SIZE;
        expect(
          m.tiles.some((u) => gx >= u.gridX && gx < u.gridX + 1 && gy >= u.gridY && gy < u.gridY + 1),
          `${m.id} ${t.tokenName} (${t.x},${t.y})`,
        ).toBe(true);
        expect(t.confidence).toBeGreaterThan(0.7);
      }
    }
  });
  it('round-trips detection coordinates into library space (wm-05, kvm-08)', () => {
    for (const id of ['wm-05', 'kvm-08']) {
      const lm = MISSION_LIBRARY.find((m) => m.id === id)!;
      const raw = DETECTED[`../../scripts/missions/tokens/${id}.json`].default;
      const det = raw.filter((t) => t.board === 0 && lm.tokens!.some((l) => l.tokenName === t.tokenName));
      // tolerance: build-library's token clamping pass nudges tokens whose footprint stuck out of the map inward (<= ~5 px here)
      // single-board missions with min tile (0,0): library space == detection space
      for (const l of lm.tokens!) {
        const match = det.find((t) => t.tokenName === l.tokenName && Math.abs(t.x - l.x) < 6 && Math.abs(t.y - l.y) < 6);
        expect(match, `${id} ${l.tokenName}`).toBeTruthy();
      }
    }
  });
  it('includeTokens off -> no tokens; on -> PlacedTokens with sequential order', () => {
    const lm = withTokens[0];
    expect(libraryMissionToMission(lm, 4).map.tokens).toHaveLength(0);
    const m = libraryMissionToMission(lm, 4, { includeTokens: true });
    expect(m.map.tokens).toHaveLength(lm.tokens!.length);
    m.map.tokens.forEach((t, i) => {
      expect(t.order).toBe(i);
      expect(t.scale).toBeGreaterThan(0);
    });
  });
});

describe('library missions with extra maps', () => {
  const lib = (id: string) => MISSION_LIBRARY.find((m) => m.id === id)!;
  it('only wm-28 / wm-30 / wm-47 / kvm-17 carry extraMaps, with their printed labels', () => {
    expect(MISSION_LIBRARY.filter((m) => m.extraMaps).map((m) => m.id)).toEqual(['wm-28', 'wm-30', 'wm-47', 'kvm-17']);
    expect(lib('wm-28').extraMaps!.map((e) => e.label)).toEqual(['First Floor']);
    expect(lib('wm-30').extraMaps!.map((e) => e.label)).toEqual(['Map 2']);
    expect(lib('wm-30').mapLabel).toBe('Map 1');
    expect(lib('wm-47').extraMaps!.map((e) => e.label)).toEqual(['Catacombs']);
  });
  it('splits tiles per map with local origins (no tile of map 2 left in tiles)', () => {
    const m = lib('wm-30');
    expect(m.tiles.map((t) => t.tileName).sort()).toEqual(['1V', '2V', '6R']);
    const e = m.extraMaps![0];
    expect(e.tiles.map((t) => t.tileName).sort()).toEqual(['3V', '7R', '8R']);
    expect(Math.min(...e.tiles.map((t) => t.gridX))).toBe(0);
    expect(Math.min(...e.tiles.map((t) => t.gridY))).toBe(0);
    for (const t of e.tokens ?? []) expect(t.x).toBeLessThanOrEqual(2 * GRID_SIZE);
  });
  it('converts to Mission.extraMaps with label and per-map tokens', () => {
    const m = libraryMissionToMission(lib('wm-30'), 4, { includeTokens: true });
    expect(m.mapLabel).toBe('Map 1');
    expect(m.extraMaps).toHaveLength(1);
    expect('kind' in m.extraMaps![0]).toBe(false);
    expect(m.extraMaps![0].label).toBe('Map 2');
    expect(m.extraMaps![0].map.tiles).toHaveLength(3);
    expect(m.extraMaps![0].map.tokens.length).toBeGreaterThan(0);
    expect(libraryMissionToMission(lib('wm-30'), 4).extraMaps![0].map.tokens).toEqual([]);
    expect(libraryMissionToMission(lib('wm-28'), 4).extraMaps![0].label).toBe('First Floor');
  });
  it('missions without a second map convert exactly as before (no extraMaps / mapLabel keys)', () => {
    const m = libraryMissionToMission(lib('wm-01'), 4);
    expect('extraMaps' in m).toBe(false);
    expect('mapLabel' in m).toBe(false);
  });
});

describe('community library missions carry tokens', () => {
  const COMMUNITY = ['kvm', 'kvmgn', 'dd'] as const;
  const community = MISSION_LIBRARY.filter((m) => (COMMUNITY as readonly string[]).includes(m.source));

  it('every map-ready kvm / kvmgn / dd mission has detected tokens (no source silently misses the detector)', () => {
    const ready = community.filter((m) => m.mapReady);
    expect(ready.length).toBeGreaterThan(25);
    for (const src of COMMUNITY) {
      expect(ready.some((m) => m.source === src), src).toBe(true);
    }
    for (const m of ready) {
      expect(m.tokens?.length ?? 0, `${m.id} has no tokens`).toBeGreaterThan(0);
      expect(
        m.tokens!.some((t) => t.tokenName.startsWith('Spawn') || t.tokenName === 'Survivor Starting Zone'),
        `${m.id} lacks spawn/start`,
      ).toBe(true);
    }
  });

  it('libraryMissionToMission with includeTokens places them for every community source, off leaves none', () => {
    for (const src of COMMUNITY) {
      const lm = community.find((m) => m.source === src && m.mapReady)!;
      expect(libraryMissionToMission(lm, 4).map.tokens, lm.id).toEqual([]);
      expect(libraryMissionToMission(lm, 4, { includeTokens: true }).map.tokens.length, lm.id).toBe(lm.tokens!.length);
    }
  });

  it('the random-campaign wizard (curated, community sources, libraryTokens on) yields token-bearing slots', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_GENERATOR_SETTINGS,
      mode: 'curated',
      sources: ['kvm', 'kvmgn', 'dd'],
      ownedExpansions: ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2'],
      missionCount: 6,
      minMinutes: 0,
      maxMinutes: 600,
      libraryTokens: true,
      seed: 'community-tokens',
    };
    const curated = planCampaign(settings, MISSION_LIBRARY).filter((s) => s.kind === 'curated');
    expect(curated.length).toBeGreaterThan(0);
    for (const s of curated) {
      const lm = MISSION_LIBRARY.find((m) => m.id === s.libraryId)!;
      expect(COMMUNITY as readonly string[]).toContain(lm.source);
      if (lm.mapReady) expect(s.mission.map.tokens.length, lm.id).toBeGreaterThan(0);
    }
  });
});
