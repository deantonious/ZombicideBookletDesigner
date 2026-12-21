import { describe, expect, it } from 'vitest';
import { missionExtraMaps } from '../data/extraMaps';
import type { Difficulty, Mission } from '../data/types';
import { DEFAULT_GENERATOR_SETTINGS, planCampaign } from './campaignGenerator';
import { eligibleProceduralTiles, rectangleShape } from './mapGenerator';
import { composeProceduralMissionDetailed, type ComposeOptions } from './missionComposer';
import { createRng } from './rng';
import { migrateSettings, SETTINGS_VERSION } from './settingsStorage';
import { splitMapMinutes, splitRule } from './splitMaps';

const ALL = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];
const num = (t: string) => t.replace(/[RV]$/, '');
const stable = (m: Mission) => JSON.stringify(m, (k, v) => (k === 'id' ? undefined : v));
const seeds = Array.from({ length: 30 }, (_, i) => `split-${i}`);

function compose(seed: string, over: Partial<ComposeOptions> = {}) {
  return composeProceduralMissionDetailed({
    difficulty: 'medium',
    survivors: 6,
    durationTarget: 60,
    minMinutes: 30,
    maxMinutes: 180,
    shape: rectangleShape(3, 2),
    allowedTiles: ALL,
    doors: true,
    cars: true,
    openDoors: true,
    abominations: true,
    specialTokens: true,
    rng: createRng(seed),
    ...over,
  });
}
const count = (m: { tokens: { tokenName: string }[] }, name: string) => m.tokens.filter((t) => t.tokenName === name).length;

