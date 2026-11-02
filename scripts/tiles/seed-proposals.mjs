// Seeds scripts/tiles/proposals/<face>.json for every 2E face from the legacy 3x3 data
// (src/data/tileZones.ts + tileDoors.ts) plus per-face grid-line refinements read from the art
// (scripts/tiles/seed-refinements.json). Run: node scripts/tiles/seed-proposals.mjs [--force] [faces...]
// It never overwrites an existing proposal unless --force (proposals may have been revised by hand/AI).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TILE_ZONES } from '../../src/data/tileZones.ts';
import { TILE_DOORS } from '../../src/data/tileDoors.ts';
import { distToPolyBoundary, pointInPoly, polyArea, polyCentroid } from '../../src/data/tileAnnotations/geometry.ts';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, 'proposals');
mkdirSync(OUT, { recursive: true });
const refinements = JSON.parse(readFileSync(join(here, 'seed-refinements.json'), 'utf8'));
const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));

const r3 = (v) => Math.round(v * 1000) / 1000;
const DIR = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
const EDGES = ['top', 'right', 'bottom', 'left'];

function tracePolys(cells) {
  // cells: Set of "r,c". Returns closed vertex loops [[c,r],...] in grid-vertex space.
  const has = (r, c) => cells.has(`${r},${c}`);
  const out = new Map();
  const add = (a, b) => {
    const k = `${a[0]},${a[1]}`;
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(b);
  };
  for (const key of cells) {
    const [r, c] = key.split(',').map(Number);
    if (!has(r - 1, c)) add([c, r], [c + 1, r]);
    if (!has(r, c + 1)) add([c + 1, r], [c + 1, r + 1]);
    if (!has(r + 1, c)) add([c + 1, r + 1], [c, r + 1]);
    if (!has(r, c - 1)) add([c, r + 1], [c, r]);
  }
  const loops = [];
  while (out.size) {
    const [k0] = out.keys();
    const start = k0.split(',').map(Number);
    const loop = [start];
    let cur = start;
    for (;;) {
      const k = `${cur[0]},${cur[1]}`;
      const nexts = out.get(k);
      if (!nexts) break;
      const nxt = nexts.shift();
      if (nexts.length === 0) out.delete(k);
      if (nxt[0] === start[0] && nxt[1] === start[1]) break;
      loop.push(nxt);
      cur = nxt;
    }
    loops.push(loop);
  }
  return loops;
}

function simplify(pts) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  return out;
}

