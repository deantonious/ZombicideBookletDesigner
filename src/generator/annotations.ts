/**
 * Adapter between the generator and the per-face tile annotations
 * (`src/data/tileAnnotations`, see `docs/architecture/tile-annotations.md`).
 * Only faces whose annotation is *approved* are present in the generated module, so with no approved
 * face every hook is inert and the generator behaves exactly as with the legacy 3x3 tileZones/tileDoors
 * data. A hook uses annotations only when every tile it involves has them (edge joins: both tiles).
 */
import { TILE_ANNOTATIONS } from '../data/tileAnnotations.generated';
import { cornerSpanOn } from '../data/tileAnnotations/corners';
import { rotatedConnectors, rotatedCorners } from '../data/tileAnnotations/rotate';
import type { EdgeName, EdgeSpan, FaceAnnotation } from '../data/tileAnnotations/types';
import type { TileRotation } from '../data/types';

let source: Record<string, FaceAnnotation> = TILE_ANNOTATIONS;
let epoch = 0;

/** Bumps whenever the annotation set is swapped, so caches of edge-join verdicts (mapGenerator) can drop themselves. */
export function annotationEpoch(): number {
  return epoch;
}

/** Tests only: swap the annotation set (pass `null` to restore the generated one). */
export function setAnnotationSource(map: Record<string, FaceAnnotation> | null): void {
  source = map ?? TILE_ANNOTATIONS;
  epoch++;
}

/** The approved annotation of a face, if any. */
export function approvedAnnotation(face: string): FaceAnnotation | undefined {
  return source[face];
}

type Cls = 'S' | 'G' | 'R';
const cls = (k: EdgeSpan['kind']): Cls => (k === 'street' ? 'S' : k === 'room' || k === 'corridor' ? 'R' : 'G');
const N = 100;

function spanAt(spans: EdgeSpan[], t: number): Cls {
  for (const s of spans) if (t >= s.from && t <= s.to) return cls(s.kind);
  return 'G';
}

/** Share of street-vs-ground mismatching samples tolerated (art/annotation slop). */
export const JOIN_MISMATCH_TOL = 0.15;
/**
 * Share of samples where an indoor span (room/corridor) faces an outside span (street/open/blocked) that is tolerated as
 * annotation slop. The user rule: a street side can never touch a building room wall (building sides must face another
 * building or nothing). Measured on the 458 official joins: 347 have no clash at all, 110 clash on <= 2.5% of the
 * overlap (building walls on two tiles 0.005-0.01 apart, i.e. art / annotation precision), one clashes on 40% (26R/22R, below).
 */
export const BUILDING_CLASH_TOL = 0.03;
/**
 * The one measured exception: a full-edge street strip (>= 97% street) beside an edge that is >= 60% street may flush against
 * a building wall along the rest, up to this share (official wm-38 26R/22R: the bed room of 26R touches the neighbour's
 * street strip over 40% of the edge, checked against the printed map). Same bound as the legacy 3x3 rule ">= 2 of 3 cells asphalt".
 */
export const FLUSH_WALL_MAX = 0.45;

/**
 * The only face pair allowed to flush a building wall against a street strip (official wm-38 26R/22R, any rotation). The
 * exception used to apply to every face pair whose geometry looked alike (a full street strip beside an edge that is
 * >= 60% street), which let the generator put e.g. 3R's central shop band against 7R's street.
 */
export function isFlushWallPair(a: string, b: string): boolean {
  return (a === '26R' && b === '22R') || (a === '22R' && b === '26R');
}

/** Is a span an indoor (building) span? room and corridor are indoor, everything else is outside. */
export const isIndoorSpan = (k: EdgeSpan['kind']): boolean => k === 'room' || k === 'corridor';

/**
 * Connector-based join rule: do two facing edges fit? `a`/`b` are the edge spans as rendered (after
 * rotation), `offset` is b's shift along the edge in tiles (0, +-0.5). Only the overlap counts: a building side facing
 * no tile (board edge, hole of an irregular shape) is fine.
 * 1. Building rule: indoor spans face indoor spans, outside spans face outside spans (<= `BUILDING_CLASH_TOL` of the
 *    samples may clash). The bounded `FLUSH_WALL_MAX` exception applies only when `flushException` is set, which
 *    `edgesCompatibleAnnotated` does for the one measured face pair (`isFlushWallPair`), never for any other faces.
 * 2. Street vs ground (open/blocked) mismatches are tolerated up to `JOIN_MISMATCH_TOL`, or when a full street strip runs
 *    on into an edge that is >= 60% street.
 */
