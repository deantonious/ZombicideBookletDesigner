import type { Difficulty } from '../data/types';
import type { Rng } from './rng';
import type { TokenColor, TokenPlan } from './tokenPlacer';
import { pickFresh } from './titles';

/**
 * Text templates for procedurally composed Zombicide 2nd Edition missions.
 * All wording is original (paraphrased in the style of the official
 * missions), not copied. Some motifs (trapped-survivor rescues, closing every spawn, stashes, barricades, spawn budgets, optional
 * house rules) were observed in Udo's 3D World Zombicide Mission Generator Hall of Fame and are rewritten here in original wording.
 * Placeholders in `text`/`description`:
 *   {color} lowercase objective color, {n} token count, {k} "almost all"
 *   count (n-1, min 1), {r} round limit, {half} half the survivors rounded up,
 *   {s} survivor count.
 */

/** Weights per difficulty: [easy, medium, hard]. */
export type DifficultyWeights = [number, number, number];

export const DIFFICULTY_INDEX: Record<Difficulty, 0 | 1 | 2> = { easy: 0, medium: 1, hard: 2 };

export interface PlanDelta {
  spawns?: number;
  spawnColors?: TokenColor[];
  objectives?: { color: TokenColor; count: number }[];
  exit?: boolean;
  crates?: number;
  cars?: number;
  /** Colours of coloured (non-Red) doors to place, one door each. */
  doorColors?: TokenColor[];
  /** Noise tokens on the map at setup. */
  noise?: number;
  /** Pariz-only Trapdoor / Exploration tokens. */
  trapdoors?: number;
  explorations?: number;
  /** Abominations standing on the map at setup. */
  abominations?: number;
}

export interface TemplateParams {
  /** Objective color assigned to this template (null when the template has none). */
  color: TokenColor | null;
  /** Second objective colour, only for templates that declare `colors: 2` (otherwise absent / null). */
  color2?: TokenColor | null;
  n: number;
  k: number;
  r: number;
  half: number;
  s: number;
}

export interface ObjectiveTemplate {
  id: string;
  /** 'finale' templates go last (usually the escape); 'main' ones come first. */
  kind: 'main' | 'finale';
  text: string;
  weights: DifficultyWeights;
  /** Needs a distinct objective color (consumed from Red/Blue/Green). */
  color?: boolean;
  /** Needs TWO distinct objective colours ({color} and {color2}); implies `color`. */
  colors?: 2;
  /** {n} is not a token count (cards, tries ...), so big-board scaling must not grow it. */
  fixedN?: boolean;
  /** Range for {n}. */
  n?: [number, number];
  /** Range for {r}. */
  rounds?: [number, number];
  tags: string[];
  /** Tags this template cannot coexist with. */
  excludes?: string[];
  minSurvivors?: number;
  /** Token-plan contribution. */
  delta?: (p: TemplateParams) => PlanDelta;
}

export interface RuleNeeds {
  /** Needs at least one objective color on the board. */
  color?: boolean;
  crates?: boolean;
  cars?: boolean;
  doors?: boolean;
  /** Needs an Objective of a colour other than Red on the board (the rule's {color} is then that colour). */
  nonRedColor?: boolean;
  exit?: boolean;
  /** Needs at least this many spawns in the plan. */
  spawns?: number;
  /** Needs at least one open door in the plan. */
  openDoors?: boolean;
  /** Cannot appear when some doors start open. */
  noOpenDoors?: boolean;
  /** Needs both cars (the second one is the Pimpmobile). */
  pimpCar?: boolean;
  /** Needs the "special tokens" option (Noise / Trapdoor / Exploration). */
  special?: boolean;
  /** Needs a Pariz tile in the pool (Trapdoor and Exploration art belongs to that box). */
  pariz?: boolean;
  /** Needs the "abominations" option. */
  abominations?: boolean;
}

export interface RuleTemplate {
  id: string;
  title: string;
  description: string;
  weights: DifficultyWeights;
  tags: string[];
  excludes?: string[];
  needs?: RuleNeeds;
  delta?: (p: TemplateParams) => PlanDelta;
}

const colored = (p: TemplateParams): PlanDelta => ({ objectives: [{ color: p.color!, count: p.n }] });
const single = (p: TemplateParams): PlanDelta => ({ objectives: [{ color: p.color!, count: 1 }] });

