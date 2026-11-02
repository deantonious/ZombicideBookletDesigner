/**
 * Round street corners (`FaceAnnotation.corners`): geometry helpers shared by the validator, the rotation helpers, the
 * annotator's "Round corner" tool, the seeding script and the generator's join rule.
 *
 * Model. A `closed-round` corner is a quarter disc of radius `r` centred on the tile corner `C`. Its two straight sides lie
 * on the two tile edges next to `C` (from `C` to `h`, the kerb's end on the horizontal edge, and to `v`, its end on the
 * vertical edge); its round side is the kerb arc `v -> h`. The disc is one street zone (asphalt + the kerb-stone sidewalk,
 * sidewalks are always street). The two edges carry street over `[0, r]` (measured from `C`) and the street does not
 * continue diagonally: the region outside the arc (between the kerb and the buildings) is pavement, so it is a STREET zone too
 * (sidewalks are always street), but never the same zone as the disc. It is merged into an adjacent street zone of the tile when
 * it shares an edge run with one (`mergeCornerOutside`), otherwise it stays its own street zone on the tile edge.
 * Erasable TS only (`.ts` import specifiers).
 */
import { distToPolyBoundary, pointInPoly } from './geometry.ts';
import { flatPoly, QUARTER_BULGE, bulgeFromPoint } from './arc.ts';
import type { Corner, CornerName, EdgeName, EdgeSpan, FaceAnnotation, Pt, Zone, ZoneKind } from './types.ts';

const CORNER_ORDER: CornerName[] = ['tl', 'tr', 'br', 'bl'];
const EDGE_ORDER: EdgeName[] = ['top', 'right', 'bottom', 'left'];
const EPS = 1e-4;

/** The tile corner as a point. */
export function cornerPoint(c: CornerName): Pt {
  return c === 'tl' ? [0, 0] : c === 'tr' ? [1, 0] : c === 'br' ? [1, 1] : [0, 1];
}

/** The two tile edges next to a corner, horizontal one first: `bl` -> `['bottom', 'left']`. */
export function cornerEdges(c: CornerName): [EdgeName, EdgeName] {
  return c === 'tl' ? ['top', 'left'] : c === 'tr' ? ['top', 'right'] : c === 'br' ? ['bottom', 'right'] : ['bottom', 'left'];
}

/** The corner after `quarterTurns` clockwise quarter turns of the tile (tl -> tr -> br -> bl -> tl). */
export function rotateCornerName(c: CornerName, quarterTurns: number): CornerName {
  return CORNER_ORDER[(CORNER_ORDER.indexOf(c) + (((quarterTurns % 4) + 4) % 4)) % 4];
}

/** The edge after `quarterTurns` clockwise quarter turns (top -> right -> bottom -> left -> top). */
export function rotateEdgeName(e: EdgeName, quarterTurns: number): EdgeName {
  return EDGE_ORDER[(EDGE_ORDER.indexOf(e) + (((quarterTurns % 4) + 4) % 4)) % 4];
}

/** Where the kerb arc meets the two edges: `h` on the horizontal edge (top/bottom), `v` on the vertical one (left/right). */
export function kerbEnds(c: CornerName, r: number): { h: Pt; v: Pt } {
  const [cx, cy] = cornerPoint(c);
  return { h: [cx === 0 ? r : 1 - r, cy], v: [cx, cy === 0 ? r : 1 - r] };
}

/** The stretch `[from, to]` of tile edge `edge` (along-edge coordinate) covered by the bend at `c` with radius `r`. */
export function cornerSpanOn(c: CornerName, edge: EdgeName, r: number): [number, number] | null {
  const [cx, cy] = cornerPoint(c);
  if (!cornerEdges(c).includes(edge)) return null;
  const atStart = edge === 'top' || edge === 'bottom' ? cx === 0 : cy === 0;
  return atStart ? [0, r] : [1 - r, 1];
}

