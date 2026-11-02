import { describe, expect, it } from 'vitest';
import { FIXTURE_LIBRARY } from './__fixtures__/library';
import { findRoadMismatches } from './__fixtures__/mapChecks';
import {
  DEFAULT_GENERATOR_SETTINGS,
  groupSizeDistance,
  planCampaign,
  rerollSlot,
  pickMapShape,
  clampShare,
  pickMapSize,
  slotsToCampaign,
  validMapSizes,
  type GeneratedSlot,
  type GeneratorSettings,
} from './campaignGenerator';
import { eligibleProceduralTiles, validateLayout } from './mapGenerator';
import { isRectangular, shapesInRange } from './shapes';
import { composeProceduralMission } from './missionComposer';
import { createRng } from './rng';
import { titleNounOf } from './titles';

const S = (over: Partial<GeneratorSettings> = {}): GeneratorSettings => ({
  ...DEFAULT_GENERATOR_SETTINGS,
  ownedExpansions: ['base', 'fh', 'zc'],
  ...over,
});

/** Strip random ids so two plans can be deep-compared. */
function strip(slots: GeneratedSlot[]): unknown {
  return JSON.parse(JSON.stringify(slots, (k, v) => (k === 'id' ? undefined : v)));
}

describe('composeProceduralMission', () => {
  it('produces complete valid missions for many seeds and difficulties', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh']);
    for (let i = 0; i < 60; i++) {
      const difficulty = (['easy', 'medium', 'hard'] as const)[i % 3];
      const m = composeProceduralMission({
        difficulty,
        survivors: 4,
        durationTarget: 45,
        cols: 3,
        rows: 2,
        allowedTiles: allowed,
        doors: true,
        cars: true,
        rng: createRng(`m${i}`),
      });
      expect(findRoadMismatches(m.map.tiles)).toEqual([]);
      expect(m.objectives.length).toBeGreaterThanOrEqual(2);
      expect(m.objectives.length).toBeLessThanOrEqual(3);
      expect(m.specialRules.length).toBeGreaterThanOrEqual(1);
      expect(m.map.tokens.filter((t) => t.tokenName === 'Survivor Starting Zone')).toHaveLength(1);
      expect(m.description.length).toBeGreaterThan(20);
      expect(m.duration).toBeGreaterThanOrEqual(15);
    }
  });

  it('throws a typed error with too few tiles', () => {
    expect(() =>
      composeProceduralMission({
        difficulty: 'easy',
        survivors: 4,
        durationTarget: 30,
        cols: 2,
        rows: 2,
        allowedTiles: ['1R'],
        doors: false,
        cars: false,
        rng: createRng(1),
      }),
    ).toThrow(/at least 2/);
  });
});