export const OBJECTIVE_TEMPLATES: ObjectiveTemplate[] = [
  // ---- main objectives -------------------------------------------------
  { id: 'collect-all', kind: 'main', weights: [5, 4, 3], color: true, n: [2, 4], tags: ['collect'], delta: colored,
    text: 'Gather supplies. Take all {n} {color} Objectives.' },
  { id: 'collect-most', kind: 'main', weights: [4, 4, 3], color: true, n: [3, 5], tags: ['collect'], delta: colored,
    text: 'Make do. Take at least {k} of the {n} {color} Objectives; the group can survive without the last one.' },
  { id: 'fuel-run', kind: 'main', weights: [3, 4, 3], color: true, n: [2, 3], tags: ['collect', 'fuel'], delta: colored,
    text: 'Fill the tank. Each of the {n} {color} Objectives is a jerrycan; collect them all.' },
  { id: 'single-key', kind: 'main', weights: [5, 4, 3], color: true, n: [1, 1], tags: ['key', 'collect'], delta: single,
    text: 'Find the key. The {color} Objective opens the way out; take it before anything else is possible.' },
  { id: 'two-keycards', kind: 'main', weights: [3, 4, 3], color: true, n: [2, 2], tags: ['key', 'collect'], delta: colored,
    text: 'Double lock. Take both {color} Objectives: two keycards that must be used together.' },
  { id: 'medicine', kind: 'main', weights: [4, 4, 3], color: true, n: [1, 1], tags: ['collect', 'carry'], delta: single,
    text: 'Medicine run. Take the {color} Objective and keep it with a living Survivor until the end of the mission.' },
  { id: 'radio-call', kind: 'main', weights: [4, 4, 2], color: true, n: [1, 1], tags: ['radio', 'collect'], delta: single,
    text: 'Call for help. Take the {color} Objective: a working radio.' },
  { id: 'open-crate', kind: 'main', weights: [5, 4, 3], tags: ['crate'], delta: () => ({ crates: 1 }),
    text: 'Break in. Open the Supply Crate and take its contents.' },
  { id: 'crate-hunt', kind: 'main', weights: [3, 4, 4], n: [2, 3], tags: ['crate'], delta: (p) => ({ crates: p.n }),
    text: 'Raid the stockpile. Search every one of the {n} Supply Crates.' },
  { id: 'crate-and-key', kind: 'main', weights: [3, 4, 3], color: true, n: [1, 1], tags: ['crate', 'key', 'collect'],
    delta: (p) => ({ objectives: [{ color: p.color!, count: 1 }], crates: 1 }),
    text: 'Locked cache. Take the {color} Objective, then open the Supply Crate with it.' },
  { id: 'seal-spawn', kind: 'main', weights: [2, 4, 4], color: true, n: [1, 2], tags: ['spawn', 'hard-ish'],
    delta: (p) => ({ spawns: p.n, spawnColors: Array(p.n).fill(p.color!) as TokenColor[] }),
    text: 'Plug the breach. Close every {color} Spawn zone: a Survivor with no Zombie in the zone may spend 2 Actions to remove it.' },
  { id: 'destroy-nest', kind: 'main', weights: [1, 3, 5], color: true, n: [1, 1], tags: ['spawn', 'kill'], excludes: ['clear'],
    delta: (p) => ({ spawns: 1, spawnColors: [p.color!] }),
    text: 'Burn the nest. Eliminate every Zombie standing in the {color} Spawn zone, then take that Spawn token off the board.' },
  { id: 'clear-buildings', kind: 'main', weights: [3, 4, 4], tags: ['clear'], excludes: ['kill'],
    text: 'Sweep the block. No Zombie may remain inside any building zone.' },
  { id: 'clear-street', kind: 'main', weights: [2, 3, 4], tags: ['clear'], excludes: ['kill'],
    text: 'Open the road. Clear every street zone of Zombies.' },
  { id: 'kill-count', kind: 'main', weights: [3, 4, 3], n: [10, 25], tags: ['kill'], excludes: ['clear'],
    text: 'Thin the herd. The group must kill at least {n} Zombies over the course of the game; keep a tally.' },
  { id: 'kill-fatty', kind: 'main', weights: [1, 3, 5], tags: ['kill', 'boss'], excludes: ['clear'],
    text: 'Big game. Kill the Abomination that appears the first time any Objective or Crate is opened.' },
  { id: 'all-objectives', kind: 'main', weights: [3, 3, 3], color: true, n: [2, 3], tags: ['collect'], delta: colored,
    text: 'Leave nothing behind. Every {color} Objective ({n} in all) must be taken.' },
  { id: 'bring-home', kind: 'main', weights: [2, 4, 4], color: true, n: [2, 3], tags: ['collect', 'carry', 'exit'], excludes: ['key'], delta: (p) => ({ ...colored(p), exit: true }),
    text: 'Haul it out. Take the {n} {color} Objectives and carry every one of them into the Exit zone.' },
  { id: 'rescue-neighbor', kind: 'main', weights: [4, 4, 2], color: true, n: [1, 1], tags: ['rescue', 'collect'], delta: single,
    text: 'Not alone. Take the {color} Objective: a trapped neighbor. They join the group as an extra Survivor in that zone.' },
  { id: 'rescue-survivors', kind: 'main', weights: [4, 4, 3], color: true, n: [2, 4], tags: ['rescue', 'collect', 'reward', 'fixed-tokens'], delta: colored,
    text: 'Answer the knocking. The {n} {color} Objectives mark trapped survivors. A Survivor in the zone of one, with no Zombie there, may spend 1 Action to free them: remove the Objective and gain 5 Adrenaline Points. Every one of them must be freed.' },
  { id: 'rescue-bluff', kind: 'main', weights: [2, 4, 4], colors: 2, color: true, n: [3, 4], tags: ['rescue', 'collect', 'reward', 'fixed-tokens', 'bluff'],
    delta: (p) => ({ objectives: [{ color: p.color!, count: p.n - 1 }, { color: p.color2!, count: 1 }] }),
    text: 'Who is really calling? Turn the {n} Objectives on the board ({k} {color}, 1 {color2}) facedown and shuffle them in place. A Survivor in the zone of one, with no Zombie there, may spend 1 Action to reveal it: a {color} one is a survivor to free (gain 5 Adrenaline Points); the {color2} one means too late, so add a Walker in that zone and resolve an extra Spawn step at the Spawn zone nearest to it. Free all {k} survivors.' },
  { id: 'stash-to-hideout', kind: 'main', weights: [2, 4, 3], colors: 2, color: true, n: [3, 5], fixedN: true, tags: ['collect', 'carry', 'supplies', 'stash', 'fixed-tokens'], excludes: ['stash'],
    delta: (p) => ({ objectives: [{ color: p.color!, count: 1 }, { color: p.color2!, count: 1 }] }),
    text: 'Cache and hideout. Set {n} Equipment cards facedown beside the {color} Objective, the cache. A Survivor in its zone may spend 1 Action to take one of them. A Survivor in the {color2} Objective zone, the hideout, may spend 1 Action to put one of their taken cards there for good. The first time a card leaves the cache, resolve an extra Spawn step at the Spawn zone nearest to it. All {n} cards must reach the hideout.' },
  { id: 'store-supplies', kind: 'main', weights: [4, 4, 2], color: true, n: [3, 5], fixedN: true, tags: ['collect', 'supplies', 'stash', 'fixed-tokens'], excludes: ['stash'], delta: single,
    text: 'Stock the pantry. The {color} Objective marks the storeroom. A Survivor in its zone may spend 1 Action to move one Equipment card from their inventory into it. The storeroom must hold {n} cards by the end of the mission.' },
  { id: 'power-up', kind: 'main', weights: [3, 4, 3], color: true, n: [2, 3], tags: ['collect', 'power'], delta: colored,
    text: 'Restore the power. Take all {n} {color} Objectives (fuses), then the lights come back on.' },
  { id: 'burn-it', kind: 'main', weights: [2, 4, 3], color: true, n: [2, 3], tags: ['collect', 'fire'], delta: colored,
    text: 'Burn it down. Take the {n} {color} Objectives; each one is a bottle of accelerant.' },
  { id: 'evidence', kind: 'main', weights: [3, 3, 3], color: true, n: [3, 4], tags: ['collect'], delta: colored,
    text: 'Piece it together. Take the {n} {color} Objectives: scattered notes about the outbreak.' },
  { id: 'supply-and-search', kind: 'main', weights: [4, 3, 2], tags: ['search'],
    text: 'Stock up. Every Survivor must hold at least 2 Equipment cards other than their starting item.' },
  { id: 'defend-crate', kind: 'main', weights: [1, 3, 4], tags: ['crate', 'hold'], delta: () => ({ crates: 1 }),
    text: 'Guard the stash. Open the Supply Crate, then keep its contents on the board until the mission ends.' },
  // ---- finale objectives -----------------------------------------------
  { id: 'exit-all', kind: 'finale', weights: [8, 6, 4], tags: ['exit'], delta: () => ({ exit: true }),
    text: 'Get out. Reach the Exit zone with every Survivor. A Survivor there may escape at the end of their Turn if no Zombie is in the zone.' },
  { id: 'exit-most', kind: 'finale', weights: [2, 4, 6], minSurvivors: 3, tags: ['exit'], delta: () => ({ exit: true }),
    text: 'Leave no one in the dark... within reason. At least {half} Survivors must escape through the Exit zone. Escape works at the end of a Turn if no Zombie is in the zone.' },
  { id: 'exit-clean', kind: 'finale', weights: [2, 4, 4], tags: ['exit'], delta: () => ({ exit: true }),
    text: 'A clean getaway. Reach the Exit zone with all Survivors. The zone must hold no Zombies at the moment each Survivor leaves.' },
  { id: 'exit-with-loot', kind: 'finale', weights: [3, 4, 3], tags: ['exit'], excludes: ['hold'], delta: () => ({ exit: true }),
    text: 'Take it with you. Escape through the Exit zone with all Survivors, each carrying at least 1 Equipment card.' },
  { id: 'close-all-spawns', kind: 'finale', weights: [1, 4, 5], tags: ['seal', 'clear'], excludes: ['spawn', 'kill'],
    text: 'Shut the gates. Once every other goal is done, close all the Spawn zones, the Starting Spawn included: a Survivor in a Spawn zone with no Zombie may spend 1 Action to remove its Spawn token. The mission is won when no Spawn token is left and no Zombie remains on the board.' },
  { id: 'last-prize', kind: 'finale', weights: [3, 4, 3], color: true, n: [1, 1], tags: ['collect', 'prize'], delta: single,
    text: 'One last treasure. Only after every other goal is done may the {color} Objective be taken. Whoever takes it gains 5 Adrenaline Points, and the mission ends.' },
  { id: 'barricade-shelter', kind: 'finale', weights: [2, 4, 4], color: true, n: [2, 4], tags: ['collect', 'carry', 'barricade', 'hold', 'fixed-tokens'], excludes: ['exit'], delta: colored,
    text: 'Fort up. Before the first Turn, the group names one building as its shelter. The {n} {color} Objectives are building materials. A Survivor holding one may spend 3 Actions at an entrance of the shelter to barricade it, using up the Objective. Win when every entrance of the shelter is barricaded and all living Survivors are inside; the shelter must have no more than {n} entrances.' },
  { id: 'survive-rounds', kind: 'finale', weights: [1, 4, 6], rounds: [8, 12], tags: ['timed', 'hold'], excludes: ['exit'],
    text: 'Hold out. Be standing, with at least {half} Survivors alive, at the end of Round {r}.' },
  { id: 'exit-before-dark', kind: 'finale', weights: [1, 3, 6], rounds: [9, 13], tags: ['exit', 'timed'], delta: () => ({ exit: true }),
    text: 'Beat the clock. Reach the Exit zone with all Survivors before the end of Round {r}; anyone left behind is lost.' },
];

