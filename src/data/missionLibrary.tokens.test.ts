import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from './missionLibrary.generated';
import type { LibraryMission } from './missionLibrary/types';

// Token invariants of the curated library (see scripts/missions/tokens-vision/README.md). Every map-ready mission must carry the tokens
// printed on its official map picture: at least one spawn zone and a Survivor start zone, and a token of every colour of objective the
// objective text names. The exception lists are the genuinely art-only cases (checked by eye on the map overlays): the objective is
// printed as tile art only, or the rules shuffle it facedown among the red ones, so the picture shows no coloured token to place.

/** Map-ready missions whose picture prints no Survivor start panel. */
const NO_START_PRINTED = new Set(['wm-04']);
/** Map-ready missions whose picture prints no spawn panel (spawns are tile / rule driven). */
const NO_SPAWN_PRINTED = new Set(['kvm-11', 'kvm-19']);
/** `${missionId}:${Colour}` objectives named in the objective text but not printed as a coloured token. */
const OBJECTIVE_NOT_PRINTED = new Set([
  'wm-02:Red', 'wm-04:Green', 'wm-04:Blue', 'wm-05:Green', 'wm-06:Red', 'wm-10:Green', 'wm-17:Green', 'wm-18:Red', 'wm-19:Blue',
  'wm-20:Blue', 'wm-21:Green', 'wm-29:Red', 'wm-30:Red', 'wm-31:Red', 'wm-33:Green', 'wm-37:Blue', 'wm-38:Red', 'wm-38:Green',
  'wm-40:Green', 'wm-40:Blue', 'wm-46:Blue', 'kvm-02:Green', 'kvm-02:Blue', 'kvm-11:Green', 'kvm-11:Blue', 'kvm-18:Green', 'kvmgn-3f:Blue',
]);

function allTokens(m: LibraryMission) {
  return [...(m.tokens ?? []), ...(m.extraMaps ?? []).flatMap((e) => e.tokens ?? [])];
}

describe('library tokens', () => {
  // Classic tokens are covered by classicMissions.test.ts
  const ready = MISSION_LIBRARY.filter((m) => m.mapReady && m.source !== 'classic');

  it('has the expected map-ready missions', () => {
    // 2E base + community; only kvm-09 (Into the Shadows F tiles) is text-only (dd-04 became map-ready with the Toxic City Mall tiles) (wm-50 became map-ready with the Squid Game tiles)
    expect(MISSION_LIBRARY.filter((m) => !m.mapReady && m.source !== 'classic').map((m) => m.id).sort()).toEqual(['kvm-09']);
  });

  it('every map-ready mission has a Survivor start zone', () => {
    const missing = ready.filter((m) => !NO_START_PRINTED.has(m.id) && !allTokens(m).some((t) => t.tokenName === 'Survivor Starting Zone'));
    expect(missing.map((m) => m.id)).toEqual([]);
  });

  it('every map-ready mission has at least one spawn zone', () => {
    const missing = ready.filter((m) => !NO_SPAWN_PRINTED.has(m.id) && !allTokens(m).some((t) => /^Spawn-(Red|Green|Blue|StartingSpawn)$/.test(t.tokenName)));
    expect(missing.map((m) => m.id)).toEqual([]);
  });

  it('coloured objectives named in the objective text have a token of that colour', () => {
    const missing: string[] = [];
    for (const m of ready) {
      const text = m.objectives.join(' ');
      const toks = allTokens(m);
      for (const c of ['Red', 'Green', 'Blue']) {
        if (!new RegExp(`\\b${c}\\s+Objective`, 'i').test(text)) continue;
        if (toks.some((t) => t.tokenName === `Objective-${c}`)) continue;
        if (!OBJECTIVE_NOT_PRINTED.has(`${m.id}:${c}`)) missing.push(`${m.id}:${c}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('exception lists do not hide missions that now satisfy the rule', () => {
    const stale: string[] = [];
    for (const key of OBJECTIVE_NOT_PRINTED) {
      const [id, c] = key.split(':');
      const m = MISSION_LIBRARY.find((x) => x.id === id);
      if (m && allTokens(m).some((t) => t.tokenName === `Objective-${c}`)) stale.push(key);
    }
    expect(stale).toEqual([]);
  });

  it('wm-50 carries every Squid Game token printed on its map', () => {
    const m = MISSION_LIBRARY.find((x) => x.id === 'wm-50')!;
    expect(m.mapReady).toBe(true);
    expect(m.materials).toEqual(['base', 'sg']);
    expect(m.tiles.map((t) => t.tileName).sort()).toEqual(['36V', '37R', '38V', '39R', '5V', '8V']);
    const count = (n: string) => allTokens(m).filter((t) => t.tokenName === n).length;
    expect(count('Spawn-White')).toBe(1);
    expect(count('Door-Closed-White')).toBe(2);
    expect(count('Door-Closed-Red')).toBe(4);
    expect(count('Spawn-Red')).toBe(2);
    expect(count('Spawn-StartingSpawn')).toBe(1);
    expect(count('Exit')).toBe(1);
    expect(count('Survivor Starting Zone')).toBe(1);
    expect(count('Objective-Red')).toBe(6);
    expect(count('Pimweapon Crate')).toBe(6);
    expect(count('SquidGame-SpecialZone')).toBe(4);
    expect(count('SquidGame-YoungHee')).toBe(1);
  });

  it('kvm-07 and wm-09 carry their printed tokens', () => {
    for (const id of ['kvm-07', 'wm-09']) {
      const m = MISSION_LIBRARY.find((x) => x.id === id)!;
      expect(m.mapReady).toBe(true);
      const names = allTokens(m).map((t) => t.tokenName);
      expect(names).toContain('Survivor Starting Zone');
      expect(names).toContain('Spawn-StartingSpawn');
      expect(names).toContain('Exit');
      expect(names.filter((n) => n.startsWith('Door-')).length).toBeGreaterThanOrEqual(5);
    }
  });
});
