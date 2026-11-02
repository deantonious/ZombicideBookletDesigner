import { beforeAll, describe, expect, it } from 'vitest';
import { loadMissionLibrary } from '../data/missionLibrary/loadLibrary';
import type { LibraryMission } from '../data/missionLibrary/types';
import { DEFAULT_GENERATOR_SETTINGS, planCampaign, rerollSlot, slotsToMissions, type GeneratorSettings } from './campaignGenerator';
import { createRng } from './rng';
import { ARC_HAVENS, ARC_OUTCOMES, ALL_INTRO_SENTENCES } from './templates';
import {
  buildTitle,
  contentWords,
  newTitleState,
  patternOf,
  TAGGED_NOUNS,
  THEMED_NOUNS,
  TITLE_ADJECTIVES,
  TITLE_FUNCTION_WORDS,
  TITLE_NOUNS,
  TITLE_SUFFIXES,
  TITLE_TIMES,
  titleNounOf,
} from './titles';

const ALL_EXP = ['base', 'zc', 'fh', 'rio', 'pariz'];

let LIB: LibraryMission[] = [];
beforeAll(async () => {
  LIB = await loadMissionLibrary();
});

describe('title pools', () => {
  const nouns = [...TITLE_NOUNS, ...Object.values(THEMED_NOUNS).flat()];
  it('has no duplicate entries and no structural words', () => {
    expect(new Set(nouns).size).toBe(nouns.length);
    expect(new Set(TITLE_ADJECTIVES).size).toBe(TITLE_ADJECTIVES.length);
    for (const list of [TITLE_NOUNS, TITLE_ADJECTIVES, TITLE_SUFFIXES, TITLE_TIMES, ...Object.values(THEMED_NOUNS), ...Object.values(TAGGED_NOUNS)]) {
      for (const t of list) {
        const words = t.split(/\s+/).map((w) => w.toLowerCase());
        expect(words.filter((w) => TITLE_FUNCTION_WORDS.has(w)), t).toEqual([]);
      }
    }
    for (const list of Object.values(TAGGED_NOUNS)) for (const n of list) expect(nouns, n).toContain(n);
  });
  it('keeps place nouns disjoint from the other word pools', () => {
    const others = new Set([...TITLE_ADJECTIVES, ...TITLE_SUFFIXES, ...TITLE_TIMES].flatMap(contentWords));
    const seen = new Map<string, string>();
    for (const n of nouns) {
      for (const w of contentWords(n)) {
        expect(others.has(w), `${n} shares "${w}" with another pool`).toBe(false);
        seen.set(w, n);
      }
    }
  });
  it('keeps arc havens out of the place nouns (a haven is never also a mission location)', () => {
    for (const h of ARC_HAVENS) expect(titleNounOf(h), h).toBeUndefined();
  });
  it('finds the noun again in a built title', () => {
    for (const n of nouns) expect(titleNounOf(`Run for the ${n}`)).toBe(n);
  });
});

describe('buildTitle', () => {
  it('is deterministic and varies with the seed', () => {
    expect(buildTitle(createRng('a'), newTitleState())).toBe(buildTitle(createRng('a'), newTitleState()));
    const set = new Set(Array.from({ length: 30 }, (_, i) => buildTitle(createRng(`s${i}`), newTitleState())));
    expect(set.size).toBeGreaterThan(20);
  });
  it('uses every pattern before repeating one, and never the same twice in a row', () => {
    const st = newTitleState();
    const rng = createRng('patterns');
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) ids.push(patternOf(buildTitle(rng.fork(`t${i}`), st))!);
    for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    expect(new Set(ids.slice(0, 12)).size).toBe(12);
  });
  it('follows the mission: escape tags and expansions bend the pools', () => {
    let exitTitles = 0;
    let rioPlaces = 0;
    const rio = THEMED_NOUNS.rio;
    for (let i = 0; i < 60; i++) {
      const t = buildTitle(createRng(`ctx${i}`), newTitleState(), { tags: ['exit'], tileExpansions: ['rio', 'rio', 'rio', 'rio'] });
      if (/^(Run for|Escape from|Flee|Break Out of|Slip Out of|Race to|Bolt from|Make for) the |^Way Out of the /.test(t)) exitTitles++;
      if (rio.some((n) => t.includes(n))) rioPlaces++;
    }
    expect(exitTitles).toBeGreaterThan(8);
    expect(rioPlaces).toBeGreaterThan(15);
  });
  it('never produces a duplicate full title, even far past the pools', () => {
    const st = newTitleState();
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const t = buildTitle(createRng(`many${i}`), st);
      expect(seen.has(t.toLowerCase())).toBe(false);
      seen.add(t.toLowerCase());
    }
  });
});

