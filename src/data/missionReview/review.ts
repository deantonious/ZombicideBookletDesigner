import type { MissionAnnotation, MissionReview, MissionReviewItem, MissionVerdict } from './types.ts';

export interface MissionWork {
  annotation: MissionAnnotation;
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
  type: 'tile' | 'token';
  value: unknown;
}

export function flatten(a: MissionAnnotation): FlatItem[] {
  return [
    ...a.tiles.map((v): FlatItem => ({ id: v.id, type: 'tile', value: v })),
    ...a.tokens.map((v): FlatItem => ({ id: v.id, type: 'token', value: v })),
  ];
}

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/** Verdict of every item of `cur` (plus the deleted ones of `base`). */
export function verdicts(
  base: MissionAnnotation | undefined,
  cur: MissionAnnotation,
  w: Pick<MissionWork, 'accepted' | 'itemComments'>,
): MissionReviewItem[] {
  const b = new Map((base ? flatten(base) : []).map((i) => [i.id, i]));
  const out: MissionReviewItem[] = [];
  const seen = new Set<string>();
  for (const it of flatten(cur)) {
    seen.add(it.id);
    const old = b.get(it.id);
    let verdict: MissionVerdict;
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

export function buildMissionReview(base: MissionAnnotation | undefined, w: MissionWork, now = new Date().toISOString()): MissionReview {
  const items = verdicts(base, w.annotation, w).filter((i) => i.verdict !== 'unreviewed' || i.comment);
  return {
    schema: 'mission-review/1',
    missionId: w.annotation.missionId,
    proposalRevision: w.baseRevision,
    reviewedAt: now,
    status: w.annotation.status,
    comment: w.comment,
    items,
    annotation: w.annotation,
  };
}

/** Work state restored from a review file. */
export function workFromMissionReview(r: MissionReview): MissionWork {
  const itemComments: Record<string, string> = {};
  for (const i of r.items) if (i.comment) itemComments[i.id] = i.comment;
  return {
    annotation: { ...r.annotation, status: r.status },
    baseRevision: r.proposalRevision,
    comment: r.comment ?? '',
    itemComments,
    accepted: r.items.filter((i) => i.verdict === 'accepted').map((i) => i.id),
    touched: true,
  };
}
