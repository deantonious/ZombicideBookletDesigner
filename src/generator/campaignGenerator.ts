import { createCampaign } from '../data/factories';
import type { LibraryMission, LibrarySource } from '../data/missionLibrary/types';
import type { Campaign, Difficulty, Mission } from '../data/types';
import { filterLibrary, libraryMissionToMission } from './librarySelector';
import { eligibleProceduralTiles, rectangleShape } from './mapGenerator';
import { composeProceduralMissionDetailed, GeneratorError } from './missionComposer';
import { createRng, type Rng } from './rng';
import { shapesInRange, type BoardShape, type ShapeFamily } from './shapes';
import { applyArc } from './campaignArc';
import { BALANCE } from './placementStats';
import { ALL_INTRO_SENTENCES, buildCampaignTitle } from './templates';
import { newTitleState, titleStateFrom, patternOf, type TitleState } from './titles';

export interface GeneratorSettings {
  title?: string;
  seed: string;
  ownedExpansions: string[];
  forceIncludeTiles: string[];
  forceExcludeTiles: string[];
  survivors: number;
  lengthMode: 'missions' | 'hours';
  missionCount: number;
  totalHours: number;
  minMinutes: number;
  maxMinutes: number;
  difficultyCurve: 'easy' | 'medium' | 'hard' | 'ramp' | 'random';
  mode: 'curated' | 'procedural' | 'mixed';
  /** 0..1 share of procedural missions in 'mixed' mode. */
  mixedProceduralRatio: number;
  sources: LibrarySource[];
  includeTags: string[];
  excludeTags: string[];
  /** Keep multi-part story arcs together, in part order. */
  keepArcs: boolean;
  mapReadyOnly: boolean;
  /** Random map size range, in tiles per axis (1..5). Never 1x1. */
  mapMinCols: number;
  mapMinRows: number;
  mapMaxCols: number;
  mapMaxRows: number;
  /**
   * Share (0..1) of procedural missions drawn with an irregular board outline;
   * the rest are whole rectangles. 0 = all rectangular, 1 = all irregular.
   * Default 0.7 = the old `mapShape: 'any'` (30% rectangles / 70% irregular).
   */
  irregularShare: number;
  /** Chance (0..1) that a procedural mission is played on separate maps (a split group, like the official WM30). 0 = never (default). */
  splitShare: number;
  /** Total separate maps of such a mission including the first (2 or 3). */
  splitMaps: 2 | 3;
  doors: boolean;
  cars: boolean;
  /** Some doors start open (only with doors on). */
  openDoors: boolean;
  /** Pre-placed Abomination and surprise-Abomination rules (harder difficulties). */
  abominations: boolean;
  /** Noise tokens, plus Trapdoor / Exploration tokens when a Pariz tile is in the pool. */
  specialTokens: boolean;
  /** Link the generated missions with a light story (campaign opening, "previous mission" bridges). */
  campaignArc: boolean;
  /** Place the tokens detected on the printed maps (spawns, start, exits, doors) on curated library missions. */
  libraryTokens: boolean;
  /** Append 1-3 optional house rules to each procedural mission (`houseRules.ts`). Default off. */
  houseRules: boolean;
  /** Theme tags (`focus.ts`): templates carrying one are drawn 3x as often. Empty = no bias. Set by the wizard presets. */
  focus: string[];
}

export const DEFAULT_GENERATOR_SETTINGS: GeneratorSettings = {
  seed: 'zombicide',
  ownedExpansions: ['base', 'zc', 'fh'],
  forceIncludeTiles: [],
  forceExcludeTiles: [],
  survivors: 4,
  lengthMode: 'missions',
  missionCount: 5,
  totalHours: 4,
  minMinutes: 30,
  maxMinutes: 120,
  difficultyCurve: 'ramp',
  mode: 'mixed',
  mixedProceduralRatio: 0.5,
  sources: ['wm', 'kvm', 'kvmgn', 'dd', 'udo'],
  includeTags: [],
  excludeTags: [],
  keepArcs: true,
  mapReadyOnly: false,
  mapMinCols: 2,
  mapMinRows: 2,
  mapMaxCols: 3,
  mapMaxRows: 3,
  irregularShare: 0.7,
  splitShare: 0,
  splitMaps: 2,
  doors: true,
  cars: true,
  openDoors: true,
  abominations: true,
  specialTokens: true,
  campaignArc: true,
  libraryTokens: true,
  houseRules: false,
  focus: [],
};