export const RULE_TEMPLATES: RuleTemplate[] = [
  { id: 'rude-awakening', title: 'Rude Awakening', weights: [4, 4, 3], tags: ['setup', 'equipment'],
    description: 'Survivors begin with no Starting Equipment. Each Survivor draws one Equipment card on their first Turn instead.' },
  { id: 'prepared', title: 'Packed Bags', weights: [4, 3, 1], tags: ['setup', 'equipment'], excludes: ['equipment'],
    description: 'Each Survivor starts with one extra Equipment card drawn from the deck.' },
  { id: 'free-first-search', title: 'Easy Pickings', weights: [4, 3, 1], tags: ['search'],
    description: 'The first Search Action each Survivor takes is free.' },
  { id: 'unlocked-doors', title: 'Doors Left Open', weights: [4, 3, 2], tags: ['doors'], needs: { doors: true }, excludes: ['doors'],
    description: 'Every closed door is unlocked, building entrances included. A Survivor can open one with an Action, without any door-opening Equipment.' },
  { id: 'all-doors-shut', title: 'Boarded Up', weights: [2, 4, 4], tags: ['doors'], needs: { doors: true, noOpenDoors: true }, excludes: ['doors'],
    description: 'Every closed door is boarded up, building entrances included. A Survivor needs a door-opening tool to open one, and opening it makes Noise. Open doorways stay open.' },
  { id: 'keyed-door', title: 'Colour-Coded Lock', weights: [2, 4, 4], tags: ['doors'], needs: { doors: true, nonRedColor: true }, excludes: ['doors', 'fixed-tokens'],
    delta: (p) => ({ doorColors: [p.color!] }),
    description: 'The {color} door is locked tight: it cannot be opened until a {color} Objective has been taken. Other closed doors open normally.' },
  { id: 'alarmed-door', title: 'Alarmed Door', weights: [1, 3, 5], tags: ['doors', 'noise'], needs: { doors: true, nonRedColor: true }, excludes: ['doors', 'noise', 'fixed-tokens'],
    delta: (p) => ({ doorColors: [p.color!] }),
    description: 'The {color} door can only be opened by a Survivor holding a {color} Objective, and opening it puts a Noise token in its zone. Other closed doors open normally.' },
  { id: 'sealed-wing', title: 'Sealed Wing', weights: [3, 4, 2], tags: ['doors'], needs: { doors: true, nonRedColor: true }, excludes: ['doors', 'fixed-tokens'],
    delta: (p) => ({ doorColors: [p.color!] }),
    description: 'The {color} door cannot be opened with Equipment. It swings open on its own the moment the first {color} Objective is taken. Other closed doors open normally.' },
  { id: 'adrenaline-reward', title: 'Rush of Discovery', weights: [4, 4, 3], tags: ['reward'], needs: { color: true }, excludes: ['reward'],
    description: 'Each {color} Objective gives 5 Adrenaline Points to the Survivor who takes it.' },
  { id: 'heavy-load', title: 'Heavy Haul', weights: [1, 4, 5], tags: ['carry'], needs: { color: true }, excludes: ['carry', 'fixed-tokens'],
    description: 'A Survivor carrying a {color} Objective cannot Run and makes Noise at the end of each of their Turns.' },
  { id: 'trade-objectives', title: 'Pocket Item', weights: [4, 3, 2], tags: ['carry'], needs: { color: true }, excludes: ['carry', 'fixed-tokens'],
    description: 'A taken {color} Objective is kept next to the Survivor dashboard. It takes no inventory slot and may be traded like an Equipment card.' },
  { id: 'hidden-objectives', title: 'Hidden Goods', weights: [4, 4, 4], tags: ['setup'], excludes: ['fixed-tokens'], needs: { color: true },
    description: 'Shuffle the {color} Objectives facedown and place them randomly on the map before the game starts. Reveal each when taken.' },
  { id: 'noisy-loot', title: 'Rattling Contents', weights: [1, 3, 5], tags: ['noise'], needs: { color: true }, excludes: ['noise', 'fixed-tokens'],
    description: 'Taking a {color} Objective puts a Noise token in its zone.' },
  { id: 'crate-code', title: 'Coded Lock', weights: [2, 4, 4], tags: ['crate'], needs: { crates: true },
    description: 'A Supply Crate cannot be opened until at least one Objective has been taken from the board.' },
  { id: 'crate-trap', title: 'Booby-Trapped', weights: [1, 3, 5], tags: ['crate', 'noise'], needs: { crates: true }, excludes: ['noise'],
    description: 'Opening a Supply Crate puts a Noise token in its zone and adds a Walker there.' },
  { id: 'crate-bounty', title: 'Fat Stash', weights: [4, 4, 2], tags: ['crate'], needs: { crates: true },
    description: 'The Survivor who opens a Supply Crate draws two Equipment cards and keeps one, discarding the other.' },
  { id: 'dont-wake', title: "Don't Wake the Street", weights: [2, 4, 5], tags: ['noise'], excludes: ['noise'],
    description: 'At the end of every Round in which a Survivor made Noise in a street zone, add one Walker in the nearest Spawn zone.' },
  { id: 'jumpy-spawns', title: 'Restless Dead', weights: [1, 3, 6], tags: ['spawn'], needs: { spawns: 2 }, excludes: ['spawn'],
    description: 'At the end of every even Round, each Spawn zone adds one extra Walker.' },
  { id: 'double-spawn', title: 'Surge', weights: [0, 3, 6], tags: ['spawn'], needs: { spawns: 2 }, excludes: ['spawn'],
    description: 'The first time any Survivor enters a building, resolve an extra Spawn step at every Spawn zone.' },
  { id: 'second-wave', title: 'Second Wave', weights: [1, 3, 5], tags: ['spawn', 'timed'], excludes: ['spawn'],
    delta: () => ({ spawns: 1, spawnColors: ['Blue'] }),
    description: 'The blue Spawn zone is inactive until the end of Round 5. From then on it spawns like any other Spawn zone.' },
  { id: 'fast-start', title: 'Mob Outside', weights: [1, 3, 5], tags: ['setup'],
    description: 'Before the first Round, add one Walker in every street zone adjacent to a Spawn zone.' },
  { id: 'runners-night', title: 'Night Runners', weights: [0, 3, 5], tags: ['zombies'], excludes: ['zombies'],
    description: 'From Round 6 on, the first Walker card drawn each Zombie Phase is replaced by a Runner.' },
  { id: 'fatties-in-force', title: 'Heavy Footsteps', weights: [0, 2, 5], tags: ['zombies'], excludes: ['zombies'],
    description: 'Whenever a Fatty would spawn, it arrives with one Walker escort in the same zone.' },
  { id: 'dead-quiet', title: 'Dead Quiet', weights: [4, 3, 1], tags: ['zombies'], excludes: ['zombies'],
    description: 'No Zombie Spawn happens on Round 1. The group has one free Round to get its bearings.' },
  { id: 'streetwise', title: 'Streetwise', weights: [4, 3, 2], tags: ['movement'],
    description: 'Moving from one street zone to another street zone costs no extra Action when only Walkers are in the destination.' },
  { id: 'cover-of-night', title: 'Cover of Night', weights: [2, 4, 4], tags: ['light'], excludes: ['light'],
    description: 'Building zones are dark. Survivors cannot Search a building zone unless a Survivor in it holds a Flashlight, or a window zone next to it is clear.' },
  { id: 'lights-on', title: 'Lights On', weights: [4, 3, 2], tags: ['light'], excludes: ['light'],
    description: 'Every building zone counts as lit for Searching and for line of sight.' },
  { id: 'safe-room', title: 'Safe Room', weights: [4, 3, 1], tags: ['start'],
    description: 'Zombies cannot enter the Survivor Starting Zone for the first 3 Rounds.' },
  { id: 'hold-the-door', title: 'Barricade', weights: [2, 4, 4], tags: ['doors'], needs: { doors: true }, excludes: ['doors'],
    description: 'A Survivor next to a closed door (building entrances count) can spend one Action to jam it. Zombies need a full Zombie Phase to break through a jammed door.' },
  { id: 'roadblock', title: 'Roadblock', weights: [3, 4, 4], tags: ['cars', 'car-block'], needs: { cars: true }, excludes: ['car-drive', 'car-search', 'pimp'],
    description: 'Parked cars block the street: Zombies treat them as walls, and Survivors may climb over one for 1 extra Movement point.' },
  { id: 'car-search', title: 'Glove Compartment', weights: [4, 4, 2], tags: ['cars', 'search', 'car-search'], needs: { cars: true }, excludes: ['car-block', 'car-drive', 'pimp'],
    description: 'A Survivor may Search a car once during the mission, as though it were in a building zone.' },
  { id: 'car-noise', title: 'Screaming Alarm', weights: [1, 3, 5], tags: ['cars', 'noise'], needs: { cars: true }, excludes: ['noise'],
    description: 'The first time a Survivor enters a car zone, its alarm goes off: place a Noise token there.' },
  { id: 'car-drive', title: 'Hot-Wired', weights: [3, 4, 2], tags: ['cars', 'car-drive'], needs: { cars: true }, excludes: ['car-block', 'car-search'],
    description: 'The Police Car can be driven. When a Survivor Searches it, draw cards until a weapon card is drawn and discard the others. An Aaahh!! card still triggers a Walker as usual and interrupts the Search.' },
  { id: 'car-keys', title: 'Where Are the Keys?', weights: [1, 4, 4], tags: ['cars', 'car-drive'], needs: { cars: true, nonRedColor: true }, excludes: ['car-block', 'car-search', 'fixed-tokens'],
    description: 'The Police Car can only be driven by the Survivor who holds a {color} Objective, and only after that Survivor has entered it. Searching it works as usual.' },
  { id: 'pimp-search', title: 'Pimpweapon in the Trunk', weights: [4, 4, 2], tags: ['cars', 'pimp'], needs: { pimpCar: true }, excludes: ['car-block', 'car-search'],
    description: 'The Pimpmobile cannot be driven. The first Survivor to Search it takes a Pimpweapon instead of drawing Equipment cards; later Searches find nothing.' },
  { id: 'open-wide', title: 'Left Wide Open', weights: [4, 3, 2], tags: ['doors', 'open-doors'], needs: { doors: true, openDoors: true }, excludes: ['doors'],
    description: 'The building doors that start open (marked with an open-door token) stay open: they cannot be closed or jammed. Closed doors follow the normal rules.' },
  { id: 'forced-entry', title: 'Broken In', weights: [0, 3, 5], tags: ['doors', 'open-doors', 'setup'], needs: { doors: true, openDoors: true }, excludes: ['doors'],
    description: 'Before the first Round, add one Walker in every zone that holds an open-door token. Someone, or something, got there first.' },
  { id: 'decoy-lure', title: 'Radio Bait', weights: [4, 3, 1], tags: ['noise', 'noise-token'], needs: { special: true }, excludes: ['noise'],
    delta: () => ({ noise: 1 }),
    description: 'A Noise token starts in the marked zone: a radio someone left on. Zombies are drawn to it first. Remove it at the end of Round 3.' },
  { id: 'alarm-blare', title: 'Blaring Alarm', weights: [1, 3, 5], tags: ['noise', 'noise-token'], needs: { special: true }, excludes: ['noise'],
    delta: () => ({ noise: 1 }),
    description: 'A Noise token starts in the marked zone and cannot be removed by the usual means. A Survivor in its zone may spend 2 Actions to switch it off.' },
  { id: 'sewer-hatch', title: 'Hatch to the Sewers', weights: [3, 3, 3], tags: ['movement', 'trapdoor'], needs: { special: true, pariz: true },
    delta: () => ({ trapdoors: 1 }),
    description: 'A Survivor in the Trapdoor zone may spend 1 Action to drop through it and reappear in the Survivor Starting Zone. Each Survivor may do this once.' },
  { id: 'dig-deeper', title: 'Dig Deeper', weights: [3, 4, 3], tags: ['search', 'exploration'], needs: { special: true, pariz: true },
    delta: () => ({ explorations: 1 }),
    description: 'A Survivor in the Exploration token zone may spend 1 Action to explore it: remove the token, draw two Equipment cards and keep one.' },
  { id: 'early-visitor', title: 'Early Visitor', weights: [0, 2, 6], tags: ['boss', 'abomination'], needs: { abominations: true }, excludes: ['boss'],
    delta: () => ({ abominations: 1 }),
    description: 'An Abomination starts on the map, in the zone of the Abomination token. It acts as usual from the first Zombie Phase.' },
  { id: 'surprise-guest', title: 'Surprise Guest', weights: [0, 2, 5], tags: ['boss', 'exit', 'abomination', 'abom-surprise'], needs: { abominations: true, exit: true }, excludes: ['boss', 'exit'],
    description: 'When the first Survivor reaches the Exit zone, an Abomination appears in the Spawn zone closest to it.' },
  { id: 'exit-guarded', title: 'Waiting Party', weights: [1, 4, 6], tags: ['exit'], needs: { exit: true }, excludes: ['exit'],
    description: 'When the first Survivor reaches the Exit zone, spawn two Walkers in it.' },
  { id: 'exit-locked', title: 'Locked Gate', weights: [2, 4, 4], tags: ['exit'], needs: { exit: true, color: true }, excludes: ['exit', 'fixed-tokens'],
    description: 'The Exit stays blocked until at least one {color} Objective has been taken.' },
  { id: 'exit-easy', title: 'Clear Path', weights: [4, 3, 1], tags: ['exit'], needs: { exit: true }, excludes: ['exit'],
    description: 'Survivors in the Exit zone may escape even with Zombies there, as long as the escaping Survivor has no Wounds.' },
  { id: 'wound-tax', title: 'No Time to Rest', weights: [1, 3, 5], tags: ['wounds'], excludes: ['wounds'],
    description: 'A Survivor who gains a Wound immediately makes Noise in their zone.' },
  { id: 'mend-up', title: 'First Aid', weights: [4, 3, 1], tags: ['wounds'], excludes: ['wounds'],
    description: 'Once per mission, a Survivor may discard an Equipment card to remove a Wound from a Survivor in the same zone.' },
  { id: 'adrenaline-surge', title: 'Surge of Courage', weights: [3, 3, 2], tags: ['reward'], excludes: ['reward'],
    description: 'Each Survivor who kills their first Zombie of the mission gains 3 extra Adrenaline Points.' },
  { id: 'sprint', title: 'Sprinter', weights: [3, 3, 3], tags: ['movement'],
    description: 'Once per Round, one Survivor of the active player\'s choice may Run for free as their first Action.' },
  { id: 'smell-of-blood', title: 'Smell of Blood', weights: [0, 3, 5], tags: ['noise'], excludes: ['noise'],
    description: 'A Survivor with a Wound counts as making Noise at the end of their Turn.' },
  { id: 'scavengers', title: 'Rival Scavengers', weights: [2, 4, 4], tags: ['search'],
    description: 'The first time each building zone is searched, roll a die. On a 1, resolve a Zombie card there instead of drawing Equipment.' },
  { id: 'last-chance', title: 'Last Chance', weights: [2, 3, 4], tags: ['timed'], excludes: ['timed'],
    description: 'Once per mission, the group may reroll any single die roll made by a Survivor.' },
  { id: 'spawn-budget', title: 'Endless Tide', weights: [0, 3, 5], tags: ['spawn', 'budget'], needs: { spawns: 2 }, excludes: ['spawn', 'seal'],
    description: 'The board always keeps the number of Spawn zones it started with. A Survivor in a Spawn zone with no Zombie may spend 2 Actions to remove its Spawn token, but at the end of that Zombie Phase a new Red Spawn token is placed on the board-edge street zone farthest from every Survivor.' },
  { id: 'no-spawn-near-start', title: 'Quiet Quarters', weights: [4, 3, 2], tags: ['start', 'spawn-ban'], excludes: ['start'],
    description: 'Effects other than Spawn zones, such as trapped crates, alarms or rule-based reinforcements, never add a Zombie to the Survivor Starting Zone or to the zones next to it. Zombies can still walk in.' },
  { id: 'steady-hands', title: 'Steady Hands', weights: [3, 3, 2], tags: ['combat'],
    description: 'Ranged attacks never hit another Survivor in the target zone (disable the usual friendly fire).' },
];

