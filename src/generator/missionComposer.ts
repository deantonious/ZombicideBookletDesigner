import { doorSpots } from './doorSpots';
import { tileExpansion } from '../data/assetManifest';
import { difficultyScore, exitDistanceZones, SCORE_TARGET, scoreFits } from './difficulty';
import { createMission, createObjective, createSpecialRule } from '../data/factories';
import type { Difficulty, ExtraMap, Mission, PlacedTile, PlacedToken } from '../data/types';
import {
  drawSplitCount,
  MAIN_MAP_LABEL,
  placeSplitTokens,
  splitMapMinutes,
  splitObjectiveText,
  splitRule,
} from './splitMaps';
import { generateMap, rectangleShape } from './mapGenerator';
import { shapesInRange, type BoardShape, type ShapeFamily } from './shapes';
import type { Rng } from './rng';
import {
  applyDelta,
  buildIntro,
  DIFFICULTY_INDEX,
  fillTemplate,
  OBJECTIVE_TEMPLATES,
  RULE_TEMPLATES,
  type ObjectiveTemplate,
  type RuleTemplate,
  type TemplateParams,
} from './templates';
import { BALANCE, bigBoardObjectiveBonus, bigBoardSpawnBonus, maxCarsFor, PLACEMENT_RULES } from './placementStats';
import { focusMultiplier } from './focus';
import { pickHouseRules } from './houseRules';
import { buildTitle, type TitleState } from './titles';
import { placeTokensDetailed, type TokenColor, type TokenPlan } from './tokenPlacer';

/** Typed error the UI can show when a mission cannot be generated. */
export class GeneratorError extends Error {
  readonly code: 'NOT_ENOUGH_TILES' | 'MAP_FAILED';
  constructor(code: 'NOT_ENOUGH_TILES' | 'MAP_FAILED', message: string) {
    super(message);
    this.name = 'GeneratorError';
    this.code = code;
  }
}

export interface ComposeOptions {
  difficulty: Difficulty;
  survivors: number;
  /** Desired play time in minutes; blended 50/50 with the size-based estimate. */
  durationTarget: number;
  /** Wizard time window: the estimate is clamped to [min, round(max * 1.1)]. */
  minMinutes?: number;
  maxMinutes?: number;
  /** Legacy rectangle size, used when `shape` is not given. */
  cols?: number;
  rows?: number;
  /** Board shape to fill (preferred over cols/rows). */
  shape?: BoardShape;
  /** Kind / size range used when falling back to other shapes. */
  shapeKind?: 'rectangular' | 'irregular' | 'any';
  shapeRange?: ShapeRange;
  /** Tile names the map may use (see eligibleProceduralTiles). */
  allowedTiles: string[];
  forceInclude?: string[];
  doors: boolean;
  cars: boolean;
  /** Some doors start open (needs `doors`). Off when omitted. */
  openDoors?: boolean;
  /** Pre-placed Abomination / surprise Abomination rules. Off when omitted. */
  abominations?: boolean;
  /** Noise tokens, and Trapdoor / Exploration tokens when a Pariz tile is in the pool. Off when omitted. */
  specialTokens?: boolean;
  /** Draws tried to get close to the difficulty's target score (default 6; 1 = no re-roll). */
  scoreAttempts?: number;
  /** Chance (0..1) that the mission is played on separate maps (WM30 style, a split group). Off (0) when omitted. */
  splitShare?: number;
  /** Total separate maps incl. the main one (2 or 3). Default 2. */
  splitMaps?: number;
  /** Theme tags (e.g. 'rescue', 'exit'): objective and rule templates carrying one are drawn `FOCUS_BOOST` times as often. Empty / omitted = no bias. */
  focus?: string[];
  /** Append 1-3 optional house rules (`houseRules.ts`) to the special rules. Off when omitted. */
  houseRules?: boolean;
  rng: Rng;
  /** Words, patterns and sentences already used in this campaign (mutated); see `titles.ts`. */
  titleState?: TitleState;
}

/** Largest count a single objective template may ask for on a big board. */
const MAX_OBJECTIVE_N = 7;
const ALL_COLORS: TokenColor[] = ['Red', 'Blue', 'Green'];
const round5 = (n: number) => Math.round(n / 5) * 5;