/** Bulge of the kerb arc `from -> to` (the two kerb ends) so that it bows away from the corner. */
export function kerbBulge(c: CornerName, from: Pt, to: Pt): number {
  const [cx, cy] = cornerPoint(c);
  const mid: Pt = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const away: Pt = [mid[0] + (mid[0] - cx), mid[1] + (mid[1] - cy)];
  return Math.sign(bulgeFromPoint(from, to, away)) * QUARTER_BULGE;
}

/** Build a corner item with the derived `edges`. */
export function makeCorner(id: string, corner: CornerName, radius: number, zone: string, kind: Corner['kind'] = 'closed-round'): Corner {
  return { id, corner, kind, radius, zone, edges: cornerEdges(corner) };
}

const near = (p: Pt, q: Pt, e = EPS) => Math.abs(p[0] - q[0]) <= e && Math.abs(p[1] - q[1]) <= e;

/** Rewrite `spans` so that `[from, to]` becomes `kind` where it currently is `only` (other kinds stay), merging neighbours. */
export function paintSpan(spans: EdgeSpan[], from: number, to: number, kind: ZoneKind, only: ZoneKind): EdgeSpan[] {
  const out: EdgeSpan[] = [];
  const push = (f: number, t: number, k: ZoneKind) => {
    if (t - f < 1e-9) return;
    const last = out[out.length - 1];
    if (last && last.kind === k && Math.abs(last.to - f) < 1e-9) last.to = t;
    else out.push({ from: f, to: t, kind: k });
  };
  for (const s of spans) {
    const lo = Math.max(s.from, from);
    const hi = Math.min(s.to, to);
    if (hi <= lo || s.kind !== only) {
      push(s.from, s.to, s.kind);
      continue;
    }
    push(s.from, lo, s.kind);
    push(lo, hi, kind);
    push(hi, s.to, s.kind);
  }
  return out;
}

export interface ShapeResult {
  ok: boolean;
  message?: string;
  /** Id of the street zone holding the region outside the kerb (the new one, or the zone it was merged into). */
  outZone?: string;
  /** Id of the street zone the outside region was merged into, when it was. */
  mergedInto?: string;
  /** Doorways dropped because the merge made them connect a zone to itself. */
  droppedDoorways?: string[];
}

interface DEdge { p: Pt; q: Pt; b: number }

const edgesOfZone = (z: { poly: Pt[]; bulge?: number[] }): DEdge[] => z.poly.map((p, i) => ({ p, q: z.poly[(i + 1) % z.poly.length], b: z.bulge?.[i] ?? 0 }));

