/**
 * Validator for tile annotations, shared by the annotator tool, the build
 * script (`scripts/tiles/build-annotations.mjs`) and the tests. Pure, no DOM.
 * Erasable TS only with `.ts` import
 * specifiers (Node imports it directly).
 */
import { FACE_ID_RE } from './catalog.ts';
import { deriveDoorwayKind, isIndoorZone, normalizeDoorwayKind } from './doorways.ts';
import { flatPoly } from './arc.ts';
import { cornerEdges, cornerPoint, cornerSpanOn } from './corners.ts';
import { distToPolyBoundary, inUnit, pointInPoly, polyArea, polySelfIntersects } from './geometry.ts';
import { ANCHOR_KINDS, CORNER_KINDS, CORNER_NAMES, EDGE_NAMES, FACE_STATUSES, ZONE_KINDS } from './types.ts';
import type { EdgeName, FaceAnnotation, Pt, ZoneKind } from './types.ts';

export interface Issue {
  severity: 'error' | 'warning';
  /** Item id the issue is about (zone/doorway/wall/anchor id, or `edge:<name>`), when there is one. */
  item?: string;
  message: string;
}

export interface ValidationResult {
  errors: Issue[];
  warnings: Issue[];
  /** Fraction of the tile area covered by no zone / by two or more zones (100x100 sampling). */
  uncovered: number;
  overlap: number;
}

/** How far (fraction of a tile) a doorway end / anchor may be from the boundary it is meant to lie on. */
export const BOUNDARY_TOL = 0.006;
const COVER_ERR = 0.05;
const COVER_WARN = 0.015;
const OVERLAP_ERR = 0.04;
const OVERLAP_WARN = 0.01;
const SPAN_TOL = 0.002;

const isPt = (p: unknown): p is Pt => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));