export interface ShapeRange {
  minCols: number;
  minRows: number;
  maxCols: number;
  maxRows: number;
}

/** Board bounding box in whole cells (half-cell offsets round up). */
export function tilesBoundingBox(tiles: { gridX: number; gridY: number }[]): { cols: number; rows: number } {
  return {
    cols: Math.max(...tiles.map((t) => Math.ceil(t.gridX))) + 1,
    rows: Math.max(...tiles.map((t) => Math.ceil(t.gridY))) + 1,
  };
}

const sameShape = (a: BoardShape, b: BoardShape) =>
  a.tileCount === b.tileCount && a.cells.every((c, i) => c.gridX === b.cells[i].gridX && c.gridY === b.cells[i].gridY);

/**
 * Generate a map. The requested shape is tried first; when it fails the
 * composer falls back to other shapes of the same range, then to smaller
 * shapes (same kind first, then any), and finally to 1x2 / 2x1. Never 1x1.
 * The mouth requirement is relaxed per shape before moving on.
 */
function buildMap(opts: ComposeOptions): { tiles: PlacedTile[]; shape: BoardShape } {
  const numbers = new Set(opts.allowedTiles.map((t) => t.replace(/[RV]$/, '')));
  if (numbers.size < 2) {
    throw new GeneratorError('NOT_ENOUGH_TILES', `Need at least 2 usable tiles for a procedural mission, have ${numbers.size}.`);
  }
  const rng = opts.rng;
  let primary = opts.shape;
  if (!primary) {
    let cols = Math.max(1, opts.cols ?? 2);
    const rows = Math.max(1, opts.rows ?? 2);
    if (cols * rows < 2) cols = 2;
    primary = rectangleShape(cols, rows);
  }
  const kind = opts.shapeKind ?? (opts.shape ? 'any' : 'rectangular');
  const range: ShapeRange = opts.shapeRange ?? { minCols: 1, minRows: 1, maxCols: primary.cols, maxRows: primary.rows };

  const order: BoardShape[] = [];
  const push = (list: BoardShape[], limit: number) => {
    let added = 0;
    for (const s of list) {
      if (added >= limit) break;
      if (s.tileCount < 2 || s.tileCount > numbers.size || order.some((o) => sameShape(o, s))) continue;
      order.push(s);
      added++;
    }
  };
  push([primary], 1);
  const sameRange = shapesInRange({ ...range, kind });
  push(rng.fork('alt').shuffle(sameRange), 3);
  // Smaller shapes, biggest first (random among equals), same kind then any.
  for (const k of kind === 'any' ? (['any'] as const) : ([kind, 'any'] as const)) {
    const smaller = shapesInRange({ minCols: 1, minRows: 1, maxCols: Math.max(range.maxCols, 2), maxRows: Math.max(range.maxRows, 2), kind: k })
      .filter((s) => s.tileCount < primary!.tileCount);
    const shuffled = rng.fork(`small-${k}`).shuffle(smaller);
    shuffled.sort((a, b) => b.tileCount - a.tileCount);
    push(shuffled, 4);
  }
  push([rectangleShape(2, 1), rectangleShape(1, 2)], 2);

  for (const [si, shape] of order.entries()) {
    const quick = si > 0 ? 6 : 16;
    for (const minMouths of shape.tileCount <= 2 ? [2, 1] : [3, 2]) {
      const forced = (opts.forceInclude ?? []).slice(0, shape.tileCount);
      for (const withForced of forced.length > 0 ? [true, false] : [false]) {
        const tiles = generateMap({
          shape,
          allowedTiles: opts.allowedTiles,
          forceInclude: withForced ? forced : [],
          minMouths,
          attempts: quick,
          rng: rng.fork(`map-${si}-${minMouths}-${withForced ? 'f' : 'b'}`),
        });
        if (tiles) return { tiles, shape };
      }
    }
  }
  throw new GeneratorError('MAP_FAILED', 'Could not build a valid map from the available tiles.');
}

/**
 * Boards of the separate maps (WM30 style): full boards built by the normal generator from tile numbers not used on any other
 * board, each within the wizard's size range and no bigger than the main map (at least half of it when possible). Returns fewer
 * maps (possibly none) when the tiles run out.
 */
