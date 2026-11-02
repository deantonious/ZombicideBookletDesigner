import type { Rng } from './rng';

/**
 * Procedural mission titles (English like every generated text; original wording).
 *
 * A title is one of a dozen patterns ("The <Adj> <Place>", "<Place> of the <Suffix>", "No Way Through the <Place>",
 * "<Place>: <Phrase>", ...) filled from pools of places, adjectives, suffix words, time words, leading verbs and
 * short phrases. One `TitleState` is shared by every procedural mission of a campaign and enforces:
 *   - no content word is ever reused (every word except the `TITLE_FUNCTION_WORDS` such as "the", "of", "Job");
 *   - a pattern is not used twice until every pattern has been used, and never twice in a row;
 *   - no full title equals an earlier one or a `reserved` one (the curated library titles).
 * When a pool is exhausted (very long campaigns) the unique-word rule is dropped for that pick, never the others.
 * Place nouns follow the mission: expansions present on the map (Fort Hendrix barracks, Rio favela, PariZ catacombs,
 * Washington monuments) and the objectives' tags (an escape mission gets "Run for the ...", a fuel run a "Fuel Stop").
 */

/** Words that are structure, not flavour: they may repeat between titles of one campaign. */
export const TITLE_FUNCTION_WORDS = new Set([
  'the', 'of', 'at', 'to', 'for', 'from', 'in', 'on', 'and', 'a', 'an', 'no', 'out', 'way', 'through', 'before', 'nothing', 'left', 'falls', 'job', 'blues',
]);

export interface TitleContext {
  /** Tags of the chosen objectives (`collect`, `exit`, `crate`, `kill`, ...). */
  tags: string[];
  /** Expansion id of every tile on the map (`base`, `fh`, `rio`, ...; repeats count as weight). */
  tileExpansions: string[];
}

export interface TitleState {
  /** Lowercase content words used so far. */
  words: Set<string>;
  /** Pattern ids in the order they were used. */
  patterns: string[];
  /** Pattern ids the next title must not use (neighbours of a rerolled slot). */
  avoid: Set<string>;
  /** Lowercase full titles used or reserved. */
  titles: Set<string>;
  /** Intro / bridge sentences already used (see `pickFresh`). */
  sentences: Set<string>;
}

export function newTitleState(reservedTitles: Iterable<string> = []): TitleState {
  return { words: new Set(), patterns: [], avoid: new Set(), titles: new Set([...reservedTitles].map((t) => t.toLowerCase())), sentences: new Set() };
}

// ---- Pools ------------------------------------------------------------------------------------------------------------

export const TITLE_NOUNS = [
  'Crossroads', 'Alley', 'Pharmacy', 'Rooftops', 'Boulevard', 'Checkpoint', 'Diner', 'Garage', 'Depot', 'Station',
  'Market', 'Overpass', 'Shelter', 'Block', 'Clinic', 'Warehouse', 'Plaza', 'Backstreet', 'Corner', 'District',
  'Laundromat', 'Bakery', 'Butcher Shop', 'Pawn Shop', 'Bus Terminal', 'Loading Dock', 'Fire Escape', 'Courtyard', 'Cinema', 'Arcade',
  'Playground', 'Schoolyard', 'Gymnasium', 'Library', 'Chapel', 'Cemetery Gate', 'Hardware Store', 'Tenement', 'Stairwell', 'Basement',
  'Attic', 'Rail Yard', 'Trailer Park', 'Scrapyard', 'Subway Entrance', 'Tram Yard', 'Bridgehead', 'Underpass', 'Tunnel Mouth', 'Radio Mast',
  'Newsstand', 'Barbershop', 'Motel', 'Truck Stop', 'Pier', 'Boathouse', 'Cannery', 'Orchard', 'Greenhouse', 'Slaughterhouse',
  'Foundry', 'Mill', 'Brewery', 'Dairy', 'Hospital Wing', 'Morgue', 'Funeral Home', 'Lobby', 'Firehouse', 'Post Office',
  'Town Hall', 'Bank Vault', 'Jewelry Row', 'Pet Shop', 'Toy Store', 'Furniture Outlet', 'Dealership', 'Car Wash', 'Carport', 'Promenade',
  'Esplanade', 'Lane', 'Avenue', 'Terrace', 'Cloister', 'Sidewalk', 'Bus Shelter', 'Water Tower', 'Fuel Stop', 'Transformer Yard',
  'Salvage Yard', 'Ferry Landing', 'Riverfront', 'Lookout', 'Bell Tower', 'Dormitory', 'Cafeteria', 'Storeroom', 'Ticket Hall', 'Power Plant',
  'Supermarket', 'Mini Mart', 'Tailor Shop', 'Parking Deck', 'Sports Bar', 'Skate Park', 'Church Hall', 'Ice Rink', 'Flea Market', 'Cul de Sac',
];