export interface GeneratedSlot {
  kind: 'curated' | 'procedural';
  libraryId?: string;
  mission: Mission;
  /** Board outline of a procedural slot (family and tile count), for the preview. */
  shape?: { family: ShapeFamily; tileCount: number };
  /** Difficulty score 0..100 of a procedural slot (see `difficulty.ts`). */
  score?: number;
  /** Set when the slot isn't what the settings asked for (e.g. library pool exhausted). Translated by the UI (`generator.notes.<code>`). */
  note?: SlotNote;
}

export type SlotNoteCode = 'libraryExhausted' | 'proceduralImpossible' | 'noOtherLibrary';

export interface SlotNote {
  code: SlotNoteCode;
  params?: Record<string, string | number>;
}

const RANK: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

/** Target difficulty for each of `n` slots. Ramp spreads easy -> medium -> hard evenly. */
export function targetDifficulties(curve: GeneratorSettings['difficultyCurve'], n: number, rng: Rng): Difficulty[] {
  return Array.from({ length: n }, (_, i) => {
    switch (curve) {
      case 'easy':
      case 'medium':
      case 'hard':
        return curve;
      case 'random':
        return rng.pick(DIFFS);
      case 'ramp': {
        const f = n === 1 ? 0.5 : i / (n - 1);
        return f < 1 / 3 ? 'easy' : f < 2 / 3 ? 'medium' : 'hard';
      }
    }
  });
}

/** How far a mission's designed group size is from `survivors` (0 = fits or any size). */
export function groupSizeDistance(m: LibraryMission, survivors: number): number {
  if (!m.survivors) return 0;
  if (survivors < m.survivors.min) return m.survivors.min - survivors;
  if (survivors > m.survivors.max) return survivors - m.survivors.max;
  return 0;
}

const avgDuration = (lm: LibraryMission) => Math.round((lm.durationMin + lm.durationMax) / 2);

export const MAP_AXIS_MAX = 5;

/** Clamp the map size range: axes within 1..5, min <= max per axis, and never a 1x1 maximum (a 1x1 minimum is just never picked). */
export function normalizeMapRange(s: Pick<GeneratorSettings, 'mapMinCols' | 'mapMinRows' | 'mapMaxCols' | 'mapMaxRows'>) {
  const c = (n: number) => Math.min(MAP_AXIS_MAX, Math.max(1, Math.round(Number.isFinite(n) ? n : 2)));
  const minCols = c(s.mapMinCols);
  const minRows = c(s.mapMinRows);
  let maxCols = Math.max(minCols, c(s.mapMaxCols));
  const maxRows = Math.max(minRows, c(s.mapMaxRows));
  if (maxCols * maxRows < 2) maxCols = 2;
  return { minCols, minRows, maxCols, maxRows };
}

/** Every allowed board size in the range (1x1 excluded), cols-major order. */
export function validMapSizes(s: Parameters<typeof normalizeMapRange>[0]): { cols: number; rows: number }[] {
  const r = normalizeMapRange(s);
  const out: { cols: number; rows: number }[] = [];
  for (let cols = r.minCols; cols <= r.maxCols; cols++) {
    for (let rows = r.minRows; rows <= r.maxRows; rows++) if (cols * rows >= 2) out.push({ cols, rows });
  }
  return out;
}

/**
 * Pick a board size uniformly from the valid range. Sizes needing more
 * distinct tile numbers than `tileNumbers` are skipped (unless none fit, in
 * which case the composer shrinks the board itself).
 */