function buildSplitMapTiles(opts: ComposeOptions, mainTiles: PlacedTile[], mainShape: BoardShape, wanted: number): PlacedTile[][] {
  const used = new Set(mainTiles.map((t) => t.tileName.replace(/[RV]$/, '')));
  const sr = opts.rng.fork('splitmaps');
  const range: ShapeRange = opts.shapeRange ?? { minCols: 1, minRows: 1, maxCols: mainShape.cols, maxRows: mainShape.rows };
  const kind = opts.shapeKind ?? 'any';
  const out: PlacedTile[][] = [];
  for (let i = 0; i < wanted; i++) {
    const free = opts.allowedTiles.filter((t) => !used.has(t.replace(/[RV]$/, '')));
    const numbers = new Set(free.map((t) => t.replace(/[RV]$/, ''))).size;
    if (numbers < 2) break;
    const fits = shapesInRange({ ...range, kind }).filter((s) => s.tileCount >= 2 && s.tileCount <= Math.min(mainShape.tileCount, numbers));
    const big = fits.filter((s) => s.tileCount >= Math.ceil(mainShape.tileCount / 2));
    const pool = big.length > 0 ? big : fits;
    const shape = pool.length > 0 ? sr.fork(`shape-${i}`).pick(pool) : rectangleShape(2, 1);
    try {
      const r = buildMap({ ...opts, allowedTiles: free, forceInclude: [], shape, shapeKind: kind, shapeRange: range, rng: sr.fork(`map-${i}`) });
      r.tiles.forEach((t) => used.add(t.tileName.replace(/[RV]$/, '')));
      out.push(r.tiles);
    } catch (e) {
      if (!(e instanceof GeneratorError)) throw e;
      break;
    }
  }
  return out;
}

function tagsOf(chosen: { tags: string[] }[]): Set<string> {
  return new Set(chosen.flatMap((c) => c.tags));
}