export function connectorsJoin(a: EdgeSpan[], b: EdgeSpan[], offset: number, flushException = false): boolean {
  const lo = Math.max(0, offset);
  const hi = Math.min(1, 1 + offset);
  if (hi - lo < 1e-6) return true;
  let clash = 0;
  let bad = 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < N; i++) {
    const t = lo + ((i + 0.5) / N) * (hi - lo);
    const x = spanAt(a, t);
    const y = spanAt(b, t - offset);
    if (x === 'S') sa++;
    if (y === 'S') sb++;
    if (x === y) continue;
    if ((x === 'R') !== (y === 'R')) clash++;
    else bad++;
  }
  const full = (n: number) => n / N >= 0.97;
  const some = (n: number) => n / N >= 0.6;
  const stripRunsOn = (full(sa) && some(sb)) || (full(sb) && some(sa));
  if (clash / N > BUILDING_CLASH_TOL && !(flushException && stripRunsOn && clash / N <= FLUSH_WALL_MAX)) return false;
  return bad / N <= JOIN_MISMATCH_TOL || stripRunsOn;
}

/** Share of a closed-round corner's span that the facing edge must carry as street. */
export const CORNER_STREET_MIN = 0.75;

/**
 * The painted-arc rule for annotated faces: a closed round corner (a street bend inside a kerb arc) lying on `aEdge`
 * needs asphalt on the neighbour's facing stretch (b's edge spans, shifted by `offset`), otherwise the bend would
 * open onto a building or a lawn. Mirrors the 3x3 rule "a painted corner arc facing a neighbour requires an asphalt
 * cell on the neighbour's facing corner" (112/112 official joins). Only the part of the corner span that overlaps the
 * neighbour counts.
 */
export function cornerArcsJoin(fa: FaceAnnotation, ra: number, aEdge: EdgeName, bSpans: EdgeSpan[], offset: number): boolean {
  for (const c of rotatedCorners(fa, ra)) {
    if (c.kind !== 'closed-round') continue;
    const span = cornerSpanOn(c.corner, aEdge, c.radius);
    if (!span) continue;
    const lo = Math.max(span[0], offset);
    const hi = Math.min(span[1], 1 + offset);
    if (hi - lo < 1e-6) continue;
    let street = 0;
    const n = 16;
    for (let i = 0; i < n; i++) if (spanAt(bSpans, lo + ((i + 0.5) / n) * (hi - lo) - offset) === 'S') street++;
    if (street / n < CORNER_STREET_MIN) return false;
  }
  return true;
}

/** Annotation-based `edgesCompatible`, given an explicit annotation set (null when a face has none). */
export function edgesCompatibleAnnotated(
  a: { tileName: string; rotation: TileRotation },
  aEdge: EdgeName,
  b: { tileName: string; rotation: TileRotation },
  bEdge: EdgeName,
  offset: number,
  faces: Record<string, FaceAnnotation>,
): boolean | null {
  const fa = faces[a.tileName];
  const fb = faces[b.tileName];
  if (!fa || !fb) return null;
  const ca = rotatedConnectors(fa, a.rotation)[aEdge];
  const cb = rotatedConnectors(fb, b.rotation)[bEdge];
  if (!cornerArcsJoin(fa, a.rotation, aEdge, cb, offset)) return false;
  if (!cornerArcsJoin(fb, b.rotation, bEdge, ca, -offset)) return false;
  return connectorsJoin(ca, cb, offset, isFlushWallPair(a.tileName, b.tileName));
}

/** `edgesCompatible` hook: a verdict when both tiles have approved annotations, otherwise null (use the 3x3 rule). */
export function annotatedEdgesCompatible(
  a: { tileName: string; rotation: TileRotation },
  aEdge: EdgeName,
  b: { tileName: string; rotation: TileRotation },
  bEdge: EdgeName,
  offset: number,
): boolean | null {
  return edgesCompatibleAnnotated(a, aEdge, b, bEdge, offset, source);
}

/**
 * Mixed seam: exactly one of the two faces is annotated. The annotated side keeps its real connector spans and the other side is
 * read from its 3x3 data as spans (a declared street strip = street along the whole edge, otherwise room cells are building,
 * asphalt cells street, everything else open ground), then the same building rule applies. Without this the pair fell back to
 * the 3x3 rule alone, which trusts the annotated tile's coarse cells instead of its real edge and let a shop band meet a street.
 * `cellSpans` are the other face's three facing cells in edge order. Null when both or neither face is annotated.
 */
export function mixedEdgesCompatible(
  a: { tileName: string; rotation: TileRotation },
  aEdge: EdgeName,
  b: { tileName: string; rotation: TileRotation },
  bEdge: EdgeName,
  offset: number,
  aCells: EdgeSpan[] | null,
  bCells: EdgeSpan[] | null,
): boolean | null {
  const fa = source[a.tileName];
  const fb = source[b.tileName];
  if (!!fa === !!fb) return null;
  const ca = fa ? rotatedConnectors(fa, a.rotation)[aEdge] : aCells!;
  const cb = fb ? rotatedConnectors(fb, b.rotation)[bEdge] : bCells!;
  if (fa && !cornerArcsJoin(fa, a.rotation, aEdge, cb, offset)) return false;
  if (fb && !cornerArcsJoin(fb, b.rotation, bEdge, ca, -offset)) return false;
  return connectorsJoin(ca, cb, offset);
}
