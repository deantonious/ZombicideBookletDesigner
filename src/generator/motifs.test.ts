import { describe, expect, it } from 'vitest';
import type { Difficulty, Mission } from '../data/types';
import { DEFAULT_GENERATOR_SETTINGS } from './campaignGenerator';
import { eligibleProceduralTiles } from './mapGenerator';
import { composeProceduralMissionDetailed } from './missionComposer';
import { rectangleShape } from './mapGenerator';
import { FOCUS_BOOST, focusMultiplier } from './focus';
import { HOUSE_RULE_TEMPLATES, OPTIONAL_PREFIX, pickHouseRules } from './houseRules';
import { activePreset, applyPreset, PRESET_IDS, PRESET_PATCHES, presetValues } from './presets';
import { createRng } from './rng';
import { loadInitialSettings, migrateSettings, saveStoredSettings } from './settingsStorage';
import { normalizeMapRange } from './campaignGenerator';
import { OBJECTIVE_TEMPLATES, RULE_TEMPLATES } from './templates';

/**
 * Motifs added from the community-mission analysis: rescue / bluff / stash / store / close-all-spawns / last prize /
 * barricade objectives, the spawn-budget and no-spawn-near-start rules, optional house rules, focus and presets.
 */
const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh']);
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

function compose(seed: string, difficulty: Difficulty, extra: Record<string, unknown> = {}): Mission {
  return composeProceduralMissionDetailed({
    difficulty,
    survivors: 4,
    durationTarget: 60,
    shape: rectangleShape(3, 3),
    allowedTiles: ALLOWED,
    doors: true,
    cars: true,
    openDoors: true,
    abominations: true,
    specialTokens: true,
    rng: createRng(seed),
    ...extra,
  }).mission;
}

const count = (m: Mission, name: string) => m.map.tokens.filter((t) => t.tokenName === name).length;
const spawns = (m: Mission) => m.map.tokens.filter((t) => /^Spawn-(Red|Blue|Green)$/.test(t.tokenName)).length;
const cap = (c: string) => c[0].toUpperCase() + c.slice(1);
const objectiveText = (m: Mission, start: string) => m.objectives.map((o) => o.text).find((t) => t.startsWith(start));

const FOCUS_ALL = ['rescue', 'stash', 'barricade', 'seal', 'supplies', 'prize', 'budget'];

/** A pile of missions that lean on the new templates (focus only biases the draws; every check below is a pure invariant). */
const pile: Mission[] = [];
for (let i = 0; i < 90; i++) pile.push(compose(`motif-${i}`, DIFFS[i % 3], { focus: FOCUS_ALL }));