// ---- Names and intros --------------------------------------------------

const CAMPAIGN_WORDS_A = ['Dead', 'Last', 'Outbreak', 'Ashes', 'Grey', 'Hollow', 'Red', 'Broken', 'Silent', 'Rotten'];
const CAMPAIGN_WORDS_B = ['Season', 'Winter', 'Road', 'City', 'Summer', 'Days', 'Quarter', 'Run', 'Harvest', 'Hours'];
export function buildCampaignTitle(rng: Rng): string {
  return `${rng.pick(CAMPAIGN_WORDS_A)} ${rng.pick(CAMPAIGN_WORDS_B)}`;
}

export const INTRO_OPENERS = [
  'The sirens stopped days ago, and the city has been quiet in all the wrong ways.',
  'Rain washes the ash off the streets, but not the smell.',
  'The group has been holed up long enough to count every can in the pantry.',
  'Dawn finds the survivors where the night left them: low on ammo and lower on options.',
  'Nobody remembers who locked the gates first, only that nothing is behind them anymore.',
  'A flickering radio is the only proof anyone else is still out there.',
  'The last safehouse is gone, and so is the plan that came with it.',
  'It started with a single scream two blocks over; now it is the only sound for miles.',
  'Smoke has hung over the rooftops since yesterday, and the wind refuses to carry it away.',
  'Somebody chalked an arrow on the wall at the end of the street. Nobody admits to drawing it.',
  'The water ran brown this morning, then stopped altogether.',
  'Every window on this block is boarded, except the one that matters.',
  'The group wakes to scratching at the shutters and the memory of a very short night.',
  'There is frost on the abandoned cars, and the first tracks in it are not human.',
  'Supplies were supposed to last until spring. Spring is a long way off.',
  'A dog barked somewhere around noon. By dusk, the whole neighborhood was awake.',
  'The streetlights flicker on for the first time in weeks, which is exactly what worries everyone.',
  'Three days of silence, and then a gunshot that nobody in the group fired.',
  'The map in the glovebox has more crossed-out streets than open ones.',
  'It is the kind of morning that smells like a closed-up kitchen and old pennies.',
  'The group argues in whispers about the one thing nobody wants to say out loud: it is time to move.',
  'Another night survived, another notch on the wall, and not a single tin of food left.',
  'A church bell rang once in the night. It has not rung since.',
  'The horde thinned out overnight, and that is somehow worse.',
];
export const INTRO_SITUATIONS = [
  'What the group needs is only a few streets away, but so does half the neighborhood.',
  'There is a window of opportunity, and it is closing with every hour of daylight.',
  'Someone has been here recently, and they were not careful about closing doors.',
  'The only route through runs along the main road, which is exactly where the dead gather.',
  'Everything the group needs is in reach, if they can stay quiet long enough to take it.',
  'The map says the way is clear. The map is old.',
  'The block looks empty, which proves nothing: the dead are patient and the survivors are not.',
  'A trail of fresh footprints leads in, and none lead out.',
  'The place has been picked over twice already, but never by anyone who knew where to look.',
  'Half the doors on the street hang open. The other half are worse.',
  'Nothing moves in the street, and nothing moving is the most dangerous thing there is.',
  'Whoever lived here left in a hurry, and left the good stuff behind.',
  'From the roof, the whole block is visible, and so is everything shuffling through it.',
  'The shortcut is quicker, quieter, and exactly where the horde has been drifting.',
  'It is the last untouched corner of the neighborhood, and others have noticed.',
  'The survivors have a plan with exactly one step that cannot go wrong.',
  'The place is closer than it looks, and so is everything standing between it and the group.',
  'A shutter bangs somewhere in the wind, marking time, drawing attention.',
];
export const INTRO_STAKES = [
  'Get in, get what matters, and be gone before the street notices.',
  'There is no second attempt. Move together, or not at all.',
  'If the plan works, tonight will be easier. If not, there will not be a tonight.',
  'Make every shot count, and keep a hand free for the door.',
  'Stay loud and you will not leave. Stay quiet and you might.',
  'Every Survivor in the group is counting on the others to make it out.',
  'Nobody is a hero today; the goal is to be a survivor tomorrow.',
  'Take what is needed, leave what is not, and never be the last one through a door.',
  'Quiet feet, steady hands, and no one wanders off alone.',
  'The dead have all the time in the world. The group has until the light fails.',
  'Trust the person next to you, because the street certainly will not.',
  'One mistake draws a crowd. Two mistakes draw the whole district.',
  'Go fast, go together, and go home.',
  'It will be over soon, one way or the other.',
  'Do not count on luck. Count your Actions.',
  'Whatever happens next, the group stays together.',
];
export const INTRO_EXTRAS: Record<string, string[]> = {
  key: [
    'A single key is all that stands between the group and a safer place.',
    'Somewhere in this mess hangs a ring of keys, and every lock in the block is waiting for it.',
    'The way forward is locked, and the key is anywhere but where it should be.',
  ],
  crate: [
    'Somebody stashed a crate here before the lights went out; whatever is in it may decide the winter.',
    'Stenciled crates sit in the dark, untouched. Somebody wanted them found by the right people.',
    'A stash like this does not stay unclaimed for long, and the group is not the only party that knows.',
  ],
  spawn: [
    'Something keeps feeding the horde from one of the side streets, and it needs to stop.',
    'The dead keep arriving from the same direction, as if the street itself were producing them.',
    'Cut off the flow at its source, or this district will never be quiet.',
  ],
  timed: [
    'The window is short: whatever is going to happen here, happens at dusk.',
    'The clock is running, and the group did not get to set it.',
    'There is a deadline, and it is not negotiable.',
  ],
  rescue: [
    'A voice answered the radio. Somebody is still alive in there.',
    'Faint knocking from behind a barricade means the call for help was real.',
    'Someone is trapped nearby and has been signalling with a mirror since morning.',
  ],
  barricade: [
    'The building is sturdy enough; its doors are the weak point, and the night is long.',
    'Boards, nails and a lot of nerve are all it takes to make a house into a fort.',
  ],
  seal: [
    'The dead will keep coming until somebody shuts every one of the doors they come through.',
    'This district has more than one hole in its walls, and the group means to plug each of them.',
  ],
  stash: [
    'Somebody hid a hoard here, and somebody else needs to be able to find it later.',
    'Every scrap has to travel from one hiding place to another before the street notices.',
  ],
  radio: [
    'The radio crackles with a rescue frequency, if only it could be powered long enough to answer.',
    'A broadcast keeps repeating a grid reference, and every survivor in range has heard it.',
    'Static, then a voice, then static again: somewhere out there, a transmitter still works.',
  ],
  carry: [
    'Whatever the group takes out of here has to be carried by hand, and it is heavy.',
    'There is no cart, no car, and no time: only backs and arms.',
    'The load is awkward, fragile, and absolutely necessary.',
  ],
  fire: [
    'Fire has a way of cleaning things, if the group can start one and stay out of the way.',
    'A clean blaze would end a lot of problems, provided someone can carry the fuel there.',
  ],
  power: [
    'If the power comes back, even for an hour, everything changes.',
    'The fuse boxes are intact; what they are missing is simply everything inside.',
  ],
  kill: [
    'The numbers are stacking up on the street, and only a counted retreat will thin them.',
    'Clearing a block takes bullets and nerve, and the group has only so much of each.',
  ],
  boss: [
    'Something very large has been seen moving between the buildings, and it does not seem hungry. It seems patient.',
    'The ground shakes every few minutes, and the dead part to make way for it.',
  ],
  exit: [
    'There is a way out on the far side, and everyone in the group knows exactly where.',
    'The exit is in sight, and so is the line of dead standing between it and the survivors.',
  ],
};