describe('separate maps (split group)', () => {
  it('share 0 / undefined is byte-identical, any splitMaps value', () => {
    for (const seed of seeds.slice(0, 12)) {
      const a = compose(seed).mission;
      const b = compose(seed, { splitShare: 0, splitMaps: 3 }).mission;
      expect(stable(b)).toBe(stable(a));
    }
  });

  it('is deterministic', () => {
    for (const seed of seeds.slice(0, 8)) {
      const o = { splitShare: 1, splitMaps: 3 };
      expect(stable(compose(seed, o).mission)).toBe(stable(compose(seed, o).mission));
    }
  });

  it('share 1 builds separate maps with their own start zone, spawn and objectives, tiles exclusive', () => {
    let withMaps = 0;
    for (const seed of seeds) {
      for (const difficulty of DIFFS) {
        const { mission } = compose(seed, { splitShare: 1, splitMaps: 3, difficulty });
        const extras = missionExtraMaps(mission);
        if (extras.length === 0) continue;
        withMaps++;
        expect(extras.every((f) => !('kind' in f))).toBe(true);
        expect(mission.mapLabel).toBe('Map 1');
        expect(extras.map((f) => f.label)).toEqual(extras.map((_, i) => `Map ${i + 2}`));
        const all = [mission.map, ...extras.map((f) => f.map)];
        const numbers = all.flatMap((m) => m.tiles.map((t) => num(t.tileName)));
        expect(new Set(numbers).size).toBe(numbers.length);
        const hasLoot = all.some((m) => m.tokens.some((t) => /^Objective-/.test(t.tokenName) || t.tokenName === 'Pimweapon Crate'));
        for (const m of all) {
          expect(count(m, 'Survivor Starting Zone')).toBe(1);
          expect(count(m, 'Spawn-StartingSpawn')).toBe(1);
          expect(m.tokens.filter((t) => /^Spawn-/.test(t.tokenName)).length).toBeGreaterThanOrEqual(2);
          expect(m.tokens.some((t) => /^Objective-/.test(t.tokenName) || t.tokenName === 'Pimweapon Crate')).toBe(hasLoot);
          expect(new Set(m.tokens.map((t) => t.id)).size).toBe(m.tokens.length);
          expect(count(m, 'Trapdoor')).toBe(0);
        }
        const hasExit = all.some((m) => count(m, 'Exit') > 0);
        if (hasExit) for (const m of all) expect(count(m, 'Exit'), `${seed} ${all.map((x) => count(x, 'Exit'))} ${all.map((x) => x.tiles.map((t) => t.tileName))}`).toBe(1);
        const rule = mission.specialRules.find((r) => r.title === 'Split Up');
        expect(rule).toBeTruthy();
        expect(rule!.description).toContain(`${extras.length + 1} separate maps`);
        expect(mission.specialRules.some((r) => r.title === 'Hatch to the Sewers')).toBe(false);
      }
    }
    expect(withMaps).toBeGreaterThan(seeds.length * 3 * 0.8);
  });

  it('splits the Objective tokens over the maps', () => {
    let checked = 0;
    for (const seed of seeds) {
      const { mission } = compose(seed, { splitShare: 1, splitMaps: 2 });
      const extras = missionExtraMaps(mission);
      if (extras.length === 0) continue;
      const per = [mission.map, extras[0].map].map((m) => m.tokens.filter((t) => /^Objective-/.test(t.tokenName)).length);
      if (per[0] + per[1] >= 2) {
        checked++;
        expect(per[0]).toBeGreaterThan(0);
        expect(per[1]).toBeGreaterThan(0);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('honours the duration cap and adds time per map', () => {
    for (const seed of seeds.slice(0, 20)) {
      const { mission } = compose(seed, { splitShare: 1, splitMaps: 3, minMinutes: 30, maxMinutes: 60 });
      expect(mission.duration).toBeLessThanOrEqual(Math.round(60 * 1.1));
    }
    expect(splitMapMinutes(2)).toBe(30);
    let longer = 0;
    for (const seed of seeds.slice(0, 15)) {
      const a = compose(seed, { maxMinutes: 400 }).mission;
      const b = compose(seed, { maxMinutes: 400, splitShare: 1 }).mission;
      if (missionExtraMaps(b).length > 0) {
        expect(b.duration).toBeGreaterThanOrEqual(a.duration);
        longer++;
      }
    }
    expect(longer).toBeGreaterThan(10);
  });

  it('needs at least one Survivor per map', () => {
    for (const seed of seeds.slice(0, 10)) {
      const { mission } = compose(seed, { splitShare: 1, splitMaps: 3, survivors: 1 });
      expect(mission.extraMaps).toBeUndefined();
    }
  });

  it('describes the survivor split in the rule', () => {
    expect(splitRule(2, 6, false).description).toContain('Place 3 Survivors in the Survivor Starting Zone of each map.');
    expect(splitRule(3, 6, true).description).toContain('Place 2 Survivors');
    expect(splitRule(2, 5, true).description).toContain('the players choose where the other one goes');
    expect(splitRule(2, 5, true).description).toContain('Exit zone');
    expect(splitRule(2, 5, false).description).not.toContain('Exit zone');
  });

  it('plans whole campaigns with separate maps, reproducibly', () => {
    const s = { ...DEFAULT_GENERATOR_SETTINGS, seed: 'split-camp', mode: 'procedural' as const, missionCount: 4, survivors: 4, splitShare: 1, splitMaps: 3 as const };
    const slots = planCampaign(s, []);
    expect(slots.some((x) => missionExtraMaps(x.mission).length > 0)).toBe(true);
    expect(planCampaign(s, []).map((x) => stable(x.mission))).toEqual(slots.map((x) => stable(x.mission)));
    const zero = planCampaign({ ...s, splitShare: 0 }, []);
    const def = planCampaign({ ...s, splitShare: 0, splitMaps: 2 }, []);
    expect(zero.map((x) => stable(x.mission))).toEqual(def.map((x) => stable(x.mission)));
  });
});

describe('settings migration (separate maps)', () => {
  const base = { ...DEFAULT_GENERATOR_SETTINGS, seed: 'x' };
  it('defaults and clamps', () => {
    expect(SETTINGS_VERSION).toBe(8);
    expect(base).toMatchObject({ splitShare: 0, splitMaps: 2 });
    expect(migrateSettings({ survivors: 3, settingsVersion: 4 }, base)).toMatchObject({ splitShare: 0, splitMaps: 2 });
    expect(migrateSettings({ splitShare: 0.5, splitMaps: 3 }, base)).toMatchObject({ splitShare: 0.5, splitMaps: 3 });
    expect(migrateSettings({ splitShare: 9, splitMaps: 7 }, base)).toMatchObject({ splitShare: 1, splitMaps: 2 });
    expect(migrateSettings({ splitShare: 'a', splitMaps: 'b' }, base)).toMatchObject({ splitShare: 0, splitMaps: 2 });
  });
  it('drops the removed floor settings from an older stored blob', () => {
    const out = migrateSettings({ survivors: 3, settingsVersion: 5, floorsShare: 0.6, maxFloors: 3, splitShare: 0.4 }, base) as unknown as Record<string, unknown>;
    expect('floorsShare' in out).toBe(false);
    expect('maxFloors' in out).toBe(false);
    expect(out).toMatchObject({ survivors: 3, splitShare: 0.4 });
  });
});
