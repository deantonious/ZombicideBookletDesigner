import type { FaceAnnotation, FaceReview, ItemType, ReviewItem, Verdict } from '../../../src/data/tileAnnotations/types';
import { normalizeFace } from '../../../src/data/tileAnnotations/doorways';
import { EDGE_NAMES } from '../../../src/data/tileAnnotations/types';

export interface Work {
  annotation: FaceAnnotation;
  /** Revision of the proposal this work started from. */
  baseRevision: number;
  comment: string;
  itemComments: Record<string, string>;
  /** Item ids the reviewer explicitly accepted. */
  accepted: string[];
  touched: boolean;
  /** `reviewedAt` of the review last written to disk by the annotator (dev tool bookkeeping, not part of the review file). */
  saved?: string;
  /** Edited since the last save. */
  dirty?: boolean;
}

export interface FlatItem {
  id: string;
  type: ItemType;
  value: unknown;
}

export function flatten(a: FaceAnnotation): FlatItem[] {
  return [
    ...a.zones.map((v): FlatItem => ({ id: v.id, type: 'zone', value: v })),
    ...a.doorways.map((v): FlatItem => ({ id: v.id, type: 'doorway', value: v })),
    ...a.walls.map((v): FlatItem => ({ id: v.id, type: 'wall', value: v })),
    ...a.anchors.map((v): FlatItem => ({ id: v.id, type: 'anchor', value: v })),
    ...(a.corners ?? []).map((v): FlatItem => ({ id: v.id, type: 'corner', value: v })),
    ...EDGE_NAMES.map((e): FlatItem => ({ id: `edge:${e}`, type: 'span', value: a.edges[e] })),
  ];
}

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/** Verdict of every item of `cur` (plus the deleted ones of `base`). */
export function verdicts(base: FaceAnnotation | undefined, cur: FaceAnnotation, w: Pick<Work, 'accepted' | 'itemComments'>): ReviewItem[] {
  const b = new Map((base ? flatten(base) : []).map((i) => [i.id, i]));
  const out: ReviewItem[] = [];
  const seen = new Set<string>();
  for (const it of flatten(cur)) {
    seen.add(it.id);
    const old = b.get(it.id);
    let verdict: Verdict;
    if (!old) verdict = base ? 'added' : 'unreviewed';
    else if (!same(old.value, it.value)) verdict = 'modified';
    else verdict = w.accepted.includes(it.id) ? 'accepted' : 'unreviewed';
    const comment = w.itemComments[it.id];
    out.push({ id: it.id, type: it.type, verdict, ...(comment ? { comment } : {}), ...(old ? { before: old.value } : {}), after: it.value });
  }
  for (const [id, old] of b) {
    if (seen.has(id)) continue;
    const comment = w.itemComments[id];
    out.push({ id, type: old.type, verdict: 'deleted', ...(comment ? { comment } : {}), before: old.value });
  }
  return out;
}

export function buildReview(base: FaceAnnotation | undefined, w: Work): FaceReview {
  const items = verdicts(base, w.annotation, w).filter((i) => i.verdict !== 'unreviewed' || i.comment);
  return {
    schema: 'tile-review/1',
    face: w.annotation.face,
    proposalRevision: w.baseRevision,
    reviewedAt: new Date().toISOString(),
    status: w.annotation.status,
    comment: w.comment,
    items,
    annotation: w.annotation,
  };
}

/** Work state restored from a review file. */
export function workFromReview(r: FaceReview): Work {
  const itemComments: Record<string, string> = {};
  for (const i of r.items) if (i.comment) itemComments[i.id] = i.comment;
  return {
    annotation: normalizeFace({ ...r.annotation, status: r.status }),
    baseRevision: r.proposalRevision,
    comment: r.comment ?? '',
    itemComments,
    accepted: r.items.filter((i) => i.verdict === 'accepted').map((i) => i.id),
    touched: true,
  };
}