/** Every intro sentence, for rebuilding the used-sentence set from existing descriptions. */
export const ALL_INTRO_SENTENCES: string[] = [...INTRO_OPENERS, ...INTRO_SITUATIONS, ...INTRO_STAKES, ...Object.values(INTRO_EXTRAS).flat()];

/** Two to three sentence intro, flavored by the tags of the chosen objectives. Sentences already used in the campaign (`used`) are avoided. */
export function buildIntro(rng: Rng, tags: string[], used?: Set<string>): string {
  const extras = tags.flatMap((t) => INTRO_EXTRAS[t] ?? []).filter((x) => !used?.has(x));
  const parts = [pickFresh(rng, INTRO_OPENERS, used)];
  parts.push(extras.length > 0 && rng.chance(0.7) ? pickFresh(rng, extras, used) : pickFresh(rng, INTRO_SITUATIONS, used));
  if (rng.chance(0.75)) parts.push(pickFresh(rng, INTRO_STAKES, used));
  return parts.join(' ');
}

/** Fill {placeholders} in a template string. */
export function fillTemplate(text: string, p: TemplateParams): string {
  return text
    .replace(/\{color2\}/g, (p.color2 ?? 'blue').toLowerCase())
    .replace(/\{color\}/g, (p.color ?? 'red').toLowerCase())
    .replace(/\{n\}/g, String(p.n))
    .replace(/\{k\}/g, String(p.k))
    .replace(/\{r\}/g, String(p.r))
    .replace(/\{half\}/g, String(p.half))
    .replace(/\{s\}/g, String(p.s));
}

