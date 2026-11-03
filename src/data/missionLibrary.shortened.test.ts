import { describe, expect, it } from 'vitest';
import shortenedJson from '../../scripts/missions/shortened.json';
import { MISSION_LIBRARY } from './missionLibrary.generated';

// scripts/missions/shortened.json holds hand-condensed texts that replace the raw ones at build time. Whether the
// result fits one booklet page is only measurable in the browser (see docs/architecture/mission-generator.md).
const shortened = shortenedJson as Record<
  string,
  { intro?: string; objectives?: string[]; specialRules?: { title: string; description: string }[] }
>;

describe('shortened library texts', () => {
  it('only name existing missions and are applied to the generated library', () => {
    for (const [id, sh] of Object.entries(shortened)) {
      const m = MISSION_LIBRARY.find((x) => x.id === id);
      expect(m, id).toBeDefined();
      if (sh.intro !== undefined) expect(m!.intro).toBe(sh.intro.trim());
      if (sh.objectives) expect(m!.objectives).toEqual(sh.objectives);
      if (sh.specialRules) expect(m!.specialRules.map((r) => r.description)).toEqual(sh.specialRules.map((r) => r.description));
    }
  });

  it('keeps every shortened mission well-formed', () => {
    for (const id of Object.keys(shortened)) {
      const m = MISSION_LIBRARY.find((x) => x.id === id)!;
      expect(m.objectives.length).toBeGreaterThan(0);
      for (const r of m.specialRules) expect(r.title.trim().length).toBeGreaterThan(0);
    }
  });
});