function signedArea(z: { poly: Pt[]; bulge?: number[] }): number {
  const f = flatPoly(z);
  let s = 0;
  for (let i = 0; i < f.length; i++) {
    const p = f[i], q = f[(i + 1) % f.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

/** The edges of a zone, walked in the given orientation (+1 keeps the stored one, -1 reverses it). */
function orientedEdges(z: { poly: Pt[]; bulge?: number[] }, sign: number): DEdge[] {
  const e = edgesOfZone(z);
  return Math.sign(signedArea(z)) === sign ? e : e.reverse().map((x) => ({ p: x.q, q: x.p, b: -x.b }));
}

/** Split straight edges at every point of `pts` that lies strictly inside them. */
function splitEdges(edges: DEdge[], pts: Pt[]): DEdge[] {
  const out: DEdge[] = [];
  for (const e of edges) {
    if (Math.abs(e.b) > 1e-9) {
      out.push(e);
      continue;
    }
    const dx = e.q[0] - e.p[0], dy = e.q[1] - e.p[1];
    const len2 = dx * dx + dy * dy;
    const cuts = pts
      .map((pt) => ({ pt, t: ((pt[0] - e.p[0]) * dx + (pt[1] - e.p[1]) * dy) / len2 }))
      .filter(({ pt, t }) => t > 1e-6 && t < 1 - 1e-6 && Math.hypot(e.p[0] + t * dx - pt[0], e.p[1] + t * dy - pt[1]) < EPS)
      .sort((x, y) => x.t - y.t);
    let cur = e.p;
    for (const c of cuts) {
      if (near(c.pt, cur)) continue;
      out.push({ p: cur, q: c.pt, b: 0 });
      cur = c.pt;
    }
    out.push({ p: cur, q: e.q, b: 0 });
  }
  return out;
}

/**
 * Union of two zones that share a run of edges (T-junctions are split first): the shared edges cancel and the rest must chain
 * into ONE ring, otherwise null. Returns the new polygon + bulges. Both zones keep their own vertices (nothing is simplified),
 * so neighbouring zones stay watertight.
 */
export function unionZonesByEdges(za: Zone, zb: Zone): { poly: Pt[]; bulge: number[] } | null {
  const sign = Math.sign(signedArea(za)) || 1;
  const ea = splitEdges(orientedEdges(za, sign), zb.poly);
  const eb = splitEdges(orientedEdges(zb, sign), za.poly);
  const usedB = new Set<number>();
  const keep: DEdge[] = [];
  let shared = 0;
  for (const e of ea) {
    const j = eb.findIndex((f, k) => !usedB.has(k) && near(e.p, f.q) && near(e.q, f.p) && Math.abs(e.b + f.b) < 1e-6);
    if (j >= 0) {
      usedB.add(j);
      shared++;
    } else keep.push(e);
  }
  if (!shared) return null;
  eb.forEach((f, k) => {
    if (!usedB.has(k)) keep.push(f);
  });
  // chain the remaining edges into a single ring
  const left = keep.slice();
  const ring: DEdge[] = [left.shift()!];
  while (left.length) {
    const last = ring[ring.length - 1];
    const cand = left.filter((e) => near(e.p, last.q));
    if (cand.length !== 1) return null;
    ring.push(left.splice(left.indexOf(cand[0]), 1)[0]);
  }
  if (!near(ring[ring.length - 1].q, ring[0].p)) return null;
  return { poly: ring.map((e) => e.p), bulge: ring.map((e) => e.b) };
}

/**
 * The region outside a closed-round kerb (zone `corner.outZone`, street) is merged into every other street zone of the tile
 * it shares an edge run with (never into a corner's bend zone); with none it is left alone. Doorways / anchors that named the
 * merged-away zone are re-pointed, doorways that would connect a zone to itself are dropped. Mutates `a`; returns the id of the
 * zone holding the region afterwards, the zone it was merged into and the dropped doorway ids.
 */
export function mergeCornerOutside(a: FaceAnnotation, outId: string): { id: string; mergedInto?: string; dropped: string[] } {
  const bends = new Set((a.corners ?? []).map((c) => c.zone));
  const dropped: string[] = [];
  let cur = outId;
  let mergedInto: string | undefined;
  for (;;) {
    const out = a.zones.find((z) => z.id === cur);
    if (!out || out.kind !== 'street') break;
    let did = false;
    for (const nb of a.zones) {
      if (nb === out || nb.kind !== 'street' || bends.has(nb.id)) continue;
      const u = unionZonesByEdges(nb, out);
      if (!u) continue;
      nb.poly = u.poly;
      if (u.bulge.some((b) => b !== 0)) nb.bulge = u.bulge;
      else delete nb.bulge;
      a.zones.splice(a.zones.indexOf(out), 1);
      for (const d of a.doorways) d.zones = d.zones.map((x) => (x === cur ? nb.id : x)) as typeof d.zones;
      for (const an of a.anchors) if (an.zone === cur) an.zone = nb.id;
      cur = nb.id;
      mergedInto = nb.id;
      did = true;
      break;
    }
    if (!did) break;
  }
  if (!mergedInto) return { id: cur, dropped };
  const keepD = a.doorways.filter((d) => !(d.zones[0] !== null && d.zones[0] === d.zones[1]));
  for (const d of a.doorways) if (!keepD.includes(d)) dropped.push(d.id);
  a.doorways = keepD;
  return { id: cur, mergedInto, dropped };
}

function freshZoneId(a: FaceAnnotation, base: string): string {
  const ids = new Set([...a.zones, ...a.doorways, ...a.walls, ...a.anchors, ...(a.corners ?? [])].map((x) => x.id));
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** True when the zone is already the quarter disc `[v, h, C]` of this corner (any vertex order). */
function isDisc(z: Zone, c: CornerName, r: number): boolean {
  const C = cornerPoint(c);
  const { h, v } = kerbEnds(c, r);
  return z.poly.length === 3 && [C, h, v].every((p) => z.poly.some((q) => near(p, q)));
}

/**
 * Shape the street zone `corner.zone` into the corner's quarter disc: the zone must be an axis-aligned rectangle that has
 * the tile corner as a vertex and reaches at least `radius` along both edges. The zone becomes the disc (kerb = arc edge)
 * and the rest of the rectangle becomes a new `street` zone sharing the arc (reversed bulge; pavement is street), merged into an
 * adjacent street zone when they share an edge run (`mergeCornerOutside`). Doorways and anchors that no
 * longer lie on / in the street zone move to the new zone; `opts.spans` also repaints the two edges' connectors outside
 * the kerb as `open` (only when asked: pavement is street, so callers normally leave the connectors alone). Mutates `a`. Idempotent for an already shaped zone.
 */
export function shapeCorner(a: FaceAnnotation, corner: Corner, opts: { spans?: boolean } = {}): ShapeResult {
  const z = a.zones.find((q) => q.id === corner.zone);
  if (!z) return { ok: false, message: `zone ${corner.zone} not found` };
  if (z.kind !== 'street') return { ok: false, message: 'the corner zone must be a street zone' };
  const r = corner.radius;
  const C = cornerPoint(corner.corner);
  const { h, v } = kerbEnds(corner.corner, r);
  if (isDisc(z, corner.corner, r)) return { ok: true };
  const xs = [...new Set(z.poly.map((p) => Math.round(p[0] * 1e4)))];
  const ys = [...new Set(z.poly.map((p) => Math.round(p[1] * 1e4)))];
  const rectOk = z.poly.length === 4 && xs.length === 2 && ys.length === 2 && z.poly.some((p) => near(p, C));
  if (!rectOk) return { ok: false, message: 'the street zone must be a rectangle with the tile corner as a vertex (shape the kerb by curving its edges instead)' };
  const x0 = Math.min(...xs) / 1e4, x1 = Math.max(...xs) / 1e4, y0 = Math.min(...ys) / 1e4, y1 = Math.max(...ys) / 1e4;
  const D: Pt = [C[0] === x0 ? x1 : x0, C[1] === y0 ? y1 : y0];
  if (Math.abs(D[0] - C[0]) < r - EPS || Math.abs(D[1] - C[1]) < r - EPS) return { ok: false, message: `the street zone is smaller than the radius ${r}` };
  const A: Pt = [C[0], D[1]]; // along the vertical edge from C
  const B: Pt = [D[0], C[1]]; // along the horizontal edge from C
  const b = kerbBulge(corner.corner, v, h);

  // The rest of the rectangle: v -> A -> D -> B -> h, closed by the reversed kerb arc h -> v.
  const ring: Pt[] = [v, A, D, B, h].filter((p, i, all) => i === 0 || i === all.length - 1 || (!near(p, all[0]) && !near(p, all[all.length - 1]) && !near(p, all[i - 1])));
  const outId = freshZoneId(a, `${z.id}-out`);
  z.poly = [v, h, C];
  z.bulge = [b, 0, 0];
  const out: Zone = { id: outId, kind: 'street', poly: ring, bulge: ring.map((_, i) => (i === ring.length - 1 ? -b : 0)), note: `Outside the kerb of corner ${corner.id}: pavement / sidewalk up to the buildings (street, but not part of the bend zone).` };
  if (ring.length >= 3) a.zones.splice(a.zones.indexOf(z) + 1, 0, out);

  // Doorways / anchors that were on the old rectangle and are not on / in the disc any more.
  const tol = 0.006;
  const flat = flatPoly(z);
  const outFlat = flatPoly(out);
  for (const d of a.doorways) {
    const mid: Pt = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    for (let k = 0; k < 2; k++) {
      if (d.zones[k] !== z.id) continue;
      const onDisc = [d.a, mid, d.b].every((p) => distToPolyBoundary(p, flat) <= tol);
      const onOut = [d.a, mid, d.b].every((p) => distToPolyBoundary(p, outFlat) <= tol);
      if (!onDisc && onOut) d.zones[k] = outId;
    }
  }
  for (const an of a.anchors) {
    if (an.zone === z.id && !pointInPoly(an.at, flat, tol) && pointInPoly(an.at, outFlat, tol)) an.zone = outId;
  }
  if (opts.spans) {
    const [he, ve] = cornerEdges(corner.corner);
    const hFrom = C[0] === x0 ? h[0] : B[0];
    const hTo = C[0] === x0 ? B[0] : h[0];
    const vFrom = C[1] === y0 ? v[1] : A[1];
    const vTo = C[1] === y0 ? A[1] : v[1];
    a.edges[he] = paintSpan(a.edges[he], hFrom, hTo, 'open', 'street');
    a.edges[ve] = paintSpan(a.edges[ve], vFrom, vTo, 'open', 'street');
  }
  if (ring.length < 3) return { ok: true };
  const m = mergeCornerOutside(a, outId);
  return { ok: true, outZone: m.id, mergedInto: m.mergedInto, droppedDoorways: m.dropped.length ? m.dropped : undefined };
}

/** Largest radius the corner can grow to: the nearest zone vertex further along either tile edge, minus a margin. */
export function maxCornerRadius(a: FaceAnnotation, corner: Corner): number {
  const [cx, cy] = cornerPoint(corner.corner);
  let m = 0.6;
  const r = corner.radius;
  for (const z of a.zones) {
    for (const p of z.poly) {
      if (Math.abs(p[1] - cy) < EPS) {
        const d = Math.abs(p[0] - cx);
        if (d > r + EPS) m = Math.min(m, d - 0.01);
      }
      if (Math.abs(p[0] - cx) < EPS) {
        const d = Math.abs(p[1] - cy);
        if (d > r + EPS) m = Math.min(m, d - 0.01);
      }
    }
  }
  return m;
}

/**
 * Change the radius of a shaped corner: the vertices at the old kerb ends (of every zone sharing them) slide along the
 * tile edges, and the connector spans between the old and new radius flip between street and open. Returns false when
 * the zone is not shaped (nothing to move).
 */
export function setCornerRadius(a: FaceAnnotation, corner: Corner, r: number): boolean {
  const z = a.zones.find((q) => q.id === corner.zone);
  if (!z || !isDisc(z, corner.corner, corner.radius)) {
    corner.radius = r;
    return false;
  }
  const o = kerbEnds(corner.corner, corner.radius);
  const n = kerbEnds(corner.corner, r);
  for (const q of a.zones) {
    q.poly = q.poly.map((p) => (near(p, o.h) ? [...n.h] as Pt : near(p, o.v) ? ([...n.v] as Pt) : p));
  }
  const [he, ve] = cornerEdges(corner.corner);
  const grow = r > corner.radius;
  const rlo = Math.min(r, corner.radius);
  const rhi = Math.max(r, corner.radius);
  for (const edge of [he, ve]) {
    const atStart = cornerSpanOn(corner.corner, edge, r)![0] === 0;
    const [lo, hi] = atStart ? [rlo, rhi] : [1 - rhi, 1 - rlo];
    a.edges[edge] = grow ? paintSpan(a.edges[edge], lo, hi, 'street', 'open') : paintSpan(a.edges[edge], lo, hi, 'open', 'street');
  }
  corner.radius = r;
  return true;
}
