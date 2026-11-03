import { describe, expect, it } from 'vitest';
import shortenedJson from '../../scripts/missions/shortened.json';
import textReviewJson from '../../scripts/missions/text-review.json';
import { MISSION_LIBRARY } from './missionLibrary.generated';

// scripts/missions/shortened.json holds hand-condensed texts that replace the raw ones at build time. Whether the
// result fits one booklet page is only measurable in the browser (see docs/architecture/mission-generator.md).
const shortened = shortenedJson as Record<
  string,
  { intro?: string; objectives?: string[]; specialRules?: { title: string; description: string }[] }
>;

const reviewed = textReviewJson as Record<string, { intro?: string; objectives?: string[]; specialRules?: unknown[] }>;

describe('shortened library texts', () => {
  it('only name existing missions and are applied to the generated library', () => {
    for (const [id, sh] of Object.entries(shortened)) {
      const m = MISSION_LIBRARY.find((x) => x.id === id);
      expect(m, id).toBeDefined();
      const tr = reviewed[id] ?? {}; // text-review.json is applied after shortened.json and wins per field
      if (sh.intro !== undefined && tr.intro === undefined) expect(m!.intro).toBe(sh.intro.trim());
      if (sh.objectives && !tr.objectives) expect(m!.objectives).toEqual(sh.objectives);
      if (sh.specialRules && !tr.specialRules) expect(m!.specialRules.map((r) => r.description)).toEqual(sh.specialRules.map((r) => r.description));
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
