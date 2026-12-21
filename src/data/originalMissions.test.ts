import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from './missionLibrary.generated';
import type { LibraryMission } from './missionLibrary/types';
import { boardKeys, sharedRuns } from '../../scripts/missions/original/originality.mjs';

// The missions written for this app (scripts/missions/original): their text must agree with the board it is printed next to,
// and must not repeat the other missions. The comparison with the archived missions is check-originality.mjs (local only).
const ORIGINAL = MISSION_LIBRARY.filter((m) => m.source === 'original');
const OTHERS = MISSION_LIBRARY.filter((m) => m.source !== 'original');
const text = (m: LibraryMission) => [m.intro, ...m.objectives, ...m.specialRules.flatMap((r) => [r.title, r.description])].join('\n');
const tokensOf = (m: LibraryMission) => [...(m.tokens ?? []), ...(m.extraMaps ?? []).flatMap((e) => e.tokens ?? [])];
const count = (m: LibraryMission, name: string) => tokensOf(m).filter((t) => t.tokenName === name).length;

/** token name -> the words that explain it. Each pair is checked both ways. */
const TERMS: [string, RegExp][] = [
  ['Objective-Red', /\bRed Objectives?\b/],
  ['Objective-Blue', /\bBlue Objectives?\b/],
  ['Objective-Green', /\bGreen Objectives?\b/],
  ['Spawn-Blue', /\bBlue Spawn Zone\b/],
  ['Spawn-Green', /\bGreen Spawn Zone\b/],
  ['Door-Closed-Blue', /\bBlue door\b/],
  ['Door-Closed-Green', /\bGreen door\b/],
  ['Door-Open-Red', /\bopen doors?\b(?! the)/i],
  ['Exit', /\bExit Zone\b/],
  ['Pimweapon Crate', /\bPimpweapon Crates?\b/],
  ['Car-PoliceCar', /\bPolice Car\b/],
  ['Car-PimpMobile', /\bPimpmobile\b/],
  ['Noise Token', /\bNoise tokens?\b[^.]*\b(stays?|never|remain|mark|are|is)\b/],
  ['Trapdoor', /\bTrapdoor\b/],
  ['Exploration', /\bExploration tokens?\b/],
  ['Zombie-Abomination', /\bAbomination (standing |)on the (map|board)\b|\bAbomination is in play\b|\bhuge Zombie\b/i],
];

