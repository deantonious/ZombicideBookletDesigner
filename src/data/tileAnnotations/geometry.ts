import type { Pt } from './types.ts';

export const EPS = 1e-6;

/** Width / height of a face's art (1 when `size` is missing: the 2E faces are square). */
export function aspectOf(a: { size?: { w: number; h: number } }): number {
  const s = a.size;
  return s && s.w > 0 && s.h > 0 ? s.w / s.h : 1;
}

export function polyArea(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

export function polyCentroid(p: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    const k = x1 * y2 - x2 * y1;
    a += k;
    cx += (x1 + x2) * k;
    cy += (y1 + y2) * k;
  }
  if (Math.abs(a) < 1e-12) return p[0];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Ray-casting; boundary counts as inside up to `tol`. */
export function pointInPoly(pt: Pt, poly: Pt[], tol = 0): boolean {
  if (tol > 0 && distToPolyBoundary(pt, poly) <= tol) return true;
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function distToPolyBoundary(p: Pt, poly: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSeg(p, poly[i], poly[(i + 1) % poly.length]));
  return d;
}

function orient(a: Pt, b: Pt, c: Pt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Proper intersection (crossing) of two segments; touching at endpoints does not count. */
export function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  const e = 1e-9;
  return ((o1 > e && o2 < -e) || (o1 < -e && o2 > e)) && ((o3 > e && o4 < -e) || (o3 < -e && o4 > e));
}

export function polySelfIntersects(p: Pt[]): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segsCross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true;
    }
  }
  return false;
}

export const inUnit = (p: Pt, tol = 1e-6) => p[0] >= -tol && p[0] <= 1 + tol && p[1] >= -tol && p[1] <= 1 + tol;

/** Rotate a point one clockwise quarter turn in the unit square: (x,y) -> (1-y, x). */
export const rotatePt = (p: Pt, quarterTurns: number): Pt => {
  let [x, y] = p;
  for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) [x, y] = [1 - y, x];
  return [x, y];
};