describe('planCampaign', () => {
  it('is deterministic for the same seed and settings', () => {
    const s = S({ seed: 'abc', missionCount: 6 });
    expect(strip(planCampaign(s, FIXTURE_LIBRARY))).toEqual(strip(planCampaign(s, FIXTURE_LIBRARY)));
    expect(strip(planCampaign(S({ seed: 'abd', missionCount: 6 }), FIXTURE_LIBRARY))).not.toEqual(
      strip(planCampaign(s, FIXTURE_LIBRARY)),
    );
  });

  it('procedural mode works without a library and respects the mission count', () => {
    const slots = planCampaign(S({ mode: 'procedural', missionCount: 4 }), []);
    expect(slots).toHaveLength(4);
    expect(slots.every((x) => x.kind === 'procedural')).toBe(true);
  });

  it('does not reuse a title noun within one campaign', () => {
    for (let i = 0; i < 20; i++) {
      const slots = planCampaign(S({ seed: `noun${i}`, mode: 'procedural', missionCount: 8 }), []);
      const nouns = slots.map((x) => titleNounOf(x.mission.name));
      expect(nouns.every((n) => n !== undefined)).toBe(true);
      expect(new Set(nouns).size).toBe(nouns.length);
    }
  });

  it('ramps difficulty easy -> hard', () => {
    const slots = planCampaign(S({ mode: 'procedural', missionCount: 6, difficultyCurve: 'ramp' }), []);
    const d = slots.map((x) => x.mission.difficulty);
    expect(d[0]).toBe('easy');
    expect(d[5]).toBe('hard');
  });

  it('curated mode never repeats and falls back to procedural when exhausted', () => {
    const slots = planCampaign(S({ mode: 'curated', missionCount: 12, ownedExpansions: ['base'] }), FIXTURE_LIBRARY);
    expect(slots).toHaveLength(12);
    const ids = slots.filter((x) => x.kind === 'curated').map((x) => x.libraryId);
    expect(new Set(ids).size).toBe(ids.length);
    const fallback = slots.filter((x) => x.kind === 'procedural');
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.every((x) => x.note?.code === 'libraryExhausted')).toBe(true);
  });

  it('keeps arc parts contiguous and in order', () => {
    let sawArc = false;
    for (let i = 0; i < 40; i++) {
      const slots = planCampaign(
        S({ seed: `arc${i}`, mode: 'curated', missionCount: 5, keepArcs: true, ownedExpansions: ['base'], minMinutes: 0, maxMinutes: 200 }),
        FIXTURE_LIBRARY,
      );
      const arcIdx = slots.map((s, k) => (s.libraryId?.startsWith('arc-') ? k : -1)).filter((k) => k >= 0);
      if (arcIdx.length === 0) continue;
      sawArc = true;
      arcIdx.forEach((k, j) => {
        expect(k).toBe(arcIdx[0] + j);
        expect(slots[k].libraryId).toBe(`arc-${j + 1}`);
      });
    }
    expect(sawArc).toBe(true);
  });

  it('respects the hours budget', () => {
    for (let i = 0; i < 20; i++) {
      const s = S({ seed: `h${i}`, lengthMode: 'hours', totalHours: 3, mode: 'mixed', minMinutes: 30, maxMinutes: 60 });
      const slots = planCampaign(s, FIXTURE_LIBRARY);
      const total = slots.reduce((a, x) => a + x.mission.duration, 0);
      expect(total).toBeLessThanOrEqual(180);
      expect(total).toBeGreaterThan(180 - 60);
    }
  });
});

describe('rerollSlot / slotsToCampaign', () => {
  it('replaces only the chosen slot and names missions in order', () => {
    const s = S({ mode: 'mixed', missionCount: 4 });
    const slots = planCampaign(s, FIXTURE_LIBRARY);
    const next = rerollSlot(slots, 1, s, FIXTURE_LIBRARY, 'r1');
    expect(next).toHaveLength(4);
    expect(next[0]).toBe(slots[0]);
    expect(next[2]).toBe(slots[2]);
    expect(next[1].mission.id).not.toBe(slots[1].mission.id);
    const c = slotsToCampaign(next, { ...s, title: 'My Run' });
    expect(c.title).toBe('My Run');
    expect(c.missions.map((m) => m.name.slice(0, 5))).toEqual(['M1 - ', 'M2 - ', 'M3 - ', 'M4 - ']);
  });
});

