import type { MissionAnnotation, MissionReview, MissionStatus } from './types.ts';
import { insideTiles, validateMission, type Issue } from './validate.ts';

/** Minimal shape of a library mission the merge touches (structural, so this file stays dependency-free). */
export interface MergeableMission {
  id: string;
  tiles: { tileName: string; gridX: number; gridY: number; rotation: 0 | 90 | 180 | 270; confidence: number }[];
  materials: string[];
  mapReady: boolean;
  tokens?: { tokenName: string; x: number; y: number; rotation: number; scale?: number; confidence: number }[];
  tokensPartial?: boolean;
}

export interface Resolved {
  annotation: MissionAnnotation;
  status: MissionStatus;
  source: 'review' | 'proposal';
}

/**
 * The effective reconstruction of a mission: the human's review wins unless the AI has since revised the proposal
 * (higher revision than the review was based on), in which case the review is stale and the proposal stands.
 * A review without a proposal is used as is.
 */
export function resolveMission(proposal: MissionAnnotation | undefined, review: MissionReview | undefined): Resolved | null {
  if (review && (!proposal || proposal.revision <= review.proposalRevision)) {
    return { annotation: review.annotation, status: review.status, source: 'review' };
  }
  if (proposal) return { annotation: proposal, status: proposal.status, source: 'proposal' };
  return null;
}

export interface MergeOptions {
  /** Statuses whose reconstruction replaces the library data. Default: approved only. */
  accept?: MissionStatus[];
  tileNames: ReadonlySet<string>;
  tokenNames?: ReadonlySet<string>;
  tileExpansion: (tileName: string) => string;
  expansionOrder: string[];
}

export interface MergeProblem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

const norm = (r: number) => ((Math.round(r) % 360) + 360) % 360;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Replace tiles + tokens of every mission that has an accepted (approved by default) reconstruction. Returns the
 * ids that were applied. Reconstructions with validation errors, stale reviews and non-accepted statuses leave the
 * mission untouched (and are reported). Mutates the missions.
 */
export function applyMissionReviews(
  missions: MergeableMission[],
  proposals: Record<string, MissionAnnotation>,
  reviews: Record<string, MissionReview>,
  opt: MergeOptions,
): { applied: string[]; problems: MergeProblem[] } {
  const accept = new Set<MissionStatus>(opt.accept ?? ['approved']);
  const applied: string[] = [];
  const problems: MergeProblem[] = [];
  for (const m of missions) {
    const rev = reviews[m.id];
    const prop = proposals[m.id];
    const res = resolveMission(prop, rev);
    if (!res) continue;
    if (rev && prop && prop.revision > rev.proposalRevision && accept.has(rev.status)) {
      problems.push({ id: m.id, severity: 'warning', message: `review is stale (proposal revision ${prop.revision} > ${rev.proposalRevision}); ignored` });
    }
    if (!accept.has(res.status)) continue;
    const issues: Issue[] = validateMission(res.annotation, { tileNames: opt.tileNames, tokenNames: opt.tokenNames });
    const errors = issues.filter((i) => i.severity === 'error');
    if (errors.length) {
      for (const e of errors) problems.push({ id: m.id, severity: 'error', message: `${res.status} ${res.source} not applied: ${e.item ? `[${e.item}] ` : ''}${e.message}` });
      continue;
    }
    const a = res.annotation;
    m.tiles = a.tiles.map((t) => ({ tileName: t.tileName, gridX: t.gridX, gridY: t.gridY, rotation: t.rotation, confidence: 1 }));
    const toks: NonNullable<MergeableMission['tokens']> = [];
    for (const k of a.tokens) {
      if (!insideTiles(a, k.x, k.y)) {
        problems.push({ id: m.id, severity: 'warning', message: `token ${k.tokenName} at (${r2(k.x)}, ${r2(k.y)}) lies outside every tile - dropped` });
        continue;
      }
      toks.push({ tokenName: k.tokenName, x: r2(k.x), y: r2(k.y), rotation: norm(k.rotation), ...(k.scale ? { scale: k.scale } : {}), confidence: 1 });
    }
    if (toks.length) {
      m.tokens = toks;
      m.tokensPartial = false;
    } else {
      delete m.tokens;
      delete m.tokensPartial;
    }
    const mats = new Set(m.tiles.map((t) => opt.tileExpansion(t.tileName)));
    if (mats.size === 0) mats.add('base');
    m.materials = opt.expansionOrder.filter((e) => mats.has(e));
    const wasReady = m.mapReady;
    m.mapReady = a.tiles.length > 0;
    applied.push(m.id);
    problems.push({ id: m.id, severity: 'info', message: `${res.status} ${res.source} applied (${a.tiles.length} tiles, ${toks.length} tokens${wasReady ? '' : '; now map-ready'})` });
  }
  return { applied, problems };
}