export function validateFace(f: FaceAnnotation): ValidationResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (message: string, item?: string) => errors.push({ severity: 'error', message, item });
  const warn = (message: string, item?: string) => warnings.push({ severity: 'warning', message, item });
  let uncovered = 0;
  let overlap = 0;

  if (!f || typeof f !== 'object') {
    err('annotation is not an object');
    return { errors, warnings, uncovered, overlap };
  }
  if (f.schemaVersion !== 1) err(`schemaVersion must be 1, got ${String(f.schemaVersion)}`);
  if (!FACE_ID_RE.test(String(f.face))) err(`face "${String(f.face)}" is not a known tile id (1R..35V, 1SR..4SV or <game>-<expansion>-<tile>)`);
  if (f.size !== undefined && !(f.size && typeof f.size === 'object' && f.size.w > 0 && f.size.h > 0 && Number.isFinite(f.size.w) && Number.isFinite(f.size.h))) {
    err('size must be {w, h} with positive numbers');
  }
  if (!FACE_STATUSES.includes(f.status)) err(`unknown status "${String(f.status)}"`);
  for (const k of ['zones', 'doorways', 'walls', 'anchors'] as const) {
    if (!Array.isArray(f[k])) err(`${k} must be an array`);
  }
  if (!f.edges || typeof f.edges !== 'object') err('edges missing');
  if (errors.length) return { errors, warnings, uncovered, overlap };

  // ids unique across the whole face (the review file addresses items by id).
  const seen = new Set<string>();
  for (const it of [...f.zones, ...f.doorways, ...f.walls, ...f.anchors]) {
    if (!it.id || typeof it.id !== 'string') err('item without id');
    else if (seen.has(it.id)) err(`duplicate id "${it.id}"`, it.id);
    else seen.add(it.id);
  }

  // --- zones --------------------------------------------------------------
  const zoneById = new Map<string, FaceAnnotation['zones'][number]>();
  for (const z of f.zones) {
    zoneById.set(z.id, z);
    if (!ZONE_KINDS.includes(z.kind)) err(`zone kind "${String(z.kind)}"`, z.id);
    if (!Array.isArray(z.poly) || z.poly.length < 3 || !z.poly.every(isPt)) {
      err('polygon needs at least 3 numeric points', z.id);
      continue;
    }
    if (z.bulge !== undefined && !(Array.isArray(z.bulge) && z.bulge.length <= z.poly.length && z.bulge.every((b) => typeof b === 'number' && Number.isFinite(b) && Math.abs(b) <= 1.5))) {
      err('bulge must be an array with one finite number (|b| <= 1.5) per edge', z.id);
      continue;
    }
    const zf = flatPoly(z);
    if (!z.poly.every((p) => inUnit(p)) || !zf.every((p) => inUnit(p, 1e-3))) err('polygon leaves the [0,1] tile frame', z.id);
    if (polySelfIntersects(zf)) err('polygon is self-intersecting', z.id);
    if (polyArea(zf) < 0.0004) err('polygon is degenerate (area < 0.04% of the tile)', z.id);
    if (z.kind === 'room' && !z.building) err('room without a building id', z.id);
    if (z.kind !== 'room' && z.building) warn('building id on a non-room zone', z.id);
  }
  if (f.zones.length === 0) err('no zones');

  // coverage / overlap by sampling
  if (f.zones.length > 0 && f.zones.every((z) => Array.isArray(z.poly) && z.poly.every(isPt))) {
    const N = 100;
    const flats = new Map(f.zones.map((z) => [z.id, flatPoly(z)]));
    let none = 0, multi = 0;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const p: Pt = [(i + 0.5) / N, (j + 0.5) / N];
        let c = 0;
        for (const z of f.zones) if (pointInPoly(p, flats.get(z.id)!)) c++;
        if (c === 0) none++;
        else if (c > 1) multi++;
      }
    }
    uncovered = none / (N * N);
    overlap = multi / (N * N);
    const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
    if (uncovered > COVER_ERR) err(`zones leave ${pc(uncovered)} of the tile uncovered`);
    else if (uncovered > COVER_WARN) warn(`zones leave ${pc(uncovered)} of the tile uncovered`);
    if (overlap > OVERLAP_ERR) err(`zones overlap on ${pc(overlap)} of the tile`);
    else if (overlap > OVERLAP_WARN) warn(`zones overlap on ${pc(overlap)} of the tile`);
  }

  const okPoly = (id: string | null) => {
    const z = id ? zoneById.get(id) : undefined;
    return z && Array.isArray(z.poly) && z.poly.length >= 3 && z.poly.every(isPt) ? z : undefined;
  };
  const onTileBorder = (p: Pt) => p[0] < BOUNDARY_TOL || p[0] > 1 - BOUNDARY_TOL || p[1] < BOUNDARY_TOL || p[1] > 1 - BOUNDARY_TOL;

  // --- doorways -----------------------------------------------------------
  for (const d of f.doorways) {
    if (!isPt(d.a) || !isPt(d.b)) {
      err('doorway needs two numeric points a and b', d.id);
      continue;
    }
    if (!inUnit(d.a) || !inUnit(d.b)) err('doorway leaves the [0,1] tile frame', d.id);
    const len = Math.hypot(d.a[0] - d.b[0], d.a[1] - d.b[1]);
    if (len < 0.015 || len > 0.4) err(`doorway length ${len.toFixed(3)} outside 0.015..0.4`, d.id);
    // Legacy values (`street` / `room`) are read as exterior / interior.
    const storedKind = normalizeDoorwayKind(d.kind);
    if (!storedKind) err(`doorway kind "${String(d.kind)}" (expected exterior or interior)`, d.id);
    if (!Array.isArray(d.zones) || d.zones.length !== 2) {
      err('doorway needs zones [zoneA, zoneB|null]', d.id);
      continue;
    }
    const mid: Pt = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
    const za = okPoly(d.zones[0]);
    if (!za) {
      err(`doorway zone "${String(d.zones[0])}" does not exist`, d.id);
      continue;
    }
    const lies = (z: NonNullable<typeof za>) =>
      [d.a, mid, d.b].every((p) => distToPolyBoundary(p, flatPoly(z)) <= BOUNDARY_TOL);
    if (!lies(za)) err(`doorway does not lie on the boundary of zone ${za.id}`, d.id);
    if (d.zones[1] === null) {
      if (![d.a, mid, d.b].every(onTileBorder)) err('doorway with no second zone must lie on the tile border', d.id);
      // Tile border = seam doorway: the far side is the neighbouring tile. An indoor zone inside makes it interior (join rule).
      if (!isIndoorZone(za.kind)) err(`border doorway on a ${za.kind} zone: a door needs a building zone (room/corridor) on the tile-border side; a doorway from a street/open zone to the tile edge is meaningless`, d.id);
      else if (storedKind && storedKind !== 'interior') {
        // Manual override of the derivation (allowed on the tile border only): a warning, the generator still treats a seam doorway as interior.
        warn(`border doorway kind "${storedKind}" overrides the derived "interior" (a building side on a tile edge only faces another building: seam doorways are interior)`, d.id);
      }
    } else {
      const zb = okPoly(d.zones[1]);
      if (!zb) err(`doorway zone "${String(d.zones[1])}" does not exist`, d.id);
      else {
        if (zb.id === za.id) err('doorway connects a zone to itself', d.id);
        if (!lies(zb)) err(`doorway does not lie on the boundary of zone ${zb.id}`, d.id);
        const expected = deriveDoorwayKind(za.kind, zb.kind).kind;
        if (!expected) err(`doorway between two outside zones (${za.kind}|${zb.kind}): a door needs a building zone (room/corridor) on at least one side`, d.id);
        else if (storedKind && storedKind !== expected) err(`doorway kind "${storedKind}" but the zones are ${za.kind}|${zb.kind} (expected ${expected})`, d.id);
      }
    }
  }

  // --- walls --------------------------------------------------------------
  for (const w of f.walls) {
    if (!Array.isArray(w.pts) || w.pts.length < 2 || !w.pts.every(isPt)) err('wall needs at least 2 numeric points', w.id);
    else if (!w.pts.every((p) => inUnit(p))) err('wall leaves the [0,1] tile frame', w.id);
  }

  // --- anchors ------------------------------------------------------------
  for (const a of f.anchors) {
    if (!ANCHOR_KINDS.includes(a.kind)) err(`anchor kind "${String(a.kind)}"`, a.id);
    if (!isPt(a.at)) {
      err('anchor needs a numeric point', a.id);
      continue;
    }
    if (!inUnit(a.at)) err('anchor leaves the [0,1] tile frame', a.id);
    const z = okPoly(a.zone);
    if (!z) {
      err(`anchor zone "${String(a.zone)}" does not exist`, a.id);
      continue;
    }
    if (!pointInPoly(a.at, flatPoly(z), BOUNDARY_TOL)) err(`anchor is not inside its zone ${z.id}`, a.id);
    const kz = z.kind;
    if ((a.kind === 'objective' || a.kind === 'crate') && kz !== 'room') warn(`${a.kind} anchor in a ${kz} zone (expected a room)`, a.id);
    if (['car', 'street-corner', 'street-mouth'].includes(a.kind) && kz !== 'street') warn(`${a.kind} anchor in a ${kz} zone (expected a street)`, a.id);
    if (['spawn', 'exit'].includes(a.kind) && kz !== 'street' && kz !== 'open' && kz !== 'corridor') warn(`${a.kind} anchor in a ${kz} zone`, a.id);
    if (a.kind === 'street-mouth' && !onTileBorder(a.at)) err('street-mouth anchor must lie on the tile border', a.id);
    if (kz === 'blocked') err('anchor inside a blocked zone', a.id);
  }

  // --- corners --------------------------------------------------------------
  if (f.corners !== undefined && !Array.isArray(f.corners)) err('corners must be an array');
  for (const c of Array.isArray(f.corners) ? f.corners : []) {
    if (!c.id || seen.has(c.id)) err(c.id ? `duplicate id "${c.id}"` : 'corner without id', c.id);
    else seen.add(c.id);
    if (!CORNER_NAMES.includes(c.corner)) {
      err(`corner "${String(c.corner)}" is not tl/tr/br/bl`, c.id);
      continue;
    }
    if (!CORNER_KINDS.includes(c.kind)) err(`corner kind "${String(c.kind)}"`, c.id);
    if (typeof c.radius !== 'number' || !(c.radius >= 0.03 && c.radius <= 0.6)) {
      err('corner radius must be a number in 0.03..0.6', c.id);
      continue;
    }
    const want = cornerEdges(c.corner);
    if (!Array.isArray(c.edges) || c.edges.length !== 2 || !want.every((e) => c.edges.includes(e))) err(`corner ${c.corner} connects the edges ${want.join(' and ')}`, c.id);
    const cz = okPoly(c.zone);
    if (!cz) {
      err(`corner zone "${String(c.zone)}" does not exist`, c.id);
      continue;
    }
    if (cz.kind !== 'street') err(`corner zone ${cz.id} must be a street zone (is ${cz.kind})`, c.id);
    const [cx, cy] = cornerPoint(c.corner);
    const diagAt = (d: number): Pt => [cx === 0 ? d : 1 - d, cy === 0 ? d : 1 - d];
    const czFlat = flatPoly(cz);
    const inside = c.radius * Math.SQRT1_2 * 0.45;
    const outside = c.radius * Math.SQRT1_2 * 1.12;
    if (!pointInPoly(diagAt(inside), czFlat, 0.002)) err(`the bend is not inside zone ${cz.id} (the corner area must belong to the street zone)`, c.id);
    // a bend connects both edges: street along [0, radius] of each
    for (const e of want) {
      const span = cornerSpanOn(c.corner, e, c.radius)!;
      const share = edgeKindShare(f, e, span[0], span[1], 'street');
      if (share < 0.85) err(`edge ${e} is street along only ${(share * 100).toFixed(0)}% of the bend (${span[0].toFixed(2)}..${span[1].toFixed(2)})`, c.id);
    }
    if (c.kind === 'closed-round') {
      // closed: the bend zone itself must end at the kerb; what lies outside it is pavement, i.e. another street zone
      if (pointInPoly(diagAt(outside), czFlat)) err(`closed-round corner: street continues past the kerb as one zone (zone ${cz.id} must end at the arc)`, c.id);
      else {
        const oz = f.zones.find((z) => pointInPoly(diagAt(outside), flatPoly(z)));
        if (oz && oz.kind !== 'street') warn(`closed-round corner: outside the kerb should be street (pavement / sidewalk), zone ${oz.id} is ${oz.kind}`, c.id);
      }
      if (!(cz.bulge ?? []).some((b) => Math.abs(Math.abs(b) - Math.tan(Math.PI / 8)) < 0.05)) warn('closed-round corner: the street zone has no quarter-circle kerb edge', c.id);
    } else if (!pointInPoly(diagAt(outside), czFlat, 0.002)) {
      warn('open corner: the street zone does not extend past the corner radius', c.id);
    }
  }

  // --- edge connectors ------------------------------------------------------
  for (const e of EDGE_NAMES) {
    const spans = f.edges[e];
    const item = `edge:${e}`;
    if (!Array.isArray(spans) || spans.length === 0) {
      err(`edge ${e} has no spans`, item);
      continue;
    }
    let pos = 0;
    let bad = false;
    for (const s of spans) {
      if (!ZONE_KINDS.includes(s.kind)) err(`edge ${e}: span kind "${String(s.kind)}"`, item);
      if (typeof s.from !== 'number' || typeof s.to !== 'number' || s.to <= s.from) {
        err(`edge ${e}: span ${String(s.from)}..${String(s.to)} is empty or reversed`, item);
        bad = true;
        break;
      }
      if (Math.abs(s.from - pos) > SPAN_TOL) {
        err(`edge ${e}: ${s.from > pos ? 'gap' : 'overlap'} at ${pos.toFixed(3)} (next span starts at ${s.from.toFixed(3)})`, item);
        bad = true;
        break;
      }
      pos = s.to;
    }
    if (!bad && Math.abs(pos - 1) > SPAN_TOL) err(`edge ${e}: spans end at ${pos.toFixed(3)}, not 1`, item);
    if (!bad && f.zones.length > 0) {
      const mism = edgeDisagreement(f, e);
      if (mism > 0.3) warn(`edge ${e}: connector kinds disagree with the zones along ${(mism * 100).toFixed(0)}% of the edge`, item);
    }
  }

  return { errors, warnings, uncovered, overlap };
}