function pickObjectives(
  opts: ComposeOptions,
  plan: TokenPlan,
  rng: Rng,
  tileCount = 0,
): { texts: string[]; tags: string[]; ids: string[] } {
  const di = DIFFICULTY_INDEX[opts.difficulty];
  let total = opts.difficulty === 'easy' ? 2 : opts.difficulty === 'medium' ? rng.int(2, 3) : 3;
  // Group size (library: 2.4 objective lines for <= 4 survivors, 2.8 for 5+).
  const S = BALANCE.perSurvivor;
  if (opts.survivors >= 5 && opts.difficulty !== 'easy' && rng.fork('surv-more').chance(S.extraObjectiveProb)) total = Math.min(4, total + 1);
  else if (opts.survivors <= 2 && total === 3 && rng.fork('surv-less').chance(S.capObjectiveProb)) total = 2;
  const colors = rng.shuffle(ALL_COLORS);
  const chosen: { t: ObjectiveTemplate; p: TemplateParams }[] = [];
  // Big boards: extra objective tokens are added to the count of count-based coloured objectives (so "Take all {n}" stays true),
  // shared out over the chosen ones; capped so one template never asks for more than MAX_OBJECTIVE_N.
  let bonusLeft = bigBoardObjectiveBonus(tileCount);
  const scalable = (t: ObjectiveTemplate) => !!t.color && !!t.n && t.n[1] > t.n[0] && !t.tags.includes('spawn') && !t.fixedN;
  const params = (t: ObjectiveTemplate, color: TokenColor | null, remainingAdds = 1, color2: TokenColor | null = null): TemplateParams => {
    let n = t.n ? rng.int(t.n[0], t.n[1]) : 1;
    if (bonusLeft > 0 && scalable(t)) {
      const take = Math.min(bonusLeft, Math.max(0, MAX_OBJECTIVE_N - n), Math.ceil(bonusLeft / Math.max(1, remainingAdds)));
      n += take;
      bonusLeft -= take;
    }
    return {
      color,
      ...(color2 ? { color2 } : {}),
      n,
      k: Math.max(1, n - 1),
      r: t.rounds ? rng.int(t.rounds[0], t.rounds[1]) : 0,
      half: Math.max(1, Math.ceil(opts.survivors / 2)),
      s: opts.survivors,
    };
  };

  const ok = (t: ObjectiveTemplate, kind: 'main' | 'finale') => {
    if (t.kind !== kind || t.weights[di] <= 0) return false;
    if (t.minSurvivors && opts.survivors < t.minSurvivors) return false;
    if (t.color && colors.length < (t.colors ?? 1)) return false;
    // A spawn objective names ONE spawn colour: it must not be Red (Red is the generic spawn colour).
    if (t.tags.includes('spawn') && !colors.some((c) => c !== 'Red')) return false;
    if (chosen.some((c) => c.t.id === t.id)) return false;
    const have = tagsOf(chosen.map((c) => c.t));
    if (t.excludes?.some((x) => have.has(x))) return false;
    if (chosen.some((c) => c.t.excludes?.some((x) => t.tags.includes(x)))) return false;
    return true;
  };

  const add = (kind: 'main' | 'finale', remainingAdds = 1) => {
    let pool = OBJECTIVE_TEMPLATES.filter((t) => ok(t, kind));
    // Big board (bonus >= 2, i.e. 16+ tiles): the last main objective must be a scalable one when none was chosen yet, so the extra tokens have a home.
    if (kind === 'main' && remainingAdds === 1 && bonusLeft >= 2 && !chosen.some((c) => scalable(c.t))) {
      const scal = pool.filter(scalable);
      if (scal.length > 0) pool = scal;
    }
    if (pool.length === 0) return;
    const t = rng.weighted(pool, (x) => x.weights[di] * focusMultiplier(x.tags, opts.focus));
    let color: TokenColor | null = null;
    let color2: TokenColor | null = null;
    if (t.color) {
      const at = t.tags.includes('spawn') ? colors.findIndex((c) => c !== 'Red') : 0;
      color = colors.splice(at, 1)[0];
      if (t.colors === 2) color2 = colors.splice(0, 1)[0];
    }
    const p = params(t, color, remainingAdds, color2);
    chosen.push({ t, p });
    applyDelta(plan, t.delta?.(p));
  };

  for (let i = 0; i < total - 1; i++) add('main', total - 1 - i);
  add('finale');
  const texts = chosen.map((c) => fillTemplate(c.t.text, c.p));
  return { texts, tags: [...tagsOf(chosen.map((c) => c.t))], ids: chosen.map((c) => c.t.id) };
}

interface RuleCaps {
  special: boolean;
  pariz: boolean;
  abominations: boolean;
  /** The mission has extra maps: the Pariz sewer-hatch Trapdoor rule is left out. */
  extraMaps: boolean;
}

/** Token shortfalls that would leave a chosen rule or objective pointing at a missing token. */
const REQUIRED_SHORTFALLS = ['car', 'open door', 'noise', 'abomination', 'trapdoor', 'exploration', 'doors', 'exit'];