/** Places that suit one expansion's tiles (keyed by `tileExpansion()` id). */
export const THEMED_NOUNS: Record<string, string[]> = {
  fh: [
    'Barracks', 'Motor Pool', 'Armory', 'Mess Hall', 'Guardhouse', 'Airstrip', 'Hangar', 'Watchtower', 'Parade Ground', 'Bunker',
    'Fence Line', 'Quartermaster', 'Command Tent', 'Officer Row', 'Firing Range', 'Sally Port', 'Helipad', 'Radar Dome',
  ],
  rio: [
    'Favela', 'Boardwalk', 'Beach Road', 'Carnival Lot', 'Hillside Steps', 'Samba Hall', 'Fish Stall', 'Rooftop Terrace', 'Shanty Row', 'Kiosk',
    'Seafront', 'Tin Roofs', 'Soccer Pitch', 'Cable Car Stop', 'Lagoon Road', 'Church Steps', 'Capoeira Ring', 'Sunset Bar',
  ],
  pariz: [
    'Catacombs', 'Metro Exit', 'Bistro', 'Sidewalk Cafe', 'Cabaret', 'Gallery', 'Quay', 'Bookstall', 'Flower Cart', 'Cobbled Row',
    'Passage', 'Conservatory', 'Mansard Roofs', 'Patisserie', 'Grand Staircase', 'Salon', 'Crypt', 'Ossuary', 'Riverbank', 'Atelier', 'Footbridge',
  ],
  zc: [
    'Rotunda', 'Monument Lawn', 'Press Room', 'Senate Steps', 'Motorcade', 'Embassy Row', 'Memorial Pool', 'Briefing Room', 'Reflecting Pool',
    'Statue Garden', 'Portico', 'Archive Hall', 'Cloakroom', 'Gatehouse',
  ],
};

/** Extra places that only appear when the objectives point at them (weighted up, never required). */
export const TAGGED_NOUNS: Record<string, string[]> = {
  fuel: ['Fuel Stop', 'Truck Stop', 'Garage', 'Salvage Yard'],
  radio: ['Radio Mast', 'Newsstand', 'Lookout', 'Bell Tower'],
  rescue: ['Shelter', 'Chapel', 'Hospital Wing', 'Dormitory', 'Church Hall'],
  power: ['Foundry', 'Power Plant', 'Transformer Yard', 'Mill'],
  fire: ['Cannery', 'Slaughterhouse', 'Brewery', 'Greenhouse'],
  crate: ['Warehouse', 'Loading Dock', 'Storeroom', 'Depot'],
  exit: ['Overpass', 'Bridgehead', 'Underpass', 'Ferry Landing', 'Checkpoint'],
  key: ['Bank Vault', 'Town Hall', 'Post Office'],
  hold: ['Bell Tower', 'Lookout', 'Courtyard', 'Cloister'],
};

