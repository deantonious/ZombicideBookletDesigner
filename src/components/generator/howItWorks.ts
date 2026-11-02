/** Structure of the "How it works" modal. The text lives in the locale files under `generator.howto.sections.<id>`
 *  (`title`, optional `intro`, then `b1`..`bN`); `bullets` must match the number of bN keys (see howItWorks.test.ts). */
export interface HowItWorksSection {
  id: string;
  bullets: number;
  intro?: boolean;
  /** Token names shown as small decorative icons next to the heading. */
  icons?: string[];
}

export const HOW_IT_WORKS_SECTIONS: HowItWorksSection[] = [
  { id: 'overview', bullets: 3, intro: true },
  { id: 'seed', bullets: 4 },
  { id: 'collection', bullets: 3 },
  { id: 'players', bullets: 3 },
  { id: 'difficulty', bullets: 4 },
  { id: 'maps', bullets: 7, intro: true, icons: ['Spawn-Red', 'Objective-Red', 'Car-PoliceCar'] },
  { id: 'text', bullets: 3 },
  { id: 'preview', bullets: 5 },
  { id: 'create', bullets: 2 },
  { id: 'tips', bullets: 3 },
];