/** Merge a delta into a plan (mutates and returns `plan`). */
export function applyDelta(plan: TokenPlan, delta: PlanDelta | undefined): TokenPlan {
  if (!delta) return plan;
  if (delta.spawns) {
    const colors = plan.spawnColors ?? [];
    // Pad the colored list with Red for existing spawns so new colors line up.
    while (colors.length < plan.spawns) colors.push('Red');
    plan.spawns += delta.spawns;
    for (let i = 0; i < delta.spawns; i++) colors.push(delta.spawnColors?.[i] ?? 'Red');
    plan.spawnColors = colors;
  }
  if (delta.objectives) plan.objectives.push(...delta.objectives);
  if (delta.exit) plan.exit = true;
  if (delta.crates) plan.crates += delta.crates;
  if (delta.doorColors) plan.doorColors = [...(plan.doorColors ?? []), ...delta.doorColors];
  if (delta.cars) plan.cars += delta.cars;
  if (delta.noise) plan.noise = (plan.noise ?? 0) + delta.noise;
  if (delta.trapdoors) plan.trapdoors = (plan.trapdoors ?? 0) + delta.trapdoors;
  if (delta.explorations) plan.explorations = (plan.explorations ?? 0) + delta.explorations;
  if (delta.abominations) plan.abominations = (plan.abominations ?? 0) + delta.abominations;
  return plan;
}