export const TITLE_ADJECTIVES = [
  'Last', 'Silent', 'Broken', 'Rusted', 'Burning', 'Hollow', 'Frozen', 'Crimson', 'Lonely', 'Rotting',
  'Shattered', 'Final', 'Quiet', 'Bitter', 'Grey', 'Savage', 'Abandoned', 'Boarded', 'Cracked', 'Crooked',
  'Dusty', 'Empty', 'Faded', 'Flooded', 'Gutted', 'Haunted', 'Iron', 'Jagged', 'Leaking', 'Mouldering',
  'Neon', 'Ominous', 'Overrun', 'Pale', 'Rancid', 'Ragged', 'Rotten', 'Scorched', 'Sagging', 'Sunken',
  'Smouldering', 'Tangled', 'Tattered', 'Twisted', 'Unlit', 'Vacant', 'Wailing', 'Wasted', 'Weeping', 'Whispering',
  'Withered', 'Bleak', 'Barren', 'Blighted', 'Brittle', 'Choked', 'Clouded', 'Cold', 'Crumbling', 'Dim',
  'Desolate', 'Feral', 'Gaunt', 'Gilded', 'Hushed', 'Ashen', 'Sallow', 'Sour', 'Splintered', 'Stagnant',
  'Stranded', 'Sullen', 'Tainted', 'Trampled', 'Wretched', 'Rickety', 'Blackened', 'Forgotten', 'Sealed', 'Smoky',
];

/** "<Place> of the <Suffix>". */
export const TITLE_SUFFIXES = [
  'Dead', 'Damned', 'Hungry', 'Lost', 'Forsaken', 'Restless', 'Faithless', 'Fallen', 'Wandering', 'Unburied',
  'Wicked', 'Unwelcome', 'Sleepless', 'Shuffling', 'Nameless', 'Drowned', 'Hopeless', 'Famished', 'Departed',
];

/** "<Place> at <Time>". */
export const TITLE_TIMES = [
  'Dawn', 'Dusk', 'Midnight', 'First Light', 'Closing Time', 'Sundown', 'Noon', 'Twilight', 'Daybreak', 'Nightfall',
  'Curfew', 'Rush Hour', 'Moonrise', 'Blackout', 'Sunrise',
];

interface Verb {
  text: string;
  /** Objective tags this opener suits; empty = fits anything. */
  themes: string[];
}
const VERBS: Verb[] = [
  // escape
  { text: 'Run for the', themes: ['exit'] }, { text: 'Escape from the', themes: ['exit'] }, { text: 'Flee the', themes: ['exit'] },
  { text: 'Break Out of the', themes: ['exit'] }, { text: 'Slip Out of the', themes: ['exit'] }, { text: 'Race to the', themes: ['exit'] },
  { text: 'Bolt from the', themes: ['exit'] }, { text: 'Make for the', themes: ['exit'] },
  // loot
  { text: 'Raid the', themes: ['collect', 'crate', 'search', 'fuel'] }, { text: 'Loot the', themes: ['collect', 'crate', 'search'] },
  { text: 'Strip the', themes: ['collect', 'crate', 'search', 'power'] }, { text: 'Scavenge the', themes: ['collect', 'search', 'fuel'] },
  { text: 'Ransack the', themes: ['collect', 'crate', 'search'] }, { text: 'Pillage the', themes: ['collect', 'crate'] },
  { text: 'Empty the', themes: ['collect', 'crate', 'carry'] }, { text: 'Haul from the', themes: ['carry', 'collect'] },
  // clear / kill
  { text: 'Clear the', themes: ['clear', 'kill', 'spawn'] }, { text: 'Purge the', themes: ['clear', 'kill', 'spawn'] },
  { text: 'Burn the', themes: ['fire', 'kill', 'spawn'] }, { text: 'Storm the', themes: ['clear', 'kill', 'boss', 'spawn'] },
  { text: 'Sweep the', themes: ['clear', 'kill'] }, { text: 'Torch the', themes: ['fire', 'spawn'] },
  { text: 'Hunt in the', themes: ['kill', 'boss'] }, { text: 'Cleanse the', themes: ['clear', 'spawn'] },
  // hold
  { text: 'Defend the', themes: ['hold', 'timed'] }, { text: 'Hold the', themes: ['hold', 'timed'] }, { text: 'Barricade the', themes: ['hold', 'timed'] },
  { text: 'Guard the', themes: ['hold', 'crate'] }, { text: 'Fortify the', themes: ['hold', 'timed'] }, { text: 'Stand at the', themes: ['hold', 'timed'] },
  // rescue / radio / key
  { text: 'Reach the', themes: ['rescue'] }, { text: 'Answer from the', themes: ['rescue', 'radio'] }, { text: 'Call from the', themes: ['radio', 'rescue'] },
  { text: 'Dig Out the', themes: ['rescue'] }, { text: 'Tune In at the', themes: ['radio'] }, { text: 'Unlock the', themes: ['key'] },
  { text: 'Crack the', themes: ['key', 'crate'] }, { text: 'Find the Fuses in the', themes: ['power'] },
  // anything
  { text: 'Back to the', themes: [] }, { text: 'Cross the', themes: [] }, { text: 'Cut Through the', themes: [] }, { text: 'Return to the', themes: [] },
  { text: 'Down to the', themes: [] }, { text: 'Into the', themes: [] }, { text: 'Beyond the', themes: [] }, { text: 'Under the', themes: [] },
  { text: 'Past the', themes: [] }, { text: 'Along the', themes: [] }, { text: 'Wait Out the', themes: [] }, { text: 'Sneak Past the', themes: [] },
  { text: 'Dash Across the', themes: [] }, { text: 'Lie Low in the', themes: [] }, { text: 'Trouble at the', themes: [] }, { text: 'Gunfire at the', themes: [] },
];

