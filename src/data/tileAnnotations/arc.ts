/**
 * Circular-arc edges of zones and walls (`bulge`, see `Zone.bulge` in types.ts) and the helpers that flatten them to
 * ordinary polygons, so that area, point-in-polygon, overlap/gap sampling, boundary distances (shared boundaries,
 * doorways on a boundary) and edge-span sampling keep working on the flattened ring.
 *
 * Convention (DXF-like): `bulge = tan(sweep / 4)` where `sweep` is the signed angle of the arc (0.4142 = quarter circle,
 * 1 = half circle). Positive bulges to the LEFT of the direction of travel a -> b as seen on screen (y down): travelling
 * to the right (+x), the arc bows up (-y). Reversing the travel direction flips the sign. Rotating the tile keeps the
 * bulge unchanged (a rotation preserves orientation).
 * Arcs assume square art (the same assumption as `rotate.ts`).
 * Erasable TS only (no runtime imports).
 */
import type { Pt } from './types.ts';

/** Bulge of a quarter circle. */
export const QUARTER_BULGE = Math.tan(Math.PI / 8);
/** Flattening resolution: segments per quarter turn. */
export const ARC_SEGMENTS_PER_QUARTER = 16;

export interface ArcGeom {
  /** Centre of the circle. */
  c: Pt;
  /** Radius. */
  r: number;
  /** Angle (atan2(y, x), y down) of the start point. */
  a0: number;
  /** Signed sweep to the end point (same sign as the bulge; positive = increasing angle). */
  sweep: number;
}

/** Geometry of the arc a -> b with the given bulge, or null for a straight / degenerate edge. */
export function arcGeom(a: Pt, b: Pt, bulge: number): ArcGeom | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (!bulge || !Number.isFinite(bulge) || d < 1e-12) return null;
  const s = (d / 2) * bulge; // signed sagitta
  const r = (d * (1 + bulge * bulge)) / (4 * Math.abs(bulge));
  const nx = dy / d; // left of the direction of travel on screen (y down)
  const ny = -dx / d;
  const off = s - Math.sign(bulge) * r; // centre offset from the chord midpoint along (nx, ny)
  const c: Pt = [(a[0] + b[0]) / 2 + nx * off, (a[1] + b[1]) / 2 + ny * off];
  return { c, r, a0: Math.atan2(a[1] - c[1], a[0] - c[0]), sweep: 4 * Math.atan(bulge) };
}

/** The point halfway along the arc a -> b (the chord midpoint for a straight edge). */
export function arcApex(a: Pt, b: Pt, bulge: number): Pt {
  const g = arcGeom(a, b, bulge);
  if (!g) return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const t = g.a0 + g.sweep / 2;
  return [g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)];
}

/** Interior points of the arc a -> b (excluding both ends), `[]` when straight. */
export function flattenArc(a: Pt, b: Pt, bulge: number, perQuarter = ARC_SEGMENTS_PER_QUARTER): Pt[] {
  const g = arcGeom(a, b, bulge);
  if (!g) return [];
  const n = Math.max(2, Math.ceil((Math.abs(g.sweep) / (Math.PI / 2)) * perQuarter));
  const out: Pt[] = [];
  for (let i = 1; i < n; i++) {
    const t = g.a0 + (g.sweep * i) / n;
    out.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]);
  }
  return out;
}

/** Whether any edge of the shape is curved. */
export const hasCurves = (s: { bulge?: number[] }): boolean => Array.isArray(s.bulge) && s.bulge.some((b) => !!b);

/** Bulge of edge `i` (0 when missing). */
export const bulgeAt = (s: { bulge?: number[] }, i: number): number => (Array.isArray(s.bulge) ? s.bulge[i] || 0 : 0);

/** Flatten a ring (`closed`) or a polyline: every curved edge is replaced by its arc points. */
export function flattenPts(pts: Pt[], bulge: number[] | undefined, closed: boolean, perQuarter = ARC_SEGMENTS_PER_QUARTER): Pt[] {
  if (!bulge || !bulge.some((b) => !!b)) return pts;
  const out: Pt[] = [];
  const n = pts.length;
  const edges = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    out.push(pts[i]);
    if (i < edges) out.push(...flattenArc(pts[i], pts[(i + 1) % n], bulge[i] || 0, perQuarter));
  }
  return out;
}

/** A zone polygon with its arcs flattened (the same array when nothing is curved). */
export const flatPoly = (z: { poly: Pt[]; bulge?: number[] }, perQuarter?: number): Pt[] => flattenPts(z.poly, z.bulge, true, perQuarter);

/** A wall polyline with its arcs flattened. */
export const flatWall = (w: { pts: Pt[]; bulge?: number[] }, perQuarter?: number): Pt[] => flattenPts(w.pts, w.bulge, false, perQuarter);

/** Bulge of the same arc travelled in the opposite direction. */
export const reverseBulge = (b: number): number => (b ? -b : 0);

/** Bulge of each half when the arc is split at its apex (the two halves have half the sweep). */
export const halfBulge = (b: number): number => Math.tan(Math.atan(b) / 2);

/**
 * Bulge of the arc a -> b passing through `apex`'s side: the signed sagitta of `p` over the chord (p's distance from the
 * chord, positive on the left of travel) converted to a bulge, clamped to +-1 (a half circle).
 */
export function bulgeFromPoint(a: Pt, b: Pt, p: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-12) return 0;
  const nx = dy / d;
  const ny = -dx / d;
  const s = (p[0] - (a[0] + b[0]) / 2) * nx + (p[1] - (a[1] + b[1]) / 2) * ny;
  return Math.max(-1, Math.min(1, (2 * s) / d));
}

/** Copy of a bulge array with `bulge[i]` set, padded to `n` edges; returns undefined when every entry is 0. */
export function withBulge(bulge: number[] | undefined, n: number, i: number, value: number): number[] | undefined {
  const out = Array.from({ length: n }, (_, k) => (bulge ? bulge[k] || 0 : 0));
  out[i] = value;
  return out.some((b) => !!b) ? out : undefined;
}

/** Insert a vertex into a ring/polyline of `n` points at index `at` (the new vertex splits edge `at - 1`); keeps the bulges in step. */
export function spliceBulgeInsert(bulge: number[] | undefined, n: number, at: number, left: number, right: number): number[] | undefined {
  if (!bulge || !bulge.some((b) => !!b)) return undefined;
  const out = Array.from({ length: n }, (_, k) => bulge[k] || 0);
  out.splice(at - 1, 1, left, right);
  return out;
}

/** Remove vertex `i` of a ring of `n` points: the two edges around it merge into one straight edge. */
export function spliceBulgeRemove(bulge: number[] | undefined, n: number, i: number): number[] | undefined {
  if (!bulge || !bulge.some((b) => !!b)) return undefined;
  const out = Array.from({ length: n }, (_, k) => bulge[k] || 0);
  out[(i - 1 + n) % n] = 0;
  out.splice(i, 1);
  return out.some((b) => !!b) ? out : undefined;
}