function seed(face) {
  const z = TILE_ZONES[face];
  const ref = refinements[face] ?? {};
  const xs = [0, ...(ref.x ?? [1 / 3, 2 / 3]), 1];
  const ys = [0, ...(ref.y ?? [1 / 3, 2 / 3]), 1];
  const vx = (i) => r3(xs[i]);
  const vy = (j) => r3(ys[j]);
  const zones = [];
  const cellZone = {}; // "r,c" -> zone id
  const notes = [];
  const bId = (b) => (b ? b.replace(`${face}-`, '') : undefined);

  // rooms: union per room id
  const roomCells = new Map();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (z.cells[r][c] === 'room') {
      const id = z.rooms[r][c];
      if (!roomCells.has(id)) roomCells.set(id, { building: z.buildings[r][c], cells: new Set() });
      roomCells.get(id).cells.add(`${r},${c}`);
    }
  }
  const roomLoops = [];
  for (const [rid, info] of roomCells) {
    const loops = tracePolys(info.cells);
    const letter = rid.replace(`${face}-`, '');
    if (loops.length === 1) {
      const poly = simplify(loops[0]).map(([c, r]) => [vx(c), vy(r)]);
      zones.push({ id: `room-${letter}`, kind: 'room', building: bId(info.building), poly });
      for (const k of info.cells) cellZone[k] = `room-${letter}`;
      roomLoops.push(poly);
    } else {
      notes.push(`room ${letter} had a hole or pinch in the 3x3 grid and was split per cell`);
      for (const k of info.cells) {
        const [r, c] = k.split(',').map(Number);
        const id = `room-${letter}${r}${c}`;
        zones.push({ id, kind: 'room', building: bId(info.building), poly: [[vx(c), vy(r)], [vx(c + 1), vy(r)], [vx(c + 1), vy(r + 1)], [vx(c), vy(r + 1)]] });
        cellZone[k] = id;
        roomLoops.push(zones.at(-1).poly);
      }
    }
  }
  // streets / open / blocked: one zone per grid cell
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const k = `${r},${c}`;
    if (cellZone[k]) continue;
    const kind = z.cells[r][c] === 'blocked' ? 'blocked' : z.open[r][c] ? 'open' : 'street';
    const id = `${kind === 'street' ? 's' : kind === 'open' ? 'o' : 'x'}${r}${c}`;
    zones.push({ id, kind, poly: [[vx(c), vy(r)], [vx(c + 1), vy(r)], [vx(c + 1), vy(r + 1)], [vx(c), vy(r + 1)]] });
    cellZone[k] = id;
  }
  const zoneOf = (id) => zones.find((q) => q.id === id);
  const zoneAt = (p) => zones.find((q) => pointInPoly(p, q.poly));

  // walls: closed outline of every room polygon
  const walls = roomLoops.map((poly, i) => ({ id: `wall-${i + 1}`, pts: [...poly, poly[0]] }));

  // doorways
  const doorways = [];
  let skipped = 0;
  (TILE_DOORS[face] ?? []).forEach((d) => {
    const zid = cellZone[`${d.room[0]},${d.room[1]}`];
    const rz = zid && zoneOf(zid);
    if (!rz || rz.kind !== 'room') { skipped++; return; }
    const n = DIR[d.wall];
    let best = null;
    for (let i = 0; i < rz.poly.length; i++) {
      const a = rz.poly[i], b = rz.poly[(i + 1) % rz.poly.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const len = Math.hypot(ex, ey);
      if (len < 1e-9) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const s of [1, -1]) {
        const nx = (s * ey) / len, ny = (-s * ex) / len;
        if (nx * n[0] + ny * n[1] < 0.9) continue;
        if (pointInPoly([mid[0] + nx * 0.004, mid[1] + ny * 0.004], rz.poly)) continue; // not outward
        // distance from door centre to the edge segment
        const t = Math.max(0, Math.min(1, ((d.fx - a[0]) * ex + (d.fy - a[1]) * ey) / (len * len)));
        const dist = Math.hypot(d.fx - (a[0] + t * ex), d.fy - (a[1] + t * ey));
        if (!best || dist < best.dist) best = { a, b, len, ex, ey, dist, n: [nx, ny] };
      }
    }
    if (!best || best.dist > 0.12) { skipped++; return; }
    const ux = best.ex / best.len, uy = best.ey / best.len;
    const tc = (d.fx - best.a[0]) * ux + (d.fy - best.a[1]) * uy;
    let half = Math.min(0.04, best.len / 2);
    let c = Math.max(half, Math.min(best.len - half, tc));
    {
      // Keep the whole doorway on ONE neighbour zone: find the run of the wall around the door centre
      // whose far side is the zone just past the door centre, and fit the doorway inside it.
      const farAt = (t) => zoneAt([best.a[0] + ux * t + best.n[0] * 0.012, best.a[1] + uy * t + best.n[1] * 0.012])?.id ?? null;
      const target = farAt(c);
      let lo = c, hi = c;
      while (lo > 0.0001 && farAt(Math.max(0, lo - 0.004)) === target) lo = Math.max(0, lo - 0.004);
      while (hi < best.len - 0.0001 && farAt(Math.min(best.len, hi + 0.004)) === target) hi = Math.min(best.len, hi + 0.004);
      if (hi - lo < 2 * half) {
        half = Math.max(0.01, (hi - lo) / 2);
        c = (hi + lo) / 2;
      } else c = Math.max(lo + half, Math.min(hi - half, c));
    }
    const pa = [r3(best.a[0] + ux * (c - half)), r3(best.a[1] + uy * (c - half))];
    const pb = [r3(best.a[0] + ux * (c + half)), r3(best.a[1] + uy * (c + half))];
    const mid = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
    const probe = [mid[0] + best.n[0] * 0.012, mid[1] + best.n[1] * 0.012];
    let other = null;
    if (probe[0] >= 0 && probe[0] <= 1 && probe[1] >= 0 && probe[1] <= 1) {
      other = zoneAt(probe)?.id ?? null;
      if (other === rz.id) other = null;
    }
    if (doorways.some((q) => q.zones[0] === rz.id && q.zones[1] === other && Math.hypot(q.a[0] - pa[0], q.a[1] - pa[1]) < 0.06)) return;
    const oz = other && zoneOf(other);
    doorways.push({ id: `door-${doorways.length + 1}`, a: pa, b: pb, zones: [rz.id, other], kind: oz && oz.kind === 'room' ? 'interior' : 'exterior' });
  });
  if (skipped) notes.push(`${skipped} legacy doorway(s) could not be snapped to a room wall and were dropped`);

  // edge connectors: from the cells along each edge (exact grid-line positions), unless the legacy data
  // declares a thin street strip along the edge that the refined grid does not represent.
  const kindOfCell = (r, c) => zoneOf(cellZone[`${r},${c}`]).kind;
  const edges = {};
  for (const e of EDGES) {
    const idx = e === 'top' ? [[0, 0], [0, 1], [0, 2]] : e === 'bottom' ? [[2, 0], [2, 1], [2, 2]] : e === 'left' ? [[0, 0], [1, 0], [2, 0]] : [[0, 2], [1, 2], [2, 2]];
    const bounds = e === 'top' || e === 'bottom' ? xs : ys;
    let spans = idx.map(([r, c], i) => ({ from: r3(bounds[i]), to: r3(bounds[i + 1]), kind: kindOfCell(r, c) }));
    const stripDeclared = z.edgeStreets.includes(e);
    if (stripDeclared && !ref.stripsRepresented && !spans.every((s) => s.kind === 'street')) {
      spans = [{ from: 0, to: 1, kind: 'street' }];
      notes.push(`${e} edge: legacy edgeStreets declares a street strip along it that the zones do not represent; connector set to street for the whole edge`);
    }
    const merged = [];
    for (const s of spans) {
      if (merged.length && merged.at(-1).kind === s.kind) merged.at(-1).to = s.to;
      else merged.push({ ...s });
    }
    edges[e] = merged;
  }

  // anchors
  const anchors = [];
  const aid = (k) => `${k}-${anchors.filter((a) => a.kind === k).length + 1}`;
  const addAnchor = (kind, at, zone, extra = {}) => {
    at = [r3(at[0]), r3(at[1])];
    const zz = zone ?? zoneAt(at)?.id;
    if (zz) anchors.push({ id: aid(kind), kind, at, zone: zz, ...extra });
  };
  for (const e of EDGES) {
    for (const s of edges[e]) {
      if (s.kind !== 'street') continue;
      const m = (s.from + s.to) / 2;
      const at = e === 'top' ? [m, 0] : e === 'bottom' ? [m, 1] : e === 'left' ? [0, m] : [1, m];
      const inside = e === 'top' ? [m, 0.01] : e === 'bottom' ? [m, 0.99] : e === 'left' ? [0.01, m] : [0.99, m];
      addAnchor('street-mouth', at, zoneAt(inside)?.id);
    }
  }
  const first = (e) => edges[e][0].kind === 'street';
  const last = (e) => edges[e].at(-1).kind === 'street';
  const corners = [
    [first('top') && first('left'), [0.05, 0.05]],
    [last('top') && first('right'), [0.95, 0.05]],
    [last('bottom') && last('right'), [0.95, 0.95]],
    [first('bottom') && last('left'), [0.05, 0.95]],
  ];
  for (const [ok, at] of corners) if (ok) addAnchor('street-corner', at);
  const rooms = zones.filter((q) => q.kind === 'room');
  const inner = (q) => {
    const c = polyCentroid(q.poly);
    if (pointInPoly(c, q.poly) && distToPolyBoundary(c, q.poly) > 0.02) return c;
    let best = null, bd = -1;
    for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
      const p = [i / 40, j / 40];
      if (!pointInPoly(p, q.poly)) continue;
      const dd = distToPolyBoundary(p, q.poly);
      if (dd > bd) { bd = dd; best = p; }
    }
    return best ?? c;
  };
  for (const q of rooms) addAnchor('objective', inner(q), q.id);
  const bigRoom = [...rooms].sort((a, b) => polyArea(b.poly) - polyArea(a.poly))[0];
  if (bigRoom) {
    const c = inner(bigRoom);
    addAnchor('crate', [c[0] + 0.05 < 1 ? c[0] + 0.05 : c[0] - 0.05, c[1]], bigRoom.id);
    const a = anchors.at(-1);
    if (a && !pointInPoly(a.at, bigRoom.poly)) a.at = [r3(c[0]), r3(c[1])];
  }
  const asphalt = zones.filter((q) => q.kind === 'street');
  if (asphalt.length) {
    const pick = [...asphalt].sort((a, b) => polyArea(b.poly) - polyArea(a.poly))[0];
    addAnchor('start', polyCentroid(pick.poly), pick.id);
    const long = asphalt.map((q) => {
      const xsq = q.poly.map((p) => p[0]), ysq = q.poly.map((p) => p[1]);
      const w = Math.max(...xsq) - Math.min(...xsq), h = Math.max(...ysq) - Math.min(...ysq);
      return { q, ratio: Math.max(w, h) / Math.min(w, h), rot: w > h ? 90 : 0 };
    }).sort((a, b) => b.ratio - a.ratio)[0];
    if (long && long.ratio >= 1.5) addAnchor('car', polyCentroid(long.q.poly), long.q.id, { rotation: long.rot });
  }

  const refined = !!(ref.x || ref.y);
  const baseNote = refined
    ? `Zone boundaries: 3x3 grid with grid lines moved to the real wall positions read from the art${ref.note ? ` (${ref.note})` : ''}.`
    : 'Zone boundaries: legacy 3x3 grid at thirds, NOT checked against the real building outlines.';
  const text = [
    baseNote,
    'Doorways: legacy tileDoors.ts data (official detections + eyeballed hi-res art) snapped to the nearest room wall.',
    'Anchors: machine-derived (street-mouth/street-corner from the edge connectors, objective = one per room, crate = biggest room, start = biggest asphalt zone, car = elongated asphalt zone); spawn/exit anchors not seeded.',
    ref.confidenceNote ?? (refined ? '' : 'Review the zone polygons first.'),
    z.notes ? `Legacy note: ${z.notes}` : '',
    ...notes,
  ].filter(Boolean).join(' ');

  return {
    schemaVersion: 1,
    face,
    status: 'proposed',
    revision: 1,
    confidence: ref.confidence ?? 'low',
    notes: text,
    zones,
    doorways,
    walls,
    anchors,
    edges,
  };
}

/** Collapse [x, y] points onto one line. */
const compact = (t) => t.replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]');

let n = 0;
for (const face of Object.keys(TILE_ZONES)) {
  if (only.length && !only.includes(face)) continue;
  const file = join(OUT, `${face}.json`);
  if (existsSync(file) && !force) continue;
  writeFileSync(file, compact(JSON.stringify(seed(face), null, 1)) + '\n');
  n++;
}
console.log(`seeded ${n} proposal(s) into ${OUT}`);