function pickRules(
  opts: ComposeOptions,
  plan: TokenPlan,
  objTags: string[],
  rng: Rng,
  caps: RuleCaps,
): { title: string; description: string; id: string; tags: string[] }[] {
  const di = DIFFICULTY_INDEX[opts.difficulty];
  const count = opts.difficulty === 'easy' ? rng.int(1, 2) : opts.difficulty === 'medium' ? 2 : rng.int(2, 3);
  const chosen: RuleTemplate[] = [];
  const have = new Set(objTags);
  const out: { title: string; description: string; id: string; tags: string[] }[] = [];

  for (let i = 0; i < count; i++) {
    const pool = RULE_TEMPLATES.filter((t) => {
      if (t.weights[di] <= 0 || chosen.includes(t)) return false;
      if (caps.extraMaps && t.id === 'sewer-hatch') return false;
      if (t.excludes?.some((x) => have.has(x))) return false;
      if (chosen.some((c) => c.excludes?.some((x) => t.tags.includes(x)))) return false;
      const n = t.needs;
      if (n?.openDoors && !(plan.openDoors && plan.openDoors > 0)) return false;
      if (n?.noOpenDoors && plan.openDoors && plan.openDoors > 0) return false;
      if (n?.pimpCar && plan.cars < 2) return false;
      if (n?.special && !caps.special) return false;
      if (n?.pariz && !caps.pariz) return false;
      if (n?.abominations && !caps.abominations) return false;
      if (n?.color && plan.objectives.length === 0) return false;
      if (n?.nonRedColor && !plan.objectives.some((o) => o.color !== 'Red')) return false;
      if (n?.crates && plan.crates === 0) return false;
      if (n?.cars && plan.cars === 0) return false;
      if (n?.doors && !plan.doors) return false;
      if (n?.exit && !plan.exit) return false;
      if (n?.spawns && plan.spawns < n.spawns) return false;
      const sc = t.delta?.({ color: null, n: 1, k: 1, r: 0, half: 1, s: 1 }).spawnColors;
      if (sc?.some((c) => c !== 'Red' && plan.spawnColors?.includes(c))) return false;
      return true;
    });
    if (pool.length === 0) break;
    const t = rng.weighted(pool, (x) => x.weights[di] * focusMultiplier(x.tags, opts.focus));
    chosen.push(t);
    t.tags.forEach((g) => have.add(g));
    const colorPool = t.needs?.nonRedColor ? plan.objectives.filter((o) => o.color !== 'Red') : plan.objectives;
    const color = colorPool.length > 0 ? rng.pick(colorPool).color : null;
    const p: TemplateParams = { color, n: 1, k: 1, r: 0, half: Math.max(1, Math.ceil(opts.survivors / 2)), s: opts.survivors };
    applyDelta(plan, t.delta?.(p));
    out.push({ title: t.title, description: fillTemplate(t.description, p), id: t.id, tags: t.tags });
  }
  return out;
}

/**
 * Build a complete procedural mission: a valid tile map, 2-3 compatible
 * objectives, 1-3 special rules weighted by difficulty, and placed tokens.
 * Throws `GeneratorError` only when fewer than 2 usable tile numbers exist
 * or no valid map can be built even at 1x2 / 2x1.
 */
export function composeProceduralMission(opts: ComposeOptions): Mission {
  return composeProceduralMissionDetailed(opts).mission;
}