describe('new objective templates keep text and tokens in agreement', () => {
  it('rescue-survivors: n tokens of one colour', () => {
    let seen = 0;
    for (const m of pile) {
      const t = objectiveText(m, 'Answer the knocking');
      if (!t) continue;
      const [, n, color] = /The (\d+) (\w+) Objectives mark/.exec(t)!;
      expect(count(m, `Objective-${cap(color)}`)).toBe(Number(n));
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('rescue-bluff: exactly one token of the second colour among n-1 of the first', () => {
    let seen = 0;
    for (const m of pile) {
      const t = objectiveText(m, 'Who is really calling');
      if (!t) continue;
      const [, n, k, color, color2] = /the (\d+) Objectives on the board \((\d+) (\w+), 1 (\w+)\)/.exec(t)!;
      expect(Number(k)).toBe(Number(n) - 1);
      expect(color).not.toBe(color2);
      expect(count(m, `Objective-${cap(color)}`)).toBe(Number(k));
      expect(count(m, `Objective-${cap(color2)}`)).toBe(1);
      expect(t).toContain(`Free all ${k} survivors`);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('stash-to-hideout: one cache token and one hideout token of different colours', () => {
    let seen = 0;
    for (const m of pile) {
      const t = objectiveText(m, 'Cache and hideout');
      if (!t) continue;
      const [, color, color2] = /the (\w+) Objective, the cache.*the (\w+) Objective zone, the hideout/.exec(t)!;
      expect(color).not.toBe(color2);
      expect(count(m, `Objective-${cap(color)}`)).toBe(1);
      expect(count(m, `Objective-${cap(color2)}`)).toBe(1);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('store-supplies, last-prize: a single token of the named colour', () => {
    let store = 0;
    let prize = 0;
    for (const m of pile) {
      const s = objectiveText(m, 'Stock the pantry');
      if (s) {
        expect(count(m, `Objective-${cap(/The (\w+) Objective marks/.exec(s)![1])}`)).toBe(1);
        store++;
      }
      const p = objectiveText(m, 'One last treasure');
      if (p) {
        expect(count(m, `Objective-${cap(/may the (\w+) Objective be taken/.exec(p)![1])}`)).toBe(1);
        prize++;
      }
    }
    expect(store + prize).toBeGreaterThan(0);
  });

  it('barricade-shelter: n material tokens and no exit objective', () => {
    let seen = 0;
    for (const m of pile) {
      const t = objectiveText(m, 'Fort up');
      if (!t) continue;
      const [, n, color] = /The (\d+) (\w+) Objectives are building materials/.exec(t)!;
      expect(count(m, `Objective-${cap(color)}`)).toBe(Number(n));
      expect(count(m, 'Exit')).toBe(0);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('close-all-spawns: spawns exist, no other spawn-closing objective, no kill/clear clash, spawn-budget never joins it', () => {
    let seen = 0;
    for (const m of pile) {
      if (!objectiveText(m, 'Shut the gates')) continue;
      expect(count(m, 'Spawn-StartingSpawn')).toBe(1);
      expect(spawns(m)).toBeGreaterThanOrEqual(1);
      expect(m.objectives.some((o) => /^(Plug the breach|Burn the nest|Thin the herd|Big game)/.test(o.text))).toBe(false);
      expect(m.specialRules.some((r) => r.title === 'Endless Tide')).toBe(false);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('spawn-budget rule only with at least two coloured spawns; no-spawn rule appears', () => {
    let budget = 0;
    let quiet = 0;
    for (const m of pile) {
      if (m.specialRules.some((r) => r.title === 'Endless Tide')) {
        expect(spawns(m)).toBeGreaterThanOrEqual(2);
        budget++;
      }
      if (m.specialRules.some((r) => r.title === 'Quiet Quarters')) quiet++;
    }
    expect(budget).toBeGreaterThan(0);
    expect(quiet).toBeGreaterThan(0);
  });

  it('rules that talk about taking a coloured Objective never join the special-token objectives', () => {
    const risky = new Set(['keyed-door', 'alarmed-door', 'sealed-wing', 'heavy-load', 'trade-objectives', 'hidden-objectives', 'noisy-loot', 'exit-locked', 'car-keys']);
    const titles = new Set(RULE_TEMPLATES.filter((r) => risky.has(r.id)).map((r) => r.title));
    for (const m of pile) {
      const special = ['Answer the knocking', 'Who is really calling', 'Cache and hideout', 'Stock the pantry', 'Fort up'].some((p) => objectiveText(m, p));
      if (special) expect(m.specialRules.some((r) => titles.has(r.title))).toBe(false);
    }
  });

  it('template table is consistent', () => {
    const ids = OBJECTIVE_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const rids = RULE_TEMPLATES.map((t) => t.id);
    expect(new Set(rids).size).toBe(rids.length);
    for (const id of ['rescue-survivors', 'rescue-bluff', 'stash-to-hideout', 'store-supplies', 'close-all-spawns', 'last-prize', 'barricade-shelter']) {
      expect(ids).toContain(id);
    }
    for (const id of ['spawn-budget', 'no-spawn-near-start']) expect(rids).toContain(id);
    for (const t of OBJECTIVE_TEMPLATES.filter((x) => x.colors === 2)) expect(t.text).toContain('{color2}');
  });
});

describe('optional house rules', () => {
  it('are absent by default and present (1-3, prefixed) when enabled; the rest of the mission is unchanged', () => {
    for (let i = 0; i < 12; i++) {
      const off = compose(`hr-${i}`, DIFFS[i % 3]);
      const on = compose(`hr-${i}`, DIFFS[i % 3], { houseRules: true });
      expect(off.specialRules.some((r) => r.title.startsWith(OPTIONAL_PREFIX))).toBe(false);
      const extra = on.specialRules.filter((r) => r.title.startsWith(OPTIONAL_PREFIX));
      expect(extra.length).toBeGreaterThanOrEqual(1);
      expect(extra.length).toBeLessThanOrEqual(3);
      expect(new Set(extra.map((r) => r.title)).size).toBe(extra.length);
      // Own rng fork, appended last: everything else is identical.
      expect(on.specialRules.slice(0, off.specialRules.length).map((r) => [r.title, r.description])).toEqual(off.specialRules.map((r) => [r.title, r.description]));
      expect(on.objectives.map((o) => o.text)).toEqual(off.objectives.map((o) => o.text));
      expect(on.map.tokens.map((t) => [t.tokenName, t.x, t.y])).toEqual(off.map.tokens.map((t) => [t.tokenName, t.x, t.y]));
    }
  });

  it('are deterministic per seed', () => {
    const titles = (m: Mission) => m.specialRules.filter((r) => r.title.startsWith(OPTIONAL_PREFIX)).map((r) => r.title);
    expect(titles(compose('hr-det', 'medium', { houseRules: true }))).toEqual(titles(compose('hr-det', 'medium', { houseRules: true })));
    expect(pickHouseRules(createRng('a'))).toEqual(pickHouseRules(createRng('a')));
  });

  it('pool: ~12 unique rules, never two search limits together, every pool member reachable', () => {
    expect(HOUSE_RULE_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(HOUSE_RULE_TEMPLATES.map((t) => t.id)).size).toBe(HOUSE_RULE_TEMPLATES.length);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const picked = pickHouseRules(createRng(`pool-${i}`));
      picked.forEach((p) => seen.add(p.id));
      expect(picked.filter((p) => p.id === 'hr-search-round' || p.id === 'hr-search-game').length).toBeLessThanOrEqual(1);
    }
    expect(seen.size).toBe(HOUSE_RULE_TEMPLATES.length);
  });
});

describe('focus', () => {
  it('multiplier: boosts only matching tags, neutral when empty', () => {
    expect(focusMultiplier(['rescue'], ['rescue'])).toBe(FOCUS_BOOST);
    expect(focusMultiplier(['collect'], ['rescue'])).toBe(1);
    expect(focusMultiplier(['rescue'], [])).toBe(1);
    expect(focusMultiplier(['rescue'], undefined)).toBe(1);
  });

  it('empty focus is byte-identical to no focus', () => {
    const a = compose('focus-same', 'medium');
    const b = compose('focus-same', 'medium', { focus: [] });
    expect(b.objectives.map((o) => o.text)).toEqual(a.objectives.map((o) => o.text));
    expect(b.specialRules.map((r) => r.title)).toEqual(a.specialRules.map((r) => r.title));
  });

  it('raises the share of focused templates over many seeds', () => {
    const isRescue = (m: Mission) => m.objectives.some((o) => /^(Answer the knocking|Who is really calling|Not alone)/.test(o.text));
    let plain = 0;
    let focused = 0;
    const N = 120;
    for (let i = 0; i < N; i++) {
      if (isRescue(compose(`share-${i}`, DIFFS[i % 3], { scoreAttempts: 1 }))) plain++;
      if (isRescue(compose(`share-${i}`, DIFFS[i % 3], { scoreAttempts: 1, focus: ['rescue'] }))) focused++;
    }
    expect(focused).toBeGreaterThan(plain * 1.5);
  });
});

describe('presets', () => {
  it('apply their bundle, never leave leftovers of the previous preset, and keep the rest', () => {
    const base = { ...DEFAULT_GENERATOR_SETTINGS, seed: 'keep', survivors: 5, ownedExpansions: ['base'] };
    const rescue = applyPreset(base, 'rescue');
    expect(rescue).toMatchObject({ mode: 'procedural', difficultyCurve: 'medium', doors: true, focus: ['rescue'], houseRules: false });
    expect(rescue.seed).toBe('keep');
    expect(rescue.survivors).toBe(5);
    expect(rescue.ownedExpansions).toEqual(['base']);

    const siege = applyPreset(rescue, 'siege');
    expect(siege).toMatchObject({ difficultyCurve: 'hard', mapMinCols: 4, mapMinRows: 4, mapMaxCols: 5, mapMaxRows: 5, abominations: true });
    expect(siege.focus).toEqual(['budget', 'spawn']);
    // Back to Classic: all gameplay fields at their defaults again.
    const classic = applyPreset(siege, 'classic');
    expect(presetValues('classic')).toMatchObject({ mode: 'mixed', difficultyCurve: 'ramp', focus: [], houseRules: false, mapMaxCols: 3, mapMaxRows: 3 });
    expect(classic).toEqual({ ...base, ...presetValues('classic') });
    expect(applyPreset(base, 'houseRules')).toMatchObject({ houseRules: true, difficultyCurve: 'random', mode: 'procedural' });
    expect(applyPreset(base, 'supply').focus).toEqual(['collect', 'stash', 'fuel', 'supplies']);
    expect(applyPreset(base, 'fort').focus).toEqual(['barricade', 'hold', 'seal']);
    expect(applyPreset(base, 'escape').focus).toEqual(['exit', 'timed']);
  });

  it('are valid, recognised again by activePreset, and every focus tag exists in the templates', () => {
    const tags = new Set([...OBJECTIVE_TEMPLATES, ...RULE_TEMPLATES].flatMap((t) => t.tags));
    for (const id of PRESET_IDS) {
      const s = applyPreset({ ...DEFAULT_GENERATOR_SETTINGS, seed: 'p' }, id);
      expect(activePreset(s)).toBe(id);
      expect(normalizeMapRange(s)).toEqual({ minCols: s.mapMinCols, minRows: s.mapMinRows, maxCols: s.mapMaxCols, maxRows: s.mapMaxRows });
      for (const f of PRESET_PATCHES[id].focus ?? []) expect(tags.has(f)).toBe(true);
    }
    expect(activePreset({ ...DEFAULT_GENERATOR_SETTINGS, seed: 'p', survivors: 2 })).toBe('classic');
    expect(activePreset({ ...DEFAULT_GENERATOR_SETTINGS, seed: 'p', focus: ['exit'] })).toBeNull();
  });
});

describe('settings migration for houseRules / focus', () => {
  const base = { ...DEFAULT_GENERATOR_SETTINGS, seed: 'm' };

  it('old blobs get the defaults', () => {
    const out = migrateSettings({ survivors: 3, settingsVersion: 6 }, base);
    expect(out.houseRules).toBe(false);
    expect(out.focus).toEqual([]);
  });

  it('keeps valid values, drops junk', () => {
    expect(migrateSettings({ houseRules: true, focus: ['rescue', 'exit', 'rescue', 3, null] }, base)).toMatchObject({ houseRules: true, focus: ['rescue', 'exit'] });
    expect(migrateSettings({ houseRules: 'yes', focus: 'rescue' }, base)).toMatchObject({ houseRules: false, focus: [] });
  });

  it('round-trips through storage', () => {
    const store: Record<string, string> = {};
    const ls = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) };
    const g = globalThis as unknown as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = ls;
    try {
      saveStoredSettings(applyPreset(base, 'rescue'));
      expect(loadInitialSettings(() => 'fresh')).toMatchObject({ focus: ['rescue'], mode: 'procedural', seed: 'fresh' });
    } finally {
      g.localStorage = prev;
    }
  });
});
