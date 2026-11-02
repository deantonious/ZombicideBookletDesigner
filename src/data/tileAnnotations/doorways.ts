/**
 * Doorway kinds (exterior / interior): derivation from the zones a doorway connects, and the backward-compatible
 * normalisation of the legacy values (`street` -> `exterior`, `room` -> `interior`).
 * Erasable TS only (imported by the Node build scripts and the annotator).
 * Zombicide rule (see docs/architecture/tile-annotations.md): an EXTERIOR doorway (building <-> outside) is closed by
 * default and open only with an Open-door token; an INTERIOR doorway (building zone <-> building zone) is open by default
 * and closed only with a Closed-door token.
 */
import type { Doorway, DoorwayKind, FaceAnnotation, FaceReview, ZoneKind } from './types.ts';

/** Indoor = a room or a corridor (both are "inside a building" for door purposes). */
export const isIndoorZone = (k: ZoneKind | undefined | null): boolean => k === 'room' || k === 'corridor';

/** Accepts the current values and the legacy ones (`street`, `room`); anything else -> undefined. */
export function normalizeDoorwayKind(k: unknown): DoorwayKind | undefined {
  if (k === 'exterior' || k === 'street') return 'exterior';
  if (k === 'interior' || k === 'room') return 'interior';
  return undefined;
}

export interface DerivedDoorway {
  /** null = no valid kind (outside|outside). */
  kind: DoorwayKind | null;
  /**
   * True for a tile-border doorway (a "seam" doorway: the second side is the neighbouring tile). Its kind is final, not
   * provisional: under the join rule a building side on a tile edge only ever faces another building (or nothing), so the
   * doorway leads into a room of the neighbouring tile, i.e. it is interior.
   */
  seam: boolean;
}

/**
 * The kind of a doorway from the kinds of its two zones (`b` = null for a tile-border doorway).
 * Exactly one side indoor -> exterior; both indoor -> interior; none indoor -> null (an error).
 * On the tile border (`b === null`) with an indoor zone inside: INTERIOR (a seam doorway). The join rule (a building side on
 * a tile edge faces another building or nothing; a street side never touches a building wall) means the far side can only
 * be a building room on the neighbouring tile (or nothing at the board edge). Open by default, closable with a Closed-door
 * token. A border doorway on an outside zone has no valid kind (null).
 */
export function deriveDoorwayKind(a: ZoneKind, b: ZoneKind | null): DerivedDoorway {
  if (b === null) return { kind: isIndoorZone(a) ? 'interior' : null, seam: true };
  const ia = isIndoorZone(a);
  const ib = isIndoorZone(b);
  if (ia && ib) return { kind: 'interior', seam: false };
  if (ia || ib) return { kind: 'exterior', seam: false };
  return { kind: null, seam: false };
}

/** A copy of the doorway with a normalised kind (unknown values are kept so the validator can report them). */
export function normalizeDoorway(d: Doorway): Doorway {
  const k = normalizeDoorwayKind(d.kind);
  return k && k !== d.kind ? { ...d, kind: k } : d;
}

/** The annotation with every doorway kind normalised (returns the same object when nothing changes). */
export function normalizeFace<T extends FaceAnnotation | undefined>(f: T): T {
  if (!f || !Array.isArray(f.doorways)) return f;
  if (f.doorways.every((d) => normalizeDoorway(d) === d)) return f;
  return { ...f, doorways: f.doorways.map(normalizeDoorway) };
}

/** A review with its annotation (and doorway items' before/after) normalised; the file on disk is never rewritten by this. */
export function normalizeReview(r: FaceReview): FaceReview {
  const fix = (v: unknown): unknown => (v && typeof v === 'object' && 'zones' in v && 'a' in v && 'b' in v ? normalizeDoorway(v as Doorway) : v);
  return {
    ...r,
    annotation: normalizeFace(r.annotation),
    items: (r.items ?? []).map((i) => (i.type === 'doorway' ? { ...i, before: fix(i.before), after: fix(i.after) } : i)),
  };
}