// ---- Campaign arc (recurring names and places; wording in campaignArc.ts) ----------------

/** The radio voice / ally who sends the group from job to job. */
export const ARC_CONTACTS = ['Marta', 'Old Joe', 'Dr. Pell', 'Sergeant Okoye', 'Little Ben', 'Mama Ruiz', 'Captain Vega', 'Nina', 'Father Dunn', 'Kasper'];
/** The group's base, the thing the whole campaign is for. */
export const ARC_HAVENS = ['the Granary', 'Harbor 9', 'the Observatory', "Saint Agnes' Hospital", 'the Salt Works', 'the Reservoir', 'Hollis School', 'the Drive-In', 'the Lighthouse'];
/** What the horde is called around the campfire. */
export const ARC_HORDES = ['the Choir', 'the Slow Tide', 'the Grey Wave', 'the Hungry Quarter', 'the Long March'];
/** What the group is working toward. */
export const ARC_GOALS = ['a winter without hunger', 'a working generator', 'a way across the river', 'a truck that starts', 'one night of sleep behind a locked door', 'a safe road out of the city'];

/** How the previous mission ended, by its difficulty. */
export const ARC_OUTCOMES: Record<Difficulty, string[]> = {
  easy: [
    'where nobody got so much as a scratch',
    'which went smoother than anyone dared hope',
    'where the worst injury was a stubbed toe',
    'and the group was back before the tea went cold',
    'which turned out to be almost pleasant',
    'where luck, for once, picked the right side',
  ],
  medium: [
    'where everyone made it out, tired but whole',
    'which gave the group what it needed and not much more',
    'and the cost was counted in bullets, not people',
    'which was messy, loud, and good enough',
    'and the survivors came home with sore feet and full packs',
    'where it went mostly to plan, which is as good as it gets',
  ],
  hard: [
    'which cost the group dearly',
    'and it was closer than anyone admits',
    'and nobody has stopped shaking yet',
    'where every victory was paid for twice',
    'which nobody wants to talk about over dinner',
    'and the group is still picking glass out of its boots',
  ],
};