function check(slots: ReturnType<typeof planCampaign>, label: string) {
  const proc = slots.map((s, i) => ({ s, i })).filter((x) => x.s.kind === 'procedural');
  const titles = slots.map((s) => s.mission.name.toLowerCase());
  expect(new Set(titles).size, `${label} duplicate titles ${titles.join(' | ')}`).toBe(titles.length);
  const seenWords = new Map<string, string>();
  for (const { s } of proc) {
    for (const w of contentWords(s.mission.name)) {
      expect(seenWords.has(w), `${label}: "${w}" in "${s.mission.name}" and "${seenWords.get(w)}"`).toBe(false);
      seenWords.set(w, s.mission.name);
    }
  }
  for (let k = 1; k < proc.length; k++) {
    if (proc[k].i === proc[k - 1].i + 1) expect(patternOf(proc[k].s.mission.name), label).not.toBe(patternOf(proc[k - 1].s.mission.name));
  }
}

describe('campaign titles (300 seeds)', () => {
  const variants: [string, Partial<GeneratorSettings>, boolean][] = [
    ['default', {}, true],
    ['procedural', { mode: 'procedural', missionCount: 8, ownedExpansions: ALL_EXP }, false],
    ['15 missions', { mode: 'procedural', missionCount: 15 }, false],
  ];
  for (const [name, over, useLib] of variants) {
    it(`${name}: no duplicate titles, no shared content word, no consecutive pattern`, () => {
      for (let i = 0; i < 300; i++) {
        const s: GeneratorSettings = { ...DEFAULT_GENERATOR_SETTINGS, ...over, seed: `t${i}-${name}` };
        const slots = planCampaign(s, useLib ? LIB : []);
        check(slots, `${name} #${i}`);
      }
    }, 300_000);
  }

  it('procedural titles never equal a curated title of the same campaign', () => {
    for (let i = 0; i < 100; i++) {
      const slots = planCampaign({ ...DEFAULT_GENERATOR_SETTINGS, seed: `cur${i}`, mode: 'mixed', missionCount: 6 }, LIB);
      const curated = new Set(slots.filter((s) => s.kind === 'curated').map((s) => s.mission.name.toLowerCase()));
      for (const s of slots) if (s.kind === 'procedural') expect(curated.has(s.mission.name.toLowerCase())).toBe(false);
    }
  });

  it('rerolling a slot keeps words and patterns fresh', () => {
    for (let i = 0; i < 40; i++) {
      const s: GeneratorSettings = { ...DEFAULT_GENERATOR_SETTINGS, mode: 'procedural', missionCount: 6, seed: `rr${i}` };
      let slots = planCampaign(s, []);
      for (let k = 0; k < 6; k++) slots = rerollSlot(slots, (k * 5 + i) % 6, s, [], `x${k}`);
      check(slots, `reroll #${i}`);
    }
  });

  it('procedural intros and bridges do not repeat a sentence within a campaign', () => {
    const known = [...ALL_INTRO_SENTENCES, ...Object.values(ARC_OUTCOMES).flat()];
    for (let i = 0; i < 100; i++) {
      const s: GeneratorSettings = { ...DEFAULT_GENERATOR_SETTINGS, mode: 'procedural', missionCount: 8, seed: `intro${i}` };
      const text = slotsToMissions(planCampaign(s, []), 1, { seed: s.seed }).map((m) => m.description).join('\n');
      for (const k of known) expect(text.split(k).length - 1, `${s.seed}: "${k}"`).toBeLessThanOrEqual(1);
    }
  });
});