interface Phrase {
  text: string;
  themes: string[];
}
const PHRASES: Phrase[] = [
  { text: 'No Second Chances', themes: [] }, { text: 'Keep Your Head Down', themes: [] }, { text: 'Count Your Bullets', themes: [] },
  { text: 'Borrowed Time', themes: [] }, { text: 'Salt and Ash', themes: [] }, { text: 'Fresh Tracks', themes: [] }, { text: 'Dry Powder', themes: [] },
  { text: 'Cold Coffee', themes: [] }, { text: 'Short Fuse', themes: [] }, { text: 'Hard Rain', themes: [] }, { text: 'Slow Burn', themes: [] },
  { text: 'Thin Ice', themes: [] }, { text: 'Bad Neighbors', themes: [] }, { text: 'Rotten Luck', themes: [] }, { text: 'Heavy Boots', themes: [] },
  { text: 'Wrong Turn', themes: [] }, { text: 'Light Footsteps', themes: [] }, { text: 'Open Season', themes: ['kill', 'clear'] }, { text: 'Headcount', themes: ['kill'] },
  { text: 'One Door Out', themes: ['exit'] }, { text: 'Gone by Morning', themes: ['exit'] }, { text: 'Do Not Look Back', themes: ['exit'] },
  { text: 'Take Everything', themes: ['collect', 'crate'] }, { text: 'Pockets Full', themes: ['collect', 'carry'] }, { text: 'Shop Till You Drop', themes: ['collect', 'search'] },
  { text: 'Dig In', themes: ['hold', 'timed'] }, { text: 'Long Night', themes: ['hold', 'timed'] }, { text: 'Somebody Answered', themes: ['rescue', 'radio'] },
  { text: 'Turn the Key', themes: ['key'] }, { text: 'Static and Hope', themes: ['radio'] }, { text: 'Lights Back On', themes: ['power'] },
  { text: 'Playing With Matches', themes: ['fire'] }, { text: 'Fill It Up', themes: ['fuel'] }, { text: 'Big Trouble', themes: ['boss'] },
  { text: 'Nest Egg', themes: ['spawn'] }, { text: 'Quiet Hands', themes: [] }, { text: 'Last Orders', themes: [] }, { text: 'Spare Parts', themes: [] },
];

// ---- Helpers ----------------------------------------------------------------------------------------------------------