export function pickMapSize(s: Parameters<typeof normalizeMapRange>[0], tileNumbers: number, rng: Rng, survivors?: number): { cols: number; rows: number } {
  const all = validMapSizes(s);
  const fit = all.filter((z) => z.cols * z.rows <= tileNumbers);
  const pool = fit.length > 0 ? fit : all;
  return survivors === undefined ? rng.pick(pool) : rng.weighted(pool, (z) => tileWeight(z.cols * z.rows, survivors));
}

/** Soft preference for boards near the size the library uses for this group size (more survivors, bigger boards). */
export function preferredTiles(survivors: number): number {
  const S = BALANCE.perSurvivor;
  return S.tilesAt4 + S.tilesPerSurvivor * (survivors - 4);
}
export function tileWeight(tileCount: number, survivors: number): number {
  const d = tileCount - preferredTiles(survivors);
  return 0.08 + Math.exp(-(d * d) / (2 * BALANCE.perSurvivor.tilesSigma ** 2));
}

/** Clamp a share to 0..1 (non-finite -> default). */
export function clampShare(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_GENERATOR_SETTINGS.irregularShare;
}

/** Clamp to 0..1 (non-finite -> 0). */
export function clampUnit(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Outline kind implied by the share: pure ends keep the old 'rectangular' / 'irregular' behaviour, anything between is a mix ('any'). */
export function shapeKindOf(share: number): 'rectangular' | 'irregular' | 'any' {
  const v = clampShare(share);
  return v <= 0 ? 'rectangular' : v >= 1 ? 'irregular' : 'any';
}

/** Families derived from official boards (kvm-12 plus, wm-30 L, wm-48 diagonal) are drawn a bit more often. */
const FAMILY_WEIGHT: Record<ShapeFamily, number> = {
  rectangle: 1,
  L: 1.5,
  plus: 1.5,
  'half-diagonal': 1.3,
  official: 1.5,
  T: 1,
  S: 1,
  U: 1,
  staircase: 1,
  brick: 1,
};

/**
 * Pick the board outline of one procedural mission: a rectangle (uniform
 * over sizes, as before), or an irregular outline chosen family-first
 * (so the many staircase/brick variants don't swamp L/T/plus) from
 * `shapesInRange`. Shapes needing more tile numbers than owned are skipped.
 */
export function pickMapShape(
  s: Parameters<typeof normalizeMapRange>[0] & { irregularShare?: number },
  tileNumbers: number,
  rng: Rng,
  survivors?: number,
): BoardShape {
  const share = clampShare(s.irregularShare ?? 0);
  const kind = shapeKindOf(share);
  const rect = () => {
    const z = pickMapSize(s, tileNumbers, rng.fork('size'), survivors);
    return rectangleShape(z.cols, z.rows);
  };
  if (kind === 'rectangular' || (kind === 'any' && rng.fork('kind').chance(Number((1 - share).toFixed(6))))) return rect();
  const r = normalizeMapRange(s);
  const irregular = shapesInRange({ ...r, kind: 'irregular' }).filter((x) => x.tileCount <= tileNumbers);
  if (irregular.length === 0) return rect();
  const families = [...new Set(irregular.map((x) => x.family))];
  const family = rng.fork('family').weighted(families, (f) => FAMILY_WEIGHT[f]);
  const inFamily = irregular.filter((x) => x.family === family);
  return survivors === undefined ? rng.fork('shape').pick(inFamily) : rng.fork('shape').weighted(inFamily, (x) => tileWeight(x.tileCount, survivors));
}

function proceduralMission(
  s: GeneratorSettings,
  difficulty: Difficulty,
  durationTarget: number,
  rng: Rng,
  titleState?: TitleState,
): { mission: Mission; shape: { family: ShapeFamily; tileCount: number }; score: number } {
  const exclude = new Set(s.forceExcludeTiles);
  const allowedTiles = eligibleProceduralTiles(s.ownedExpansions).filter((t) => !exclude.has(t));
  const shape = pickMapShape(s, new Set(allowedTiles.map((t) => t.replace(/[RV]$/, ''))).size, rng.fork('shape'), s.survivors);
  return composeProceduralMissionDetailed({
    difficulty,
    survivors: s.survivors,
    durationTarget,
    minMinutes: s.minMinutes,
    maxMinutes: s.maxMinutes,
    shape,
    shapeKind: shapeKindOf(s.irregularShare),
    shapeRange: normalizeMapRange(s),
    allowedTiles,
    forceInclude: s.forceIncludeTiles,
    doors: s.doors,
    cars: s.cars,
    openDoors: s.openDoors,
    abominations: s.abominations,
    specialTokens: s.specialTokens,
    splitShare: clampUnit(s.splitShare),
    splitMaps: s.splitMaps === 3 ? 3 : 2,
    houseRules: s.houseRules,
    focus: s.focus,
    rng,
    titleState,
  });
}

/** Pick a curated mission close to the target difficulty/duration (weighted, seeded). */
function pickCurated(allCands: LibraryMission[], target: Difficulty, targetDur: number, rng: Rng, survivors: number): LibraryMission | null {
  if (allCands.length === 0) return null;
  // Group size ranks first: missions designed for another size are only drawn once the nearer tiers are used up.
  const best = Math.min(...allCands.map((m) => groupSizeDistance(m, survivors)));
  const cands = allCands.filter((m) => groupSizeDistance(m, survivors) === best);
  const score = (m: LibraryMission) => Math.abs(RANK[m.difficulty] - RANK[target]) * 2 + Math.abs(avgDuration(m) - targetDur) / 30;
  return rng.weighted(cands, (m) => Math.exp(-score(m) * 1.5));
}

/**
 * Plan a whole campaign. Deterministic for the same seed + settings +
 * library (apart from generated ids).
 *
 * - 'missions' mode makes exactly `missionCount` slots; 'hours' mode keeps
 *   adding slots until the remaining time is below `minMinutes`, and the
 *   summed durations never exceed `totalHours` (a longer procedural mission
 *   is clamped; a longer curated one is skipped).
 * - Difficulty targets follow `difficultyCurve`; curated picks prefer the
 *   target difficulty and duration, never repeat.
 * - keepArcs: picking a mission that belongs to an arc pulls the arc's
 *   other (filtered, unused) parts in right behind it, sorted by part
 *   number, as long as they fit in the remaining slots/time. The longest
 *   fitting prefix of the sorted parts is used, so parts always appear
 *   contiguously and in order.
 * - When the curated pool runs dry (curated/mixed) the slot falls back to a
 *   procedural mission and `note` says so.
 * - Throws `GeneratorError` only when a procedural mission is needed but
 *   impossible (too few tiles) and there is no library mission to fall back on.
 */
export function planCampaign(settings: GeneratorSettings, library: LibraryMission[] = []): GeneratedSlot[] {
  const rng = createRng(settings.seed);
  const hours = settings.lengthMode === 'hours';
  const budget = hours ? Math.round(settings.totalHours * 60) : Infinity;
  const mid = Math.max(15, (settings.minMinutes + settings.maxMinutes) / 2);
  const estimated = hours ? Math.max(1, Math.round(budget / mid)) : Math.max(1, settings.missionCount);
  // Overflow slots (hours mode running past the estimate) reuse the last target.
  const targets = targetDifficulties(settings.difficultyCurve, estimated, rng.fork('curve'));

  const pool = settings.mode === 'procedural' ? [] : filterLibrary(library, settings);
  const used = new Set<string>();
  // Words / patterns / sentences used by the procedural titles and intros, so a campaign doesn't repeat them (curated titles are reserved).
  const titleState = newTitleState(library.map((m) => m.title));

  // Which slot indexes are procedural in 'mixed' mode.
  const mixedFlags: boolean[] = (() => {
    const n = hours ? estimated + 8 : estimated;
    const k = Math.round(Math.min(1, Math.max(0, settings.mixedProceduralRatio)) * n);
    const flags = Array.from({ length: n }, (_, i) => i < k);
    return rng.fork('mixed').shuffle(flags);
  })();

  const slots: GeneratedSlot[] = [];
  let remaining = budget;
  const slotsLeft = () => (hours ? Infinity : settings.missionCount - slots.length);
  const maxSlots = hours ? 80 : settings.missionCount;

  while (slots.length < maxSlots && (slots.length === 0 || !hours || remaining >= settings.minMinutes)) {
    const idx = slots.length;
    const r = rng.fork(`slot-${idx}`);
    const target = targets[Math.min(idx, targets.length - 1)];
    const targetDur = Math.min(r.int(settings.minMinutes, Math.max(settings.minMinutes, settings.maxMinutes)), remaining);
    const wantProcedural =
      settings.mode === 'procedural' || (settings.mode === 'mixed' && (mixedFlags[Math.min(idx, mixedFlags.length - 1)] ?? false));

    const available = () => pool.filter((m) => !used.has(m.id) && avgDuration(m) <= remaining);

    if (!wantProcedural) {
      const lm = pickCurated(available(), target, targetDur, r.fork('pick'), settings.survivors);
      if (lm) {
        let group = [lm];
        if (settings.keepArcs && lm.arc) {
          const arcId = lm.arc.id;
          const parts = pool.filter((m) => !used.has(m.id) && m.arc?.id === arcId).sort((a, b) => a.arc!.part - b.arc!.part);
          const prefix: LibraryMission[] = [];
          let time = 0;
          for (const p of parts) {
            if (prefix.length + 1 > slotsLeft() || time + avgDuration(p) > remaining) break;
            prefix.push(p);
            time += avgDuration(p);
          }
          if (prefix.length > 0) group = prefix;
        }
        for (const m of group) {
          used.add(m.id);
          remaining -= avgDuration(m);
          slots.push({ kind: 'curated', libraryId: m.id, mission: libraryMissionToMission(m, settings.survivors, { includeTokens: settings.libraryTokens }) });
        }
        continue;
      }
    }

    // Procedural (requested, or fallback because the curated pool is exhausted).
    const note =
      !wantProcedural && settings.mode !== 'procedural'
        ? ({ code: 'libraryExhausted' } as SlotNote)
        : undefined;
    try {
      const { mission, shape, score } = proceduralMission(settings, target, targetDur, r.fork('compose'), titleState);
      if (hours) mission.duration = Math.min(mission.duration, Math.max(0, remaining));
      remaining -= mission.duration;
      slots.push({ kind: 'procedural', mission, shape, score, note });
    } catch (e) {
      if (!(e instanceof GeneratorError)) throw e;
      // Procedural impossible: fall back to any curated mission that fits.
      const lm = pickCurated(available(), target, targetDur, r.fork('pick-fallback'), settings.survivors);
      if (!lm) {
        if (slots.length > 0 && hours) break;
        throw e;
      }
      used.add(lm.id);
      remaining -= avgDuration(lm);
      slots.push({
        kind: 'curated',
        libraryId: lm.id,
        mission: libraryMissionToMission(lm, settings.survivors, { includeTokens: settings.libraryTokens }),
        note: { code: 'proceduralImpossible' },
      });
    }
  }
  return slots;
}

/**
 * Replace one slot with a fresh mission of the same kind (falling back to
 * procedural if the library has nothing left). The rest of the campaign is
 * untouched; library missions already used elsewhere are not repeated and,
 * in hours mode, the total never exceeds the budget.
 */
export function rerollSlot(
  slots: GeneratedSlot[],
  index: number,
  settings: GeneratorSettings,
  library: LibraryMission[] = [],
  rerollSeed: string,
  /** Force the replacement to be curated or procedural instead of keeping the old slot's kind (the wizard's Swap). */
  forceKind?: 'curated' | 'procedural',
): GeneratedSlot[] {
  const old = slots[index];
  if (!old) return slots;
  const r = createRng(`${settings.seed}/reroll/${rerollSeed}/${index}`);
  const hours = settings.lengthMode === 'hours';
  const others = slots.filter((_, i) => i !== index);
  const usedIds = new Set(others.map((s) => s.libraryId).filter((x): x is string => !!x));
  if (old.libraryId) usedIds.add(old.libraryId);
  const spent = others.reduce((a, s) => a + s.mission.duration, 0);
  const maxDur = hours ? Math.max(0, Math.round(settings.totalHours * 60) - spent) : Infinity;
  const target = old.mission.difficulty;
  const targetDur = Math.min(old.mission.duration, maxDur);

  const wantKind = forceKind ?? old.kind;
  let next: GeneratedSlot | null = null;
  if (wantKind === 'curated' && (forceKind || settings.mode !== 'procedural')) {
    const cands = filterLibrary(library, settings).filter(
      (m) => !usedIds.has(m.id) && avgDuration(m) <= maxDur && !(settings.keepArcs && m.arc),
    );
    const lm = pickCurated(cands, target, targetDur, r.fork('pick'), settings.survivors);
    if (lm) next = { kind: 'curated', libraryId: lm.id, mission: libraryMissionToMission(lm, settings.survivors, { includeTokens: settings.libraryTokens }) };
  }
  if (!next) {
    const titleState = titleStateFrom(
      others.filter((x) => x.kind === 'procedural').map((x) => x.mission),
      [...library.map((m) => m.title), ...others.filter((x) => x.kind === 'curated').map((x) => x.mission.name)],
      ALL_INTRO_SENTENCES,
    );
    // Neighbouring slots must not share a pattern with the new title.
    for (const j of [index - 1, index + 1]) {
      const nb = slots[j];
      const id = nb?.kind === 'procedural' ? patternOf(nb.mission.name) : undefined;
      if (id) titleState.avoid.add(id);
    }
    const { mission, shape, score } = proceduralMission(settings, target, targetDur, r.fork('compose'), titleState);
    if (hours) mission.duration = Math.min(mission.duration, maxDur);
    next = {
      kind: 'procedural',
      mission,
      shape,
      score,
      note: wantKind === 'curated' ? { code: 'noOtherLibrary' } : undefined,
    };
  }
  return slots.map((s, i) => (i === index ? next! : s));
}

/** Put a specific library mission into slot `index` (the wizard's Pick). The rest is untouched. */
export function pickLibrarySlot(slots: GeneratedSlot[], index: number, lm: LibraryMission, settings: GeneratorSettings): GeneratedSlot[] {
  if (!slots[index]) return slots;
  const next: GeneratedSlot = {
    kind: 'curated',
    libraryId: lm.id,
    mission: libraryMissionToMission(lm, settings.survivors, { includeTokens: settings.libraryTokens }),
  };
  return slots.map((s, i) => (i === index ? next : s));
}

/**
 * Slots as missions named 'M<n> - <title>', numbering from `firstNumber` (1 for a new campaign, existing count + 1 when appending).
 * With `arc` (a seed string) the story arc text is added to the descriptions (see `campaignArc.ts`); the campaign opening
 * only when `firstNumber` is 1, i.e. for a brand-new campaign.
 */
export function slotsToMissions(slots: GeneratedSlot[], firstNumber = 1, arc?: { seed: string }): Mission[] {
  const descriptions = arc ? applyArc(slots, arc.seed, firstNumber === 1) : null;
  return slots.map((s, i) => ({ ...s.mission, ...(descriptions ? { description: descriptions[i] } : {}), name: `M${firstNumber + i} - ${s.mission.name}` }));
}

/** Turn planned slots into a Campaign; missions are named 'M1 - <title>' etc. */
export function slotsToCampaign(slots: GeneratedSlot[], settings: GeneratorSettings): Campaign {
  const title = settings.title?.trim() || buildCampaignTitle(createRng(settings.seed).fork('title'));
  return createCampaign({ title, missions: slotsToMissions(slots, 1, settings.campaignArc ? { seed: settings.seed } : undefined) });
}