/** Same as `composeProceduralMission`, also reporting the shape that was finally used and the difficulty score. */
export function composeProceduralMissionDetailed(opts: ComposeOptions): { mission: Mission; shape: { family: ShapeFamily; tileCount: number }; score: number } {
  const { rng } = opts;
  // Separate maps: own rng forks only (see splitMaps.ts), so a mission without them is unchanged. A group split over
  // separate maps needs at least one Survivor per map.
  const splitWanted = Math.min(drawSplitCount(rng, opts.splitShare ?? 0, opts.splitMaps ?? 2), Math.max(0, opts.survivors - 1));
  const built: { tiles: PlacedTile[]; shape: BoardShape } = buildMap(opts);
  const { tiles, shape } = built;
  const splitTiles = splitWanted > 0 ? buildSplitMapTiles(opts, tiles, shape, splitWanted) : [];
  const hasPariz = opts.allowedTiles.some((t) => tileExpansion(t) === 'pariz');
  // Door rules need doorways: exterior ones are closed by default (Open tokens and coloured key doors go there), interior
  // ones open by default (neutral Closed tokens go there). A map with only exterior doorways still has door rules, just
  // no neutral Closed tokens.
  const doorsPossible = opts.doors && doorSpots(tiles).length >= 2;

  interface Attempt {
    plan: TokenPlan;
    texts: string[];
    tags: string[];
    rules: { title: string; description: string; id: string; tags: string[] }[];
    tokens: PlacedToken[];
    score: number;
    valid: boolean;
    objectiveIds: string[];
  }

  /** One full draw of plan, objectives, rules and tokens on the (fixed) map. `safe` drops everything token-dependent. */
  const attempt = (r: Rng, safe: boolean): Attempt => {
    // Official boards: 1-4 coloured spawns (avg 2.3, flat in board size); difficulty shifts the mix modestly,
    // group size nudges it (BALANCE.perSurvivor: about 0.15 spawns per survivor away from 4).
    const spawnTable: [number, number][] =
      opts.difficulty === 'easy' ? [[1, 0.3], [2, 0.5], [3, 0.2]] : opts.difficulty === 'medium' ? [[1, 0.15], [2, 0.4], [3, 0.35], [4, 0.1]] : [[2, 0.3], [3, 0.4], [4, 0.3]];
    let baseSpawns = r.fork('spawn-count').weighted(spawnTable, (x) => x[1])[0];
    const S = BALANCE.perSurvivor;
    const shift = Math.max(-S.spawnShiftMax, Math.min(S.spawnShiftMax, S.spawnsPerSurvivor * (opts.survivors - 4)));
    if (shift !== 0) {
      const sr = r.fork('spawn-shift');
      const whole = Math.trunc(shift);
      const frac = Math.abs(shift - whole);
      baseSpawns = Math.max(1, Math.min(4, baseSpawns + whole + (sr.chance(frac) ? Math.sign(shift) : 0)));
    }
    // Big boards (> 9 tiles) get more spawns, in proportion to the board (placementStats BIG_BOARD); 0 up to 9 tiles.
    baseSpawns += bigBoardSpawnBonus(tiles.length);
    // Doors: only some missions have them (PLACEMENT_RULES.doors.missionWithDoorsProb), so a door rule only appears when doors are placed.
    const withDoors = doorsPossible && r.fork('doors').chance(PLACEMENT_RULES.doors.missionWithDoorsProb);
    const plan: TokenPlan = {
      spawns: baseSpawns,
      objectives: [],
      exit: false,
      crates: 0,
      cars: !safe && opts.cars && tiles.length >= BALANCE.cars.minTiles ? r.int(1, maxCarsFor(tiles.length)) : 0,
      doors: withDoors,
    };
    // Open doors (library: 12% of missions, ~4 each; a bit richer here so the feature shows up), more when the target is harder.
    if (!safe && withDoors && opts.openDoors) {
      const base = BALANCE.perDifficulty[opts.difficulty].target.openDoors;
      const or = r.fork('open-doors');
      if (or.chance(Math.min(0.6, base * 1.5))) plan.openDoors = or.chance(0.4) ? 2 : 1;
    }
    const caps: RuleCaps = { special: !safe && !!opts.specialTokens, pariz: hasPariz, abominations: !safe && !!opts.abominations, extraMaps: splitTiles.length > 0 };
    const obj = pickObjectives(opts, plan, r.fork('objectives'), tiles.length);
    const rules = pickRules(opts, plan, obj.tags, r.fork('rules'), caps);
    let report = placeTokensDetailed(tiles, plan, r.fork('tokens'));
    // Few street mouths: when the Exit / Starting Spawn / start zone did not fit, retry dropping a coloured spawn first
    // (as splitMaps does for the extra maps) instead of discarding the whole attempt. Only taken on such a shortfall.
    for (let k = 1; k < 6 && report.shortfalls.some((x) => x === 'start zone' || x === 'starting spawn' || x === 'exit'); k++) {
      const retry = placeTokensDetailed(tiles, { ...plan, spawns: Math.max(1, plan.spawns - Math.floor(k / 2)) }, r.fork(`tokens-retry-${k}`));
      if (!retry.shortfalls.some((x) => x === 'start zone' || x === 'starting spawn' || x === 'exit')) {
        report = retry;
        plan.spawns = Math.max(1, plan.spawns - Math.floor(k / 2));
        break;
      }
    }
    const valid = !report.shortfalls.some((x) => REQUIRED_SHORTFALLS.includes(x) && (x !== 'doors' || plan.doors));
    const names = report.tokens.map((t) => t.tokenName);
    const count = (re: RegExp) => names.filter((n) => re.test(n)).length;
    const score = difficultyScore({
      survivors: opts.survivors,
      tiles: tiles.length,
      spawns: count(/^Spawn-(Red|Blue|Green)$/),
      abominations: count(/^Zombie-Abomination$/),
      surpriseAbominations: rules.filter((x) => x.tags.includes('abom-surprise')).length,
      closedDoors: count(/^Door-Closed/),
      coloredDoors: count(/^Door-Closed-(Blue|Green)$/),
      openDoors: count(/^Door-Open/),
      exitDistance: exitDistanceZones(report.tokens),
      objectiveIds: obj.ids,
      ruleIds: rules.map((x) => x.id),
      maps: splitTiles.length,
    });
    return { plan, texts: obj.texts, tags: obj.tags, rules, tokens: report.tokens, score, valid, objectiveIds: obj.ids };
  };

  // Attempt 0 uses the composer's own rng streams; later ones fork. Keep the first attempt that is valid and close to the
  // target score, else the valid one closest to it, else a "safe" attempt without token-dependent rules.
  const target = SCORE_TARGET[opts.difficulty];
  let best: Attempt | null = null;
  for (let i = 0; i < (opts.scoreAttempts ?? 6); i++) {
    const a = attempt(i === 0 ? rng : rng.fork(`retry-${i}`), false);
    if (!a.valid) continue;
    if (!best || Math.abs(a.score - target) < Math.abs(best.score - target)) best = a;
    if (scoreFits(a.score, opts.difficulty)) break;
  }
  const chosen = best ?? attempt(rng.fork('safe'), true);
  const { plan, tags, rules, tokens, score } = chosen;

  const diffMult = { easy: 0.85, medium: 1, hard: 1.2 }[opts.difficulty];
  const estimate = (15 + tiles.length * 6 + chosen.texts.length * 8 + plan.crates * 4 + plan.objectives.reduce((a, o) => a + o.count, 0) * 3 + bigBoardSpawnBonus(tiles.length) * 3) * diffMult;
  let duration = Math.max(15, round5((estimate + opts.durationTarget) / 2));
  if (opts.maxMinutes !== undefined) {
    duration = Math.min(duration, Math.round(opts.maxMinutes * 1.1));
    if (opts.minMinutes !== undefined) duration = Math.max(duration, Math.min(opts.minMinutes, Math.round(opts.maxMinutes * 1.1)));
  }

  const cap = opts.maxMinutes !== undefined ? Math.round(opts.maxMinutes * 1.1) : Infinity;
  // Separate maps add play time too (about 15 min each, played in parallel): drop them (last first) when over the window.
  let splitCount = splitTiles.length;
  while (splitCount > 0 && duration + splitMapMinutes(splitCount) > cap) splitCount--;
  let texts = chosen.texts;
  let mapTokens = tokens;
  let extraMaps: ExtraMap[] | undefined;
  let mapLabel: string | undefined;
  const extraRules: { title: string; description: string }[] = [];
  if (splitCount > 0) {
    duration += splitMapMinutes(splitCount);
    const built = placeSplitTokens({
      rng,
      mapTiles: splitTiles.slice(0, splitCount),
      plan,
      mainTiles: tiles,
      mainTokens: tokens,
      ruleIds: rules.map((r) => r.id),
    });
    mapTokens = built.mainTokens;
    extraMaps = built.maps;
    mapLabel = MAIN_MAP_LABEL;
    texts = chosen.texts.map((t, i) => splitObjectiveText(t, OBJECTIVE_TEMPLATES.find((x) => x.id === chosen.objectiveIds[i])?.tags ?? []));
    extraRules.push(splitRule(splitCount + 1, opts.survivors, plan.exit));
  }

  // Optional house rules: own fork, drawn after everything else, so enabling them never shifts maps, tokens or other rules.
  const houseRules = opts.houseRules ? pickHouseRules(rng.fork('house-rules')) : [];

  const mission = createMission({
    name: buildTitle(rng.fork('title'), opts.titleState, { tags, tileExpansions: tiles.map((t) => tileExpansion(t.tileName)) }),
    difficulty: opts.difficulty,
    survivors: opts.survivors,
    duration,
    description: buildIntro(rng.fork('intro'), tags, opts.titleState?.sentences),
    objectives: texts.map((text) => createObjective({ text })),
    specialRules: [...rules, ...extraRules, ...houseRules].map((r) => createSpecialRule({ title: r.title, description: r.description })),
    objectivesOrdered: rng.fork('ordered').chance(0.4),
    map: { tiles, tokens: mapTokens },
    ...(extraMaps ? { extraMaps } : {}),
    ...(mapLabel ? { mapLabel } : {}),
  });
  return { mission, shape: { family: shape.family, tileCount: shape.tileCount }, score };
}
