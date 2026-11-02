import type { Difficulty, PlacedToken } from '../data/types';
import { GRID_SIZE } from '../data/mapGeometry';
import { OBJECTIVE_TEMPLATES, RULE_TEMPLATES, type DifficultyWeights } from './templates';
import { bigBoardSpawnBonus } from './placementStats';

/**
 * Difficulty estimate of a procedural mission, 0..100 (50 = a typical medium mission).
 * Pure: the composer feeds it what it chose, the tests feed it hand-built inputs.
 *
 * Raw index (0 = easy .. 1 = medium .. 2 = hard, can leave the range):
 *   0.5 * mean tendency of the objective templates + 0.5 * mean tendency of the rule templates
 *   + spawn pressure + abominations + start->exit distance + doors + board size
 * where a template's *tendency* is the difficulty it is written for, from its own weights
 * (`(medium + 2 * hard) / (easy + medium + hard)`), so the same table that makes the composer
 * pick a rule for a difficulty also scores it.
 * The raw index is then mapped linearly to 0..100 by `SCORE_CALIBRATION` (see below).
 */
export interface ScoreInput {
  survivors: number;
  tiles: number;
  /** Red/Blue/Green spawn tokens (not the Spawn-StartingSpawn). */
  spawns: number;
  /** Abominations on the board at setup. */
  abominations: number;
  /** Rule templates that bring an Abomination in later (surprise spawns). */
  surpriseAbominations?: number;
  closedDoors: number;
  coloredDoors: number;
  openDoors: number;
  /** Manhattan distance start -> exit in zones (1/3 tile), null without an exit. */
  exitDistance: number | null;
  objectiveIds: string[];
  ruleIds: string[];
  /** Extra separate maps (split group, WM30 style): more ground and spawns to watch, a modest bump each. */
  maps?: number;
}

const tendency = (w: DifficultyWeights): number => (w[1] + 2 * w[2]) / (w[0] + w[1] + w[2]);
const OBJ_TENDENCY = new Map(OBJECTIVE_TEMPLATES.map((t) => [t.id, tendency(t.weights)]));
const RULE_TENDENCY = new Map(RULE_TEMPLATES.map((t) => [t.id, tendency(t.weights)]));
const mean = (a: number[], fallback: number) => (a.length === 0 ? fallback : a.reduce((x, y) => x + y, 0) / a.length);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Uncalibrated difficulty index (about 0 easy .. 2 hard). */
export function rawDifficulty(i: ScoreInput): number {
  const A = mean(i.objectiveIds.map((id) => OBJ_TENDENCY.get(id) ?? 1), 1);
  const B = mean(i.ruleIds.map((id) => RULE_TENDENCY.get(id) ?? 1), 0.9);
  // Spawn pressure: more spawns and fewer survivors are harder (4 survivors, 2.3 spawns = official average).
  const pressure = clamp((((i.spawns - 0.5 * bigBoardSpawnBonus(i.tiles)) * Math.sqrt(4 / Math.max(1, i.survivors))) - 2.3) / 1.5, -1, 1.2);
  const abom = 0.3 * (i.abominations + 0.6 * (i.surpriseAbominations ?? 0));
  const exit = i.exitDistance === null ? 0 : clamp((i.exitDistance - 5.5) / 12, -0.4, 0.4);
  // Door terms. A Closed-door token sits on an INTERIOR doorway (open by default), so each one is a gate that slows the
  // group (and keeps zombies out) = small; a coloured key door (mostly an exterior entrance, already closed by default)
  // is a real lock = bigger; an Open-door token opens an EXTERIOR door (closed by default) = easier access.
  const doors = 0.08 * i.coloredDoors + 0.02 * Math.max(0, i.closedDoors - i.coloredDoors) - 0.04 * i.openDoors;
  const size = clamp((i.tiles - 5.5) / 10, -0.3, 0.3);
  return 0.5 * A + 0.5 * B + 0.35 * pressure + abom + exit + doors + size + 0.04 * (i.maps ?? 0);
}

/**
 * Linear map raw index -> score. Calibrated by simulation (`difficulty.test.ts` prints the table,
 * `docs/architecture/mission-generator.md` records it, 4 survivors: 30.5 / 49.9 / 68.1): mean raw index over many generated
 * missions per difficulty, then `score = 50 + (raw - rawMedium) * 50 / ((rawHard - rawEasy) / 2)`.
 */
export const SCORE_CALIBRATION = { rawMedium: 1.6, perUnit: 90 } as const;

export function difficultyScore(i: ScoreInput): number {
  const s = 50 + (rawDifficulty(i) - SCORE_CALIBRATION.rawMedium) * SCORE_CALIBRATION.perUnit;
  return Math.round(clamp(s, 0, 100));
}

/** Score each difficulty aims for. */
export const SCORE_TARGET: Record<Difficulty, number> = { easy: 30, medium: 50, hard: 70 };
/** A composed mission whose score is further than this from its target is re-rolled. */
export const SCORE_TOLERANCE = 12;

/** The difficulty band a score falls into (midpoints between the targets). */
export function scoreBand(score: number): Difficulty {
  return score < (SCORE_TARGET.easy + SCORE_TARGET.medium) / 2 ? 'easy' : score < (SCORE_TARGET.medium + SCORE_TARGET.hard) / 2 ? 'medium' : 'hard';
}

/** Is the score within tolerance of the difficulty it was composed for? */
export const scoreFits = (score: number, d: Difficulty) => Math.abs(score - SCORE_TARGET[d]) <= SCORE_TOLERANCE;

const ZONE = GRID_SIZE / 3;
/** Start -> exit distance in zones, null unless both tokens exist. */
export function exitDistanceZones(tokens: PlacedToken[]): number | null {
  const s = tokens.find((t) => t.tokenName === 'Survivor Starting Zone');
  const e = tokens.find((t) => t.tokenName === 'Exit');
  if (!s || !e) return null;
  return (Math.abs(s.x - e.x) + Math.abs(s.y - e.y)) / ZONE;
}
