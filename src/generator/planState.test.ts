import { describe, expect, it } from 'vitest';
import { FIXTURE_LIBRARY } from './__fixtures__/library';
import { DEFAULT_GENERATOR_SETTINGS, slotsToMissions, type GeneratedSlot, type GeneratorSettings } from './campaignGenerator';
import { applyPlanOp, carryOverOps, pickCandidates, planKey, replayPlan, type PlanOp, type PlanSnapshot } from './planState';

const S = (over: Partial<GeneratorSettings> = {}): GeneratorSettings => ({
  ...DEFAULT_GENERATOR_SETTINGS,
  ownedExpansions: ['base', 'fh', 'zc'],
  seed: 'plan-test',
  missionCount: 5,
  ...over,
});
const LIB = FIXTURE_LIBRARY;

/** Strip random ids so two plans can be deep-compared. */
const strip = (slots: GeneratedSlot[]): unknown => JSON.parse(JSON.stringify(slots, (k, v) => (k === 'id' ? undefined : v)));

function run(settings: GeneratorSettings, ops: PlanOp[]): PlanSnapshot {
  let plan = replayPlan(settings, LIB);
  for (const op of ops) plan = applyPlanOp(plan, op, settings, LIB);
  return plan;
}

describe('plan state', () => {
  it('same seed + same op sequence reproduces the same campaign (live vs replay)', () => {
    const s = S();
    const ops: PlanOp[] = [{ t: 'reroll', i: 1 }, { t: 'lock', i: 0 }, { t: 'rerollAll' }, { t: 'swap', i: 2, kind: 'procedural' }, { t: 'reroll', i: 3 }];
    const live = run(s, ops);
    const replay = replayPlan(s, LIB, live.ops);
    expect(strip(replay.slots)).toEqual(strip(live.slots));
    expect(replay.locked).toEqual(live.locked);
    expect(strip(run(s, ops).slots)).toEqual(strip(live.slots));
  });

  it('a reroll changes its slot only, and repeated rerolls give different results', () => {
    const s = S({ mode: 'procedural' });
    const base = replayPlan(s, LIB);
    const a = applyPlanOp(base, { t: 'reroll', i: 2 }, s, LIB);
    const b = applyPlanOp(a, { t: 'reroll', i: 2 }, s, LIB);
    expect(strip(a.slots.filter((_, i) => i !== 2))).toEqual(strip(base.slots.filter((_, i) => i !== 2)));
    expect(strip([a.slots[2]])).not.toEqual(strip([base.slots[2]]));
    expect(strip([b.slots[2]])).not.toEqual(strip([a.slots[2]]));
  });

  it('locked missions survive Reroll all; unlocked ones change', () => {
    const s = S({ mode: 'procedural' });
    const base = replayPlan(s, LIB);
    const locked = [0, 3].reduce((p, i) => applyPlanOp(p, { t: 'lock', i }, s, LIB), base);
    const after = applyPlanOp(locked, { t: 'rerollAll' }, s, LIB);
    expect(after.slots[0].mission.id).toBe(base.slots[0].mission.id);
    expect(after.slots[3].mission.id).toBe(base.slots[3].mission.id);
    for (const i of [1, 2, 4]) expect(after.slots[i].mission.id).not.toBe(base.slots[i].mission.id);
    // and a locked slot refuses an individual reroll
    expect(applyPlanOp(after, { t: 'reroll', i: 0 }, s, LIB).slots[0].mission.id).toBe(base.slots[0].mission.id);
  });

  it('pick puts the chosen library mission in the slot; swap flips kind', () => {
    const s = S({ mode: 'procedural' });
    const base = replayPlan(s, LIB);
    const target = LIB[0];
    const picked = applyPlanOp(base, { t: 'pick', i: 1, id: target.id }, s, LIB);
    expect(picked.slots[1]).toMatchObject({ kind: 'curated', libraryId: target.id });
    expect(picked.slots[1].mission.name).toBe(target.title);
    const swapped = applyPlanOp(picked, { t: 'swap', i: 1, kind: 'procedural' }, s, LIB);
    expect(swapped.slots[1].kind).toBe('procedural');
    const toLib = applyPlanOp(base, { t: 'swap', i: 0, kind: 'curated' }, s, LIB);
    expect(toLib.slots[0].kind).toBe('curated');
  });

  it('carry-over keeps locks and still-playable picks, drops rerolls', () => {
    const s = S();
    const ops: PlanOp[] = [{ t: 'reroll', i: 0 }, { t: 'pick', i: 1, id: LIB[0].id }, { t: 'lock', i: 1 }, { t: 'lock', i: 2 }, { t: 'unlock', i: 2 }];
    expect(carryOverOps(ops, s, LIB)).toEqual([{ t: 'pick', i: 1, id: LIB[0].id }, { t: 'lock', i: 1 }]);
    const missing = LIB.find((m) => m.materials.some((x) => x !== 'base'))!;
    const none = carryOverOps([{ t: 'pick', i: 0, id: missing.id }], S({ ownedExpansions: ['base'] }), LIB);
    expect(none).toEqual([]);
    const replayed = replayPlan(s, LIB, carryOverOps(ops, s, LIB));
    expect(replayed.slots[1].libraryId).toBe(LIB[0].id);
    expect(replayed.locked).toEqual([1]);
  });

  it('planKey ignores the title only', () => {
    expect(planKey(S({ title: 'a' }))).toBe(planKey(S({ title: 'b' })));
    expect(planKey(S())).not.toBe(planKey(S({ seed: 'other' })));
  });

  it('pickCandidates filters by settings unless showAll, and searches title/code/tag', () => {
    const s = S({ ownedExpansions: ['base'] });
    const some = pickCandidates(LIB, s, '', false);
    const all = pickCandidates(LIB, s, '', true);
    expect(all.length).toBe(LIB.length);
    expect(some.length).toBeLessThanOrEqual(all.length);
    const m = LIB[0];
    expect(pickCandidates(LIB, s, m.code.toLowerCase(), true).map((x) => x.id)).toContain(m.id);
    expect(pickCandidates(LIB, s, m.title.slice(0, 4).toUpperCase(), true).map((x) => x.id)).toContain(m.id);
    expect(pickCandidates(LIB, s, 'zzzz-no-such', true)).toEqual([]);
  });
});

describe('append numbering', () => {
  it('slotsToMissions continues numbering from the existing count', () => {
    const slots = replayPlan(S({ missionCount: 3, mode: 'procedural' }), LIB).slots;
    const names = slotsToMissions(slots, 8).map((m) => m.name.split(' - ')[0]);
    expect(names).toEqual(['M8', 'M9', 'M10']);
    expect(slotsToMissions(slots)[0].name.startsWith('M1 - ')).toBe(true);
  });
});