describe('map size range', () => {
  const sizeOf = (m: { map: { tiles: { gridX: number; gridY: number }[] } }) => ({
    cols: Math.max(...m.map.tiles.map((t) => t.gridX)) + 1,
    rows: Math.max(...m.map.tiles.map((t) => t.gridY)) + 1,
  });

  it('validMapSizes excludes 1x1 and respects the range', () => {
    const sizes = validMapSizes({ mapMinCols: 1, mapMinRows: 1, mapMaxCols: 2, mapMaxRows: 2 });
    expect(sizes).toEqual([
      { cols: 1, rows: 2 },
      { cols: 2, rows: 1 },
      { cols: 2, rows: 2 },
    ]);
    expect(validMapSizes({ mapMinCols: 1, mapMinRows: 1, mapMaxCols: 1, mapMaxRows: 1 }).length).toBeGreaterThan(0);
  });

  it('pickMapSize skips sizes the tile pool cannot fill', () => {
    const range = { mapMinCols: 1, mapMinRows: 2, mapMaxCols: 4, mapMaxRows: 4 };
    for (let i = 0; i < 50; i++) {
      const z = pickMapSize(range, 5, createRng(`p${i}`));
      expect(z.cols * z.rows).toBeLessThanOrEqual(5);
    }
  });

  it('picked sizes stay in range and are never 1x1 across 200 seeds', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const s = S({ seed: `sz${i}`, mode: 'procedural', missionCount: 1, mapMinCols: 1, mapMinRows: 1, mapMaxCols: 4, mapMaxRows: 3 });
      const [slot] = planCampaign(s, []);
      const { cols, rows } = sizeOf(slot.mission);
      seen.add(`${cols}x${rows}`);
      expect(cols).toBeGreaterThanOrEqual(1);
      expect(rows).toBeGreaterThanOrEqual(1);
      expect(cols).toBeLessThanOrEqual(4);
      expect(rows).toBeLessThanOrEqual(3);
      expect(cols * rows).toBeGreaterThanOrEqual(2);
      expect(slot.mission.map.tokens.filter((t) => t.tokenName === 'Survivor Starting Zone')).toHaveLength(1);
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('1x2 and 2x1 boards compose valid missions with one start zone', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh']);
    for (const [cols, rows] of [
      [1, 2],
      [2, 1],
    ]) {
      for (let i = 0; i < 40; i++) {
        const m = composeProceduralMission({
          difficulty: (['easy', 'medium', 'hard'] as const)[i % 3],
          survivors: 4,
          durationTarget: 30,
          cols,
          rows,
          allowedTiles: allowed,
          doors: true,
          cars: true,
          rng: createRng(`strip${cols}${rows}${i}`),
        });
        expect(sizeOf(m)).toEqual({ cols, rows });
        expect(findRoadMismatches(m.map.tiles)).toEqual([]);
        expect(m.map.tokens.filter((t) => t.tokenName === 'Survivor Starting Zone')).toHaveLength(1);
        expect(m.map.tokens.some((t) => t.tokenName.startsWith('Spawn'))).toBe(true);
      }
    }
  });

  it('shrinking never produces 1x1', () => {
    const m = composeProceduralMission({
      difficulty: 'easy',
      survivors: 4,
      durationTarget: 30,
      cols: 4,
      rows: 4,
      allowedTiles: ['1R', '2R'],
      doors: false,
      cars: false,
      rng: createRng(3),
    });
    expect(m.map.tiles).toHaveLength(2);
  });

  it('is deterministic with a size range, and reroll stays in range', () => {
    const s = S({ seed: 'det', mode: 'procedural', missionCount: 6, mapMinCols: 1, mapMinRows: 2, mapMaxCols: 4, mapMaxRows: 3 });
    expect(strip(planCampaign(s, []))).toEqual(strip(planCampaign(s, [])));
    const slots = planCampaign(s, []);
    for (let i = 0; i < slots.length; i++) {
      const next = rerollSlot(slots, i, s, [], `rr${i}`);
      const { cols, rows } = sizeOf(next[i].mission);
      expect(cols).toBeLessThanOrEqual(4);
      expect(rows).toBeLessThanOrEqual(3);
      expect(cols * rows).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('map shapes', () => {
  const range = { mapMinCols: 1, mapMinRows: 2, mapMaxCols: 4, mapMaxRows: 3 };
  const rectOf = (m: { map: { tiles: { gridX: number; gridY: number }[] } }) => {
    const t = m.map.tiles;
    const cols = Math.max(...t.map((x) => Math.ceil(x.gridX))) + 1;
    const rows = Math.max(...t.map((x) => Math.ceil(x.gridY))) + 1;
    return t.every((x) => x.gridX % 1 === 0 && x.gridY % 1 === 0) && t.length === cols * rows;
  };

  it("'rectangular' yields only rectangles, 'irregular' mostly irregular outlines, 'any' a mix", () => {
    const stat = (mapShape: 'rectangular' | 'irregular' | 'any') => {
      const irregularShare = { rectangular: 0, irregular: 1, any: 0.7 }[mapShape];
      let rect = 0;
      let n = 0;
      for (let i = 0; i < 60; i++) {
        const [slot] = planCampaign(S({ seed: `sh-${mapShape}-${i}`, mode: 'procedural', missionCount: 1, irregularShare, ...range }), []);
        n++;
        if (rectOf(slot.mission)) rect++;
        expect(slot.shape).toBeDefined();
        expect(validateLayout(slot.mission.map.tiles, 1)).toBeNull();
      }
      return rect / n;
    };
    expect(stat('rectangular')).toBe(1);
    expect(stat('irregular')).toBeLessThan(0.15); // rectangle only as a fallback
    const any = stat('any');
    expect(any).toBeGreaterThan(0.1);
    expect(any).toBeLessThan(0.6);
  });

  it('pickMapShape stays in range and respects the kind', () => {
    for (let i = 0; i < 100; i++) {
      for (const [mapShape, irregularShare] of [['rectangular', 0], ['irregular', 1], ['any', 0.7]] as const) {
        const sh = pickMapShape({ ...range, irregularShare }, 12, createRng(`pk${i}`));
        expect(sh.cols).toBeLessThanOrEqual(4);
        expect(sh.rows).toBeLessThanOrEqual(3);
        expect(sh.tileCount).toBeGreaterThanOrEqual(2);
        if (mapShape === 'rectangular') expect(isRectangular(sh)).toBe(true);
        if (mapShape === 'irregular') expect(isRectangular(sh)).toBe(false);
      }
    }
    const few = pickMapShape({ ...range, irregularShare: 1 }, 3, createRng('few'));
    expect(few.tileCount).toBeLessThanOrEqual(3);
    expect(shapesInRange({ minCols: 1, minRows: 2, maxCols: 2, maxRows: 2, kind: 'irregular' }).length).toBeGreaterThan(0);
  });

  it('irregularShare: 0 and 1 are the old rectangular / irregular, 0.7 is the old any, and shares are respected', () => {
    const rects = (share: number, n = 400) => {
      let r = 0;
      for (let i = 0; i < n; i++) if (isRectangular(pickMapShape({ ...range, irregularShare: share }, 12, createRng(`sh${i}`)))) r++;
      return r / n;
    };
    expect(rects(0)).toBe(1);
    expect(rects(1)).toBeLessThan(0.05);
    // Same seeds, same shape as the old 'any' draw (chance(0.3) on fork('kind')): rect iff that coin lands.
    for (let i = 0; i < 100; i++) {
      const coin = createRng(`sh${i}`).fork('kind').chance(0.3);
      expect(isRectangular(pickMapShape({ ...range, irregularShare: 0.7 }, 12, createRng(`sh${i}`)))).toBe(coin);
    }
    for (const share of [0.3, 0.5, 0.7]) {
      const rectShare = rects(share, 600);
      expect(Math.abs(rectShare - (1 - share))).toBeLessThan(0.07);
    }
    expect(clampShare(-2)).toBe(0);
    expect(clampShare(9)).toBe(1);
    expect(clampShare('x')).toBe(0.7);
  });

  it('is deterministic with shapes and reroll keeps the mission procedural and valid', () => {
    const s = S({ seed: 'shape-det', mode: 'procedural', missionCount: 5, irregularShare: 0.7, ...range, ownedExpansions: ['base', 'zc', 'fh', 'rio', 'pariz'] });
    expect(strip(planCampaign(s, []))).toEqual(strip(planCampaign(s, [])));
    const slots = planCampaign(s, []);
    for (let i = 0; i < slots.length; i++) {
      const next = rerollSlot(slots, i, s, [], `rr${i}`);
      expect(next[i].kind).toBe('procedural');
      expect(validateLayout(next[i].mission.map.tiles, 1)).toBeNull();
    }
  });
});

describe('token wiring', () => {
  it('includeTokens (libraryTokens) puts the library tokens on curated slots, off leaves them empty', () => {
    const lib = FIXTURE_LIBRARY.map((m, i) =>
      i === 0 ? { ...m, tokens: [{ tokenName: 'Exit', x: 64, y: 64, rotation: 0, confidence: 0.9 }], tokensPartial: true } : m,
    );
    const base = S({ seed: 'tok', mode: 'curated', missionCount: lib.length, minMinutes: 0, maxMinutes: 600, ownedExpansions: ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2'] });
    const on = planCampaign({ ...base, libraryTokens: true }, lib).filter((s) => s.libraryId === lib[0].id);
    const off = planCampaign({ ...base, libraryTokens: false }, lib).filter((s) => s.libraryId === lib[0].id);
    expect(on.length).toBe(1);
    expect(on[0].mission.map.tokens.map((t) => t.tokenName)).toEqual(['Exit']);
    expect(off[0].mission.map.tokens).toEqual([]);
    const next = rerollSlot(planCampaign({ ...base, libraryTokens: true, missionCount: 1 }, lib), 0, { ...base, libraryTokens: false }, lib, 'x');
    expect(next[0].mission.map.tokens.every((t) => t.tokenName !== 'Exit' || next[0].kind === 'procedural')).toBe(true);
  });

  it('procedural token plan matches the text: exit, spawn colours, doors, objectives, crates', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh']);
    let doorsSeen = 0;
    for (let i = 0; i < 150; i++) {
      const m = composeProceduralMission({
        difficulty: (['easy', 'medium', 'hard'] as const)[i % 3],
        survivors: 4,
        durationTarget: 45,
        cols: 3,
        rows: 3,
        allowedTiles: allowed,
        doors: true,
        cars: true,
        rng: createRng(`audit${i}`),
      });
      const names = m.map.tokens.map((t) => t.tokenName);
      const text = [...m.objectives.map((o) => o.text), ...m.specialRules.map((r) => `${r.title} ${r.description}`)].join(' ');
      expect(names.includes('Exit'), `exit vs text (${i})`).toBe(/Exit zone|Exit stays/.test(text));
      expect(names.filter((n) => n === 'Spawn-StartingSpawn')).toHaveLength(1);
      for (const c of ['Blue', 'Green'] as const) {
        if (new RegExp(`the ${c.toLowerCase()} Spawn zone|every ${c.toLowerCase()} Spawn`).test(text)) {
          expect(names.filter((n) => n === `Spawn-${c}`).length).toBeGreaterThanOrEqual(1);
          expect(names).toContain(`Spawn-${c}`);
        }
        // A coloured door rule needs that door.
        if (new RegExp(`The ${c.toLowerCase()} door`).test(text)) expect(names).toContain(`Door-Closed-${c}`);
      }
      if (/\bdoors?\b/i.test(text) && /Doors Left Open|Boarded Up|Barricade|Colour-Coded Lock|Alarmed Door|Sealed Wing/.test(text)) {
        expect(names.some((n) => n.startsWith('Door-')), `door rule without doors (${i})`).toBe(true);
      }
      if (names.some((n) => n.startsWith('Door-'))) doorsSeen++;
    }
    expect(doorsSeen).toBeGreaterThan(40);
  });

  it('places no doors when the setting is off', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh']);
    for (let i = 0; i < 20; i++) {
      const m = composeProceduralMission({ difficulty: 'medium', survivors: 4, durationTarget: 45, cols: 3, rows: 2, allowedTiles: allowed, doors: false, cars: false, rng: createRng(`nd${i}`) });
      expect(m.map.tokens.some((t) => t.tokenName.startsWith('Door-'))).toBe(false);
    }
  });
});

describe('procedural duration window', () => {
  it('never exceeds round(1.1 * max) nor goes below min, in missions mode', () => {
    for (const [min, max] of [[30, 60], [30, 120], [15, 45]] as const) {
      const cap = Math.round(max * 1.1);
      for (let i = 0; i < 25; i++) {
        const slots = planCampaign(S({ seed: `dur${i}`, mode: 'procedural', missionCount: 5, minMinutes: min, maxMinutes: max, difficultyCurve: 'hard' }), []);
        for (const x of slots) {
          expect(x.mission.duration).toBeLessThanOrEqual(cap);
          expect(x.mission.duration).toBeGreaterThanOrEqual(Math.min(min, cap));
        }
      }
    }
  });
});

describe('group size ranking', () => {
  const fits = FIXTURE_LIBRARY.filter((m) => m.survivors && m.survivors.min <= 4 && m.survivors.max >= 4);
  it('computes the distance to the designed range', () => {
    const m = { ...FIXTURE_LIBRARY[0], survivors: { min: 6, max: 6 } };
    expect(groupSizeDistance(m, 6)).toBe(0);
    expect(groupSizeDistance(m, 4)).toBe(2);
    expect(groupSizeDistance({ ...m, survivors: null }, 1)).toBe(0);
  });

  it('prefers matching missions, then falls back to the others', () => {
    const six = { ...FIXTURE_LIBRARY[1], id: 'six', survivors: { min: 6, max: 6 } };
    const lib = [...FIXTURE_LIBRARY.filter((m) => !m.arc && m.source !== 'fanmade'), six];
    const matching = lib.filter((m) => groupSizeDistance(m, 4) === 0).length;
    expect(matching).toBeGreaterThan(0);
    expect(fits.length).toBeGreaterThan(0);
    const base = { mode: 'curated' as const, ownedExpansions: ['base'], minMinutes: 0, maxMinutes: 300, survivors: 4, keepArcs: false };
    for (let i = 0; i < 20; i++) {
      const first = planCampaign(S({ ...base, seed: `g${i}`, missionCount: matching }), lib);
      expect(first.every((x) => x.libraryId !== 'six')).toBe(true);
    }
    const all = planCampaign(S({ ...base, seed: 'g', missionCount: matching + 1 }), lib);
    expect(all.some((x) => x.libraryId === 'six')).toBe(true);
    expect(all.filter((x) => x.kind === 'curated')).toHaveLength(matching + 1);
  });
});