describe('original missions', () => {
  it('are 50, with their own ids and codes', () => {
    expect(ORIGINAL.map((m) => m.id)).toEqual(Array.from({ length: 50 }, (_, i) => `orig-${String(i + 1).padStart(2, '0')}`));
    expect(ORIGINAL.every((m) => m.code === m.id.replace('orig-', 'OM') && m.mapReady && !m.author)).toBe(true);
  });

  it('cover the difficulties, group sizes, durations and boxes', () => {
    const n = (f: (m: LibraryMission) => boolean) => ORIGINAL.filter(f).length;
    expect(n((m) => m.difficulty === 'easy')).toBeGreaterThanOrEqual(12);
    expect(n((m) => m.difficulty === 'medium')).toBeGreaterThanOrEqual(17);
    expect(n((m) => m.difficulty === 'hard')).toBeGreaterThanOrEqual(12);
    expect(n((m) => m.materials.join() === 'base')).toBeGreaterThanOrEqual(20);
    for (const e of ['zc', 'fh', 'rio', 'pariz']) expect(n((m) => m.materials.includes(e)), e).toBeGreaterThanOrEqual(3);
    for (const s of [1, 3, 5]) expect(n((m) => m.survivors!.min <= s + 1 && m.survivors!.max >= s), `${s}`).toBeGreaterThanOrEqual(10);
    expect(Math.min(...ORIGINAL.map((m) => m.durationMin))).toBe(30);
    expect(Math.max(...ORIGINAL.map((m) => m.durationMax))).toBe(150);
  });

  it('have a setup, 2-5 objectives, 2-6 rules and text short enough for one page', () => {
    for (const m of ORIGINAL) {
      expect(m.objectives.length, m.id).toBeGreaterThanOrEqual(2);
      expect(m.objectives.length, m.id).toBeLessThanOrEqual(5);
      expect(m.specialRules.length, m.id).toBeGreaterThanOrEqual(2);
      expect(m.specialRules.length, m.id).toBeLessThanOrEqual(6);
      expect(m.specialRules[0].title, m.id).toBe('Setup');
      expect(text(m).length, m.id).toBeLessThanOrEqual(1500);
    }
  });

  it('name every token on the board, and only tokens that are there', () => {
    const problems: string[] = [];
    for (const m of ORIGINAL) {
      for (const [name, re] of TERMS) {
        const has = count(m, name) > 0;
        const said = re.test(text(m));
        // "Exit Zone" may be named to say there is none to use; everything else must match exactly.
        if (has !== said) problems.push(`${m.id}: ${name} ${has ? 'on the map but not explained' : 'mentioned but not on the map'}`);
      }
      // Neutral closed doors: the text has to talk about doors.
      if (count(m, 'Door-Closed-Red') > 0 && !/\bdoors?\b/i.test(text(m))) problems.push(`${m.id}: closed doors not mentioned`);
    }
    expect(problems).toEqual([]);
  });

  it('never ask for more tokens than the board has, and "all N" means all of them', () => {
    const problems: string[] = [];
    const NOUNS: [RegExp, string][] = [
      [/\b(all |both )?(\d+)? ?Red Objectives?\b/g, 'Objective-Red'],
      [/\b(all |both )?(\d+)? ?Pimpweapon Crates?\b/g, 'Pimweapon Crate'],
      [/\b(all |both )?(\d+)? ?Exploration tokens?\b/g, 'Exploration'],
      [/\b(all |both )?(\d+)? ?Noise tokens?\b/g, 'Noise Token'],
    ];
    for (const m of ORIGINAL) {
      for (const line of [...m.objectives, ...m.specialRules.map((r) => r.description)]) {
        for (const [re, name] of NOUNS) {
          for (const [hit, all, num] of line.matchAll(re)) {
            const have = count(m, name);
            const want = num ? Number(num) : all === 'both ' ? 2 : null;
            // A mission with separate maps may count one map at a time.
            if (want === null) continue;
            if (want > have) problems.push(`${m.id}: "${hit}" but only ${have}`);
            if (all && want !== have && !m.extraMaps) problems.push(`${m.id}: "${hit}" but there are ${have}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('give every map a start zone and a starting spawn, and Pariz tokens only with Pariz', () => {
    for (const m of ORIGINAL) {
      for (const map of [m, ...(m.extraMaps ?? [])]) {
        const names = (map.tokens ?? []).map((t) => t.tokenName);
        expect(names, m.id).toContain('Survivor Starting Zone');
        expect(names, m.id).toContain('Spawn-StartingSpawn');
        if (/\bExit Zone\b/.test(text(m))) expect(names, m.id).toContain('Exit');
      }
      if (count(m, 'Trapdoor') + count(m, 'Exploration') > 0) expect(m.materials, m.id).toContain('pariz');
    }
  });

  it('never put a key behind its own lock', () => {
    // [mission, locked door, the Objective that opens it]
    for (const [id, door, key] of [['orig-03', 'Blue', 'Blue'], ['orig-11', 'Green', 'Green'], ['orig-28', 'Blue', 'Blue'], ['orig-40', 'Green', 'Blue'], ['orig-43', 'Blue', 'Blue']]) {
      const tokens = tokensOf(ORIGINAL.find((m) => m.id === id)!);
      const lock = tokens.find((t) => t.tokenName === `Door-Closed-${door}`)!;
      const obj = tokens.find((t) => t.tokenName === `Objective-${key}`)!;
      expect(Math.hypot(obj.x - lock.x, obj.y - lock.y), id).toBeGreaterThanOrEqual(128);
    }
    const locked = ORIGINAL.filter((m) => tokensOf(m).some((t) => /^Door-Closed-(Blue|Green)$/.test(t.tokenName)));
    expect(locked.map((m) => m.id)).toEqual(['orig-03', 'orig-11', 'orig-28', 'orig-40', 'orig-43']);
  });

  it('repeat no title, board or sentence of another mission', () => {
    const titles = MISSION_LIBRARY.map((m) => m.title.toLowerCase());
    expect(new Set(titles).size).toBe(titles.length);
    const seen = new Map<string, string>();
    for (const m of [...OTHERS, ...ORIGINAL]) {
      for (const keys of boardKeys(m)) {
        const clash = keys.map((k) => seen.get(k)).find(Boolean);
        if (m.source === 'original') expect(clash, m.id).toBeUndefined();
        for (const k of keys) seen.set(k, m.id);
      }
    }
    expect(sharedRuns(ORIGINAL, MISSION_LIBRARY)).toEqual([]);
  });
});
