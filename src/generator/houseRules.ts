import type { Rng } from './rng';

/**
 * Optional house rules: short opt-in variants a table can adopt or ignore. They are appended to a procedural mission's
 * special rules (wizard option `houseRules`, default off), every title starts with "Optional:" so they read as separate
 * from the mission's own rules. Wording is original; the motifs (free search for a dead Fatty, pushing a crowd, a
 * replacement Abomination ...) were observed in Udo's 3D World Zombicide Mission Generator Hall of Fame.
 */
export interface HouseRuleTemplate {
  id: string;
  title: string;
  description: string;
  /** Rules sharing a tag ending in `-limit` never appear together (e.g. two ways to limit searching). */
  tags: string[];
}

export const OPTIONAL_PREFIX = 'Optional: ';

export const HOUSE_RULE_TEMPLATES: HouseRuleTemplate[] = [
  { id: 'hr-fatty-spoils', title: 'Fatty Spoils', tags: ['search'],
    description: 'When a Fatty is killed, the Survivor who dealt the final blow may take one free Search Action, even outside a building.' },
  { id: 'hr-spent-reroll', title: 'Spent Luck', tags: ['equipment'],
    description: 'An Equipment card that grants a re-roll is discarded once it has been used for a re-roll.' },
  { id: 'hr-shove-crowd', title: 'Shove the Crowd', tags: ['combat'],
    description: 'A Survivor who kills more than 5 Zombies with a single melee Action may push all the Zombies left in that zone into one adjacent zone.' },
  { id: 'hr-replacement', title: 'Something Worse', tags: ['death'],
    description: 'When a Survivor dies, an Abomination appears in the zone where they fell.' },
  { id: 'hr-search-round', title: 'One Look per Round', tags: ['search-limit'],
    description: 'Each room can be Searched only once per Round.' },
  { id: 'hr-search-game', title: 'One Look per Room', tags: ['search-limit'],
    description: 'Each room can be Searched only once during the whole mission.' },
  { id: 'hr-welcome', title: 'Welcome Committee', tags: ['setup'],
    description: 'Before the first Turn, resolve one normal Zombie Spawn step at every Spawn zone.' },
  { id: 'hr-victory-lap', title: 'Victory Lap', tags: ['movement'],
    description: 'The Survivor who kills an Abomination may take one free Move Action right away.' },
  { id: 'hr-signature', title: 'Signature Weapon', tags: ['combat'],
    description: "Add 1 to every die result of attacks made with the weapon shown on the Survivor's own ID card." },
  { id: 'hr-last-pick', title: 'Last Pick', tags: ['death', 'equipment'],
    description: 'When a Survivor dies, a Survivor in the same zone may take exactly one card from their inventory; the rest is discarded.' },
  { id: 'hr-no-trade', title: 'Every Man for Himself', tags: ['equipment'],
    description: 'Survivors may not trade Equipment cards with one another.' },
  { id: 'hr-stick-together', title: 'Stick Together', tags: ['movement'],
    description: 'At the end of each Round, every living Survivor must be in the same zone as another Survivor or in a zone next to one, so that the whole group forms one chain. Each Survivor outside the chain makes Noise in their zone.' },
];

/** Weights for drawing 1, 2 or 3 house rules. */
const COUNT_WEIGHTS: [number, number][] = [
  [1, 0.35],
  [2, 0.4],
  [3, 0.25],
];

/** Draw 1-3 distinct, compatible house rules (deterministic from `rng`), titled "Optional: ...". */
export function pickHouseRules(rng: Rng): { title: string; description: string; id: string }[] {
  const count = rng.weighted(COUNT_WEIGHTS, (x) => x[1])[0];
  const chosen: HouseRuleTemplate[] = [];
  for (let i = 0; i < count; i++) {
    const pool = HOUSE_RULE_TEMPLATES.filter(
      (t) => !chosen.includes(t) && !chosen.some((c) => c.tags.some((g) => g.endsWith('-limit') && t.tags.includes(g))),
    );
    if (pool.length === 0) break;
    chosen.push(rng.pick(pool));
  }
  return chosen.map((t) => ({ id: t.id, title: OPTIONAL_PREFIX + t.title, description: t.description }));
}
