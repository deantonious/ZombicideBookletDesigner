import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../data/types';
import { setAnnotationSource } from './annotations';
import { zoneAt } from './testSupport';
import { applyArc, buildArc } from './campaignArc';
import { DEFAULT_GENERATOR_SETTINGS, planCampaign, preferredTiles, slotsToMissions } from './campaignGenerator';
import { difficultyScore, exitDistanceZones, SCORE_TARGET, scoreBand, type ScoreInput } from './difficulty';
import { doorSpots, DOOR_ROTATION } from './doorSpots';
import { eligibleProceduralTiles, rectangleShape } from './mapGenerator';
import { composeProceduralMissionDetailed, type ComposeOptions } from './missionComposer';
import { BALANCE } from './placementStats';
import { createRng } from './rng';
import { titleNounOf } from './titles';

const ALL = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
const BASE_ONLY = eligibleProceduralTiles(['base', 'zc', 'fh']);
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

function compose(seed: string, over: Partial<ComposeOptions> = {}) {
  return composeProceduralMissionDetailed({
    difficulty: 'medium',
    survivors: 4,
    durationTarget: 60,
    shape: rectangleShape(3, 3),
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
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const names = (m: { map: { tokens: { tokenName: string }[] } }) => m.map.tokens.map((t) => t.tokenName);

const SCORE_BASE: ScoreInput = {
  survivors: 4, tiles: 6, spawns: 3, abominations: 0, closedDoors: 2, coloredDoors: 0, openDoors: 0, exitDistance: 5,
  objectiveIds: ['collect-most', 'exit-clean'], ruleIds: ['scavengers', 'streetwise'],
};

describe('balance stats', () => {
  it('targets are monotonic in difficulty', () => {
    const t = BALANCE.perDifficulty;
    for (const k of ['spawns', 'abominationProb', 'objectives', 'rules', 'openDoors'] as const) {
      expect(t.easy.target[k]).toBeLessThanOrEqual(t.medium.target[k]);
      expect(t.medium.target[k]).toBeLessThanOrEqual(t.hard.target[k]);
    }
  });
  it('preferred board size grows with survivors', () => {
    expect(preferredTiles(1)).toBeLessThan(preferredTiles(4));
    expect(preferredTiles(4)).toBeLessThan(preferredTiles(6));
  });
});

describe('difficultyScore', () => {
  it('is pure and bounded', () => {
    expect(difficultyScore(SCORE_BASE)).toBe(difficultyScore({ ...SCORE_BASE }));
    expect(difficultyScore({ ...SCORE_BASE, spawns: 50, abominations: 20 })).toBeLessThanOrEqual(100);
    expect(difficultyScore({ ...SCORE_BASE, spawns: 0, survivors: 8 })).toBeGreaterThanOrEqual(0);
  });
  it('rises with spawns, abominations, coloured doors and falls with survivors and open doors', () => {
    const s = difficultyScore(SCORE_BASE);
    expect(difficultyScore({ ...SCORE_BASE, spawns: 4 })).toBeGreaterThan(s);
    expect(difficultyScore({ ...SCORE_BASE, abominations: 1 })).toBeGreaterThan(s);
    expect(difficultyScore({ ...SCORE_BASE, coloredDoors: 2 })).toBeGreaterThan(s);
    expect(difficultyScore({ ...SCORE_BASE, survivors: 6 })).toBeLessThan(s);
    expect(difficultyScore({ ...SCORE_BASE, openDoors: 2 })).toBeLessThan(s);
    expect(difficultyScore({ ...SCORE_BASE, ruleIds: ['wound-tax', 'double-spawn'], objectiveIds: ['kill-fatty', 'exit-before-dark'] })).toBeGreaterThan(s);
  });
  it('bands follow the targets', () => {
    expect(scoreBand(SCORE_TARGET.easy)).toBe('easy');
    expect(scoreBand(SCORE_TARGET.medium)).toBe('medium');
    expect(scoreBand(SCORE_TARGET.hard)).toBe('hard');
  });
});

describe('composed missions', () => {
  it('score ordering easy < medium < hard on average, and hugs the target', { timeout: 60000 }, () => {
    const means = DIFFS.map((d) => mean(Array.from({ length: 40 }, (_, i) => compose(`ord-${d}-${i}`, { difficulty: d }).score)));
    expect(means[0]).toBeLessThan(means[1]);
    expect(means[1]).toBeLessThan(means[2]);
    DIFFS.forEach((d, i) => expect(Math.abs(means[i] - SCORE_TARGET[d])).toBeLessThan(14));
  });
  it('re-rolling lowers the error vs no re-roll', { timeout: 60000 }, () => {
    const err = (attempts: number) => mean(Array.from({ length: 40 }, (_, i) => Math.abs(compose(`rr-${i}`, { difficulty: 'hard', scoreAttempts: attempts }).score - SCORE_TARGET.hard)));
    expect(err(6)).toBeLessThan(err(1));
  });
  it('is deterministic by seed', () => {
    const a = compose('det-1', { difficulty: 'hard' });
    const b = compose('det-1', { difficulty: 'hard' });
    expect(a.score).toBe(b.score);
    expect(names(a.mission)).toEqual(names(b.mission));
    expect(a.mission.map.tokens.map((t) => [t.x, t.y, t.rotation])).toEqual(b.mission.map.tokens.map((t) => [t.x, t.y, t.rotation]));
    expect(a.mission.specialRules.map((r) => r.title)).toEqual(b.mission.specialRules.map((r) => r.title));
  });
  it('scales spawns with survivors', { timeout: 60000 }, () => {
    const spawns = (s: number) =>
      mean(Array.from({ length: 60 }, (_, i) => names(compose(`sv-${s}-${i}`, { difficulty: 'medium', survivors: s, scoreAttempts: 1 }).mission).filter((n) => /^Spawn-(Red|Blue|Green)$/.test(n)).length));
    expect(spawns(6)).toBeGreaterThan(spawns(2));
  });
  it('picks bigger boards for bigger groups (campaign planner)', () => {
    const tiles = (s: number) => {
      const sets = { ...DEFAULT_GENERATOR_SETTINGS, mode: 'procedural' as const, survivors: s, missionCount: 30, mapMinCols: 2, mapMinRows: 2, mapMaxCols: 4, mapMaxRows: 4, seed: 'size-test' };
      return mean(planCampaign(sets, []).map((x) => x.shape!.tileCount));
    };
    expect(tiles(6)).toBeGreaterThan(tiles(1));
  });

  // Same invariants on the legacy 3x3 path (empty annotation set) and on the annotation path (committed approved faces).
  for (const [label, src] of [['legacy 3x3 fallback', {}], ['annotation path', null]] as const) {
    it(`cars sit on street asphalt, never overlap other tokens, doors keep clear (${label})`, { timeout: 60000 }, () => {
      setAnnotationSource(src);
      try {
        let seen = 0;
        for (let i = 0; i < 60; i++) {
          const { mission } = compose(`car-${i}`, { difficulty: i % 2 ? 'easy' : 'hard' });
          const cars = mission.map.tokens.filter((t) => t.tokenName.startsWith('Car-'));
          expect(cars.length).toBeLessThanOrEqual(2);
          for (const c of cars) {
            seen++;
            // The real zone when the face is approved (a car on an `open` lot or in a room is wrong), else the 3x3 cell.
            const z = zoneAt(mission.map.tiles, c.x, c.y)!;
            expect(z.kind, `car-${i} at ${c.x},${c.y}`).toBe('street');
            if (!z.annotated) expect(z.open).toBe(false);
            for (const o of mission.map.tokens) {
              if (o === c) continue;
              const d = Math.hypot(o.x - c.x, o.y - c.y);
              expect(d).toBeGreaterThanOrEqual(o.tokenName.startsWith('Door-') ? 29.9 : 45.9);
            }
            expect([0, 90, 180, 270]).toContain(c.rotation);
          }
        }
        expect(seen).toBeGreaterThan(10);
      } finally {
        setAnnotationSource(null);
      }
    });
  }

  it('open doors only on exterior doorways, wall-aligned', { timeout: 60000 }, () => {
    let opens = 0;
    let exterior = 0;
    const dirs = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] } as const;
    for (let i = 0; i < 80; i++) {
      const { mission } = compose(`open-${i}`, { difficulty: 'hard' });
      const spots = doorSpots(mission.map.tiles);
      for (const t of mission.map.tokens.filter((x) => x.tokenName.startsWith('Door-Open'))) {
        opens++;
        expect(t.tokenName).toBe('Door-Open-Red');
        const match = spots.find((s) => {
          const [dx, dy] = dirs[s.wall];
          return Math.hypot(s.x - dx * 11 - t.x, s.y - dy * 11 - t.y) < 1;
        });
        expect(match).toBeTruthy();
        expect(t.rotation).toBe(DOOR_ROTATION[match!.wall]);
        expect(match!.kind, 'an Open-door token is never on an interior doorway').toBe('exterior');
        exterior++;
      }
    }
    expect(opens).toBeGreaterThan(5);
    expect(exterior).toBe(opens);
  });

  it('token rules always have their tokens; Pariz-only tokens need a Pariz tile', { timeout: 60000 }, () => {
    const seen = new Set<string>();
    for (let i = 0; i < 150; i++) {
      const { mission } = compose(`tok-${i}`, { difficulty: DIFFS[i % 3] });
      const n = names(mission);
      const titles = mission.specialRules.map((r) => r.title);
      const has = (x: string) => n.includes(x);
      expect(has('Zombie-Abomination')).toBe(titles.includes('Early Visitor'));
      if (titles.includes('Radio Bait') || titles.includes('Blaring Alarm')) expect(has('Noise Token')).toBe(true);
      if (titles.includes('Hatch to the Sewers')) expect(has('Trapdoor')).toBe(true);
      if (titles.includes('Dig Deeper')) expect(has('Exploration')).toBe(true);
      if (titles.includes('Boarded Up')) expect(has('Door-Open-Red')).toBe(false);
      if (titles.includes('Broken In') || titles.includes('Left Wide Open')) expect(has('Door-Open-Red')).toBe(true);
      if (titles.some((t) => ['Hot-Wired', 'Where Are the Keys?'].includes(t))) expect(has('Car-PoliceCar')).toBe(true);
      if (titles.includes('Pimpweapon in the Trunk')) expect(has('Car-PimpMobile')).toBe(true);
      titles.forEach((t) => seen.add(t));
    }
    for (const t of ['Early Visitor', 'Hot-Wired', 'Blaring Alarm', 'Radio Bait', 'Dig Deeper']) expect([t, seen.has(t)]).toEqual([t, true]);
    expect(seen.has('Broken In') || seen.has('Left Wide Open')).toBe(true);
    for (let i = 0; i < 60; i++) {
      const { mission } = compose(`nopariz-${i}`, { allowedTiles: BASE_ONLY, difficulty: DIFFS[i % 3] });
      const n = names(mission);
      expect(n).not.toContain('Trapdoor');
      expect(n).not.toContain('Exploration');
    }
  });

  it('toggles switch the tokens off', () => {
    for (let i = 0; i < 40; i++) {
      const { mission } = compose(`off-${i}`, { difficulty: 'hard', cars: false, openDoors: false, abominations: false, specialTokens: false });
      const n = names(mission);
      for (const x of ['Noise Token', 'Zombie-Abomination', 'Trapdoor', 'Exploration', 'Door-Open-Red']) expect(n).not.toContain(x);
      expect(n.some((x) => x.startsWith('Car-'))).toBe(false);
    }
  });

  it('exit distance helper', () => {
    const { mission } = compose('exit-1');
    const d = exitDistanceZones(mission.map.tokens);
    if (names(mission).includes('Exit')) expect(d).not.toBeNull();
  });
});

describe('campaign arc', () => {
  const settings = { ...DEFAULT_GENERATOR_SETTINGS, mode: 'procedural' as const, missionCount: 4, seed: 'arc-seed', difficultyCurve: 'ramp' as const };

  it('opens the campaign and references the previous mission', () => {
    const slots = planCampaign(settings, []);
    const arc = buildArc(settings.seed);
    const missions = slotsToMissions(slots, 1, { seed: settings.seed });
    expect(missions[0].description).toContain(arc.contact);
    expect(missions[0].description).toContain('4 jobs');
    for (let i = 1; i < missions.length; i++) {
      const noun = titleNounOf(slots[i - 1].mission.name)!;
      expect(missions[i].description).toContain(`the ${noun}`);
      expect(missions[i].description).toContain('Behind them lies');
      expect(missions[i].description.endsWith(slots[i].mission.description)).toBe(true);
    }
    expect(missions[3].description).toContain('final job');
  });
  it('is deterministic and optional; append has no opening', () => {
    const slots = planCampaign(settings, []);
    expect(slotsToMissions(slots, 1, { seed: 'arc-seed' }).map((m) => m.description)).toEqual(slotsToMissions(slots, 1, { seed: 'arc-seed' }).map((m) => m.description));
    expect(slotsToMissions(slots, 1)[1].description).toBe(slots[1].mission.description);
    expect(applyArc(slots, 'arc-seed', false)[0]).not.toContain('jobs stand between');
  });
  it('curated missions keep their own intro', () => {
    const slots = planCampaign(settings, []);
    const fake = { ...slots[1], kind: 'curated' as const };
    const out = applyArc([slots[0], fake, slots[2]], 'x', true);
    expect(out[1]).toBe(fake.mission.description);
    expect(out[2]).toContain('"' + fake.mission.name + '"');
  });
});