/** Fraction of `[from, to]` of an edge where the connector kind is `kind`. */
function edgeKindShare(f: FaceAnnotation, edge: EdgeName, from: number, to: number, kind: ZoneKind): number {
  const N = 20;
  let ok = 0;
  for (let i = 0; i < N; i++) {
    const t = from + ((i + 0.5) / N) * (to - from);
    if (f.edges[edge]?.find((s) => t >= s.from && t <= s.to)?.kind === kind) ok++;
  }
  return ok / N;
}

/** Kind of the zone just inside the edge at parameter t, or null when no zone covers it. */
export function zoneKindAtEdge(f: FaceAnnotation, edge: EdgeName, t: number): ZoneKind | null {
  const d = 0.004;
  const p: Pt = edge === 'top' ? [t, d] : edge === 'bottom' ? [t, 1 - d] : edge === 'left' ? [d, t] : [1 - d, t];
  for (const z of f.zones) if (Array.isArray(z.poly) && z.poly.every(isPt) && pointInPoly(p, flatPoly(z))) return z.kind;
  return null;
}

/** Fraction of the edge where the declared connector kind differs from the zone kind just inside it. */
export function edgeDisagreement(f: FaceAnnotation, edge: EdgeName): number {
  const N = 50;
  let bad = 0;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const span = f.edges[edge].find((s) => t >= s.from && t <= s.to);
    const k = zoneKindAtEdge(f, edge, t);
    if (k && span && span.kind !== k) bad++;
  }
  return bad / N;
}
