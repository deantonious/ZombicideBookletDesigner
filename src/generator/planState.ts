import type { LibraryMission } from '../data/missionLibrary/types';
import {
  pickLibrarySlot,
  planCampaign,
  rerollSlot,
  type GeneratedSlot,
  type GeneratorSettings,
} from './campaignGenerator';
import { filterLibrary } from './librarySelector';

/**
 * Plan state of the wizard's Preview: the base plan (`planCampaign`, a pure
 * function of seed + settings + library) plus an ordered log of edits.
 * Replaying the log over the base plan always yields the same slots, so
 * `{ settings, ops }` is a complete, JSON-serialisable description of the
 * campaign (a future "share code" can encode exactly that). Reroll seeds
 * are derived from the op's position in the log - never from Math.random.
 */
export type PlanOp =
  | { t: 'reroll'; i: number }
  | { t: 'rerollAll' }
  | { t: 'swap'; i: number; kind: 'curated' | 'procedural' }
  | { t: 'pick'; i: number; id: string }
  | { t: 'lock'; i: number }
  | { t: 'unlock'; i: number };

export interface PlanSnapshot {
  ops: PlanOp[];
  slots: GeneratedSlot[];
  /** Slot indexes kept in place by "Reroll all". */
  locked: number[];
}

/** Settings that change the generated plan. The campaign title doesn't. */
export function planKey(settings: GeneratorSettings): string {
  const rest: Partial<GeneratorSettings> = { ...settings };
  delete rest.title;
  return JSON.stringify(rest);
}

/** Apply one edit; returns a new snapshot (`ops` extended). May throw `GeneratorError` from procedural generation. */
export function applyPlanOp(plan: PlanSnapshot, op: PlanOp, settings: GeneratorSettings, library: LibraryMission[]): PlanSnapshot {
  const stamp = String(plan.ops.length); // reroll seed: this op's position in the log
  let { slots, locked } = plan;
  switch (op.t) {
    case 'reroll':
      if (!slots[op.i] || locked.includes(op.i)) return plan;
      slots = rerollSlot(slots, op.i, settings, library, stamp);
      break;
    case 'rerollAll':
      for (let i = 0; i < slots.length; i++) {
        if (!locked.includes(i)) slots = rerollSlot(slots, i, settings, library, stamp);
      }
      break;
    case 'swap':
      if (!slots[op.i] || locked.includes(op.i)) return plan;
      slots = rerollSlot(slots, op.i, settings, library, stamp, op.kind);
      break;
    case 'pick': {
      const lm = library.find((m) => m.id === op.id);
      if (!lm || !slots[op.i] || locked.includes(op.i)) return plan;
      slots = pickLibrarySlot(slots, op.i, lm, settings);
      break;
    }
    case 'lock':
      if (!slots[op.i] || locked.includes(op.i)) return plan;
      locked = [...locked, op.i].sort((a, b) => a - b);
      break;
    case 'unlock':
      locked = locked.filter((x) => x !== op.i);
      break;
  }
  return { ops: [...plan.ops, op], slots, locked };
}

/** Base plan for the settings, then `ops` replayed over it (ops that no longer apply are skipped). */
export function replayPlan(settings: GeneratorSettings, library: LibraryMission[], ops: PlanOp[] = []): PlanSnapshot {
  let plan: PlanSnapshot = { ops: [], slots: planCampaign(settings, library), locked: [] };
  for (const op of ops) {
    try {
      plan = applyPlanOp(plan, op, settings, library);
    } catch {
      // an edit that is impossible under these settings is dropped
    }
  }
  return plan;
}

/**
 * The part of an edit log that survives a settings change: picks and locks
 * (rerolls and swaps are tied to the old plan). Picks whose mission is no
 * longer playable with the owned expansions are dropped. Picks come first
 * so a locked slot keeps its picked mission.
 */
export function carryOverOps(ops: PlanOp[], settings: GeneratorSettings, library: LibraryMission[]): PlanOp[] {
  const owned = new Set(settings.ownedExpansions);
  const playable = new Set(library.filter((m) => m.materials.every((x) => owned.has(x))).map((m) => m.id));
  const locked = new Set<number>();
  const picks = new Map<number, string>();
  for (const op of ops) {
    if (op.t === 'lock') locked.add(op.i);
    else if (op.t === 'unlock') locked.delete(op.i);
    else if (op.t === 'pick') picks.set(op.i, op.id);
  }
  const out: PlanOp[] = [];
  for (const [i, id] of picks) if (playable.has(id)) out.push({ t: 'pick', i, id });
  for (const i of [...locked].sort((a, b) => a - b)) out.push({ t: 'lock', i });
  return out;
}

/** Library missions offered by the Pick dialog: those the settings allow, or (`showAll`) the whole library; filtered by title, code or tag. */
export function pickCandidates(
  library: LibraryMission[],
  settings: GeneratorSettings,
  query: string,
  showAll: boolean,
): LibraryMission[] {
  const base = showAll ? library : filterLibrary(library, settings);
  const q = query.trim().toLowerCase();
  const hit = (m: LibraryMission) =>
    !q || m.title.toLowerCase().includes(q) || m.code.toLowerCase().includes(q) || m.tags.some((t) => t.toLowerCase().includes(q));
  return base.filter(hit).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}