const WORD_RE = /[A-Za-z]+(?:'[A-Za-z]+)?/g;

/** Lowercase content words of a title (an `M3 - ` prefix is ignored). */
export function contentWords(title: string): string[] {
  const t = title.replace(/^M\d+ - /, '');
  return (t.match(WORD_RE) ?? []).map((w) => w.toLowerCase()).filter((w) => !TITLE_FUNCTION_WORDS.has(w));
}

const ALL_NOUNS = [...TITLE_NOUNS, ...Object.values(THEMED_NOUNS).flat(), ...Object.values(TAGGED_NOUNS).flat()];
const NOUNS_BY_LENGTH = [...new Set(ALL_NOUNS)].sort((a, b) => b.length - a.length);

/** The place noun a generated title uses (`'Hollow Clinic'` -> `'Clinic'`, `'Run for the Favela'` -> `'Favela'`), if any. */
export function titleNounOf(name: string): string | undefined {
  return NOUNS_BY_LENGTH.find((n) => new RegExp(String.raw`\b${n}\b`).test(name));
}

interface Cand {
  text: string;
  w: number;
}

/** Weighted pick that prefers candidates whose content words are all still unused; the picked words are added to `taken`. */
function pickWord(rng: Rng, cands: Cand[], taken: Set<string>): string {
  const live = cands.filter((c) => c.w > 0);
  const fresh = live.filter((c) => contentWords(c.text).every((w) => !taken.has(w)));
  const list = fresh.length > 0 ? fresh : live;
  const c = rng.weighted(list, (x) => x.w);
  contentWords(c.text).forEach((w) => taken.add(w));
  return c.text;
}

/** Pick a string not yet in `used` (falls back to the whole list when all are used) and record it. */
export function pickFresh(rng: Rng, list: string[], used?: Set<string>): string {
  const fresh = used ? list.filter((x) => !used.has(x)) : list;
  const v = rng.pick(fresh.length > 0 ? fresh : list);
  used?.add(v);
  return v;
}

function nounCands(ctx: TitleContext): Cand[] {
  const out = new Map<string, number>();
  const add = (t: string, w: number) => out.set(t, Math.max(out.get(t) ?? 0, w));
  TITLE_NOUNS.forEach((n) => add(n, 1));
  const total = ctx.tileExpansions.length || 1;
  for (const [exp, list] of Object.entries(THEMED_NOUNS)) {
    const share = ctx.tileExpansions.filter((e) => e === exp).length / total;
    if (share > 0) list.forEach((n) => add(n, 1 + 5 * share));
  }
  for (const tag of ctx.tags) TAGGED_NOUNS[tag]?.forEach((n) => add(n, 5));
  return [...out].map(([text, w]) => ({ text, w }));
}

// ---- Patterns ---------------------------------------------------------------------------------------------------------

interface Gen {
  noun(): string;
  adj(): string;
  suffix(): string;
  time(): string;
  verb(): string;
  phrase(): string;
}

interface Pattern {
  id: string;
  /** Matches a title built by this pattern (used to rebuild the state from existing names). Checked in list order. */
  re: RegExp;
  /** Objective tags that make this pattern more likely. */
  themes: string[];
  build(g: Gen): string;
}

/** Place nouns that read as plurals (Before the Barracks Fall). */
const PLURAL_NOUNS = new Set(['Crossroads', 'Rooftops', 'Barracks', 'Catacombs', 'Tin Roofs', 'Mansard Roofs']);

const alt = (xs: string[]) => xs.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

const PATTERNS: Pattern[] = [
  { id: 'way-out', re: /^Way Out of the /, themes: ['exit'], build: (g) => `Way Out of the ${g.noun()}` },
  { id: 'no-way', re: /^No Way Through the /, themes: ['clear', 'hold', 'kill'], build: (g) => `No Way Through the ${g.noun()}` },
  { id: 'nothing-left', re: /^Nothing Left in the /, themes: ['collect', 'search', 'crate'], build: (g) => `Nothing Left in the ${g.noun()}` },
  { id: 'before-falls', re: /^Before the .+ Falls?$/, themes: ['hold', 'timed', 'kill'], build: (g) => { const n = g.noun(); return `Before the ${n} ${PLURAL_NOUNS.has(n) ? 'Fall' : 'Falls'}`; } },
  { id: 'blues', re: / Blues$/, themes: [], build: (g) => `${g.adj()} ${g.noun()} Blues` },
  { id: 'job', re: /^The .+ Job$/, themes: ['collect', 'crate', 'key', 'fuel', 'power'], build: (g) => `The ${g.noun()} Job` },
  { id: 'colon', re: /^[^:]+: /, themes: [], build: (g) => { const n = g.noun(); return `${n}: ${g.phrase()}`; } },
  { id: 'verb', re: new RegExp(`^(${alt(VERBS.map((v) => v.text))}) `), themes: [], build: (g) => { const v = g.verb(); return `${v} ${g.noun()}`; } },
  { id: 'at-time', re: new RegExp(` at (${alt(TITLE_TIMES)})$`), themes: ['timed'], build: (g) => { const n = g.noun(); return `${n} at ${g.time()}`; } },
  { id: 'of-the', re: new RegExp(` of the (${alt(TITLE_SUFFIXES)})$`), themes: [], build: (g) => { const n = g.noun(); return `${n} of the ${g.suffix()}`; } },
  { id: 'the-adj', re: /^The /, themes: [], build: (g) => { const a = g.adj(); return `The ${a} ${g.noun()}`; } },
  { id: 'adj', re: /./, themes: [], build: (g) => { const a = g.adj(); return `${a} ${g.noun()}`; } },
];

export function patternOf(name: string): string | undefined {
  const t = name.replace(/^M\d+ - /, '');
  return PATTERNS.find((p) => p.re.test(t))?.id;
}

/** Rebuild a state from the other missions of a campaign (used when one slot is rerolled). */
export function titleStateFrom(others: { name: string; description?: string }[], reservedTitles: Iterable<string> = [], knownSentences: string[] = []): TitleState {
  const s = newTitleState(reservedTitles);
  for (const m of others) {
    const t = m.name.replace(/^M\d+ - /, '');
    contentWords(t).forEach((w) => s.words.add(w));
    s.titles.add(t.toLowerCase());
    const p = patternOf(t);
    if (p) s.patterns.push(p);
    if (m.description) for (const x of knownSentences) if (m.description.includes(x)) s.sentences.add(x);
  }
  return s;
}

const roman = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * A random mission title. With a `state` (shared across one campaign) words and patterns are not reused and the state
 * is updated; without one the title is just drawn. `ctx` bends the pools toward the mission.
 */
export function buildTitle(rng: Rng, state?: TitleState, ctx: TitleContext = { tags: [], tileExpansions: [] }): string {
  const st = state ?? newTitleState();
  const nouns = nounCands(ctx);
  const verbs: Cand[] = VERBS.map((v) => ({ text: v.text, w: v.themes.length === 0 ? 1 : v.themes.some((t) => ctx.tags.includes(t)) ? 6 : 0 }));
  const phrases: Cand[] = PHRASES.map((p) => ({ text: p.text, w: p.themes.length === 0 ? 1 : p.themes.some((t) => ctx.tags.includes(t)) ? 5 : 0.15 }));
  const plain = (xs: string[]): Cand[] => xs.map((text) => ({ text, w: 1 }));

  // Least-used patterns first, never one of `avoid` or the previous title's pattern (unless nothing else is left).
  const count = (id: string) => st.patterns.filter((p) => p === id).length;
  const last = st.patterns[st.patterns.length - 1];
  const min = Math.min(...PATTERNS.map((p) => count(p.id)));
  let open = PATTERNS.filter((p) => count(p.id) === min && p.id !== last && !st.avoid.has(p.id));
  if (open.length === 0) open = PATTERNS.filter((p) => p.id !== last);

  let title = '';
  let used = PATTERNS[0];
  for (let tries = 0; tries < 30; tries++) {
    const p = rng.weighted(open, (x) => (x.themes.some((t) => ctx.tags.includes(t)) ? 4 : 1));
    const taken = new Set(st.words);
    const g: Gen = {
      noun: () => pickWord(rng, nouns, taken),
      adj: () => pickWord(rng, plain(TITLE_ADJECTIVES), taken),
      suffix: () => pickWord(rng, plain(TITLE_SUFFIXES), taken),
      time: () => pickWord(rng, plain(TITLE_TIMES), taken),
      verb: () => pickWord(rng, verbs, taken),
      phrase: () => pickWord(rng, phrases, taken),
    };
    title = p.build(g);
    used = p;
    if (!st.titles.has(title.toLowerCase())) break;
  }
  // Practically unreachable, but a duplicate full title is never allowed.
  for (let i = 0; st.titles.has(title.toLowerCase()); i++) title = `${title} ${roman[Math.min(i, roman.length - 1)]}${i >= roman.length ? i : ''}`;

  contentWords(title).forEach((w) => st.words.add(w));
  st.titles.add(title.toLowerCase());
  st.patterns.push(used.id);
  st.avoid = new Set();
  return title;
}
