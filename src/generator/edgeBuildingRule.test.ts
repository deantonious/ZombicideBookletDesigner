import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { buildAnnotations } from '../data/tileAnnotations/build';
import { rotatedConnectors } from '../data/tileAnnotations/rotate';
import type { EdgeSpan, FaceAnnotation } from '../data/tileAnnotations/types';
import { LIBRARY_ONLY_TILES, rotatedCells, rotatedEdgeStreets, TILE_ZONES } from '../data/tileZones';
import { BUILDING_CLASH_TOL, connectorsJoin, isFlushWallPair, isIndoorSpan, setAnnotationSource } from './annotations';
import { edgesCompatible, tileAdjacencies } from './connections';
import { eligibleProceduralTiles, generateMap } from './mapGenerator';
import { createRng } from './rng';
import { zoneAt } from './testSupport';
import { GRID_SIZE } from '../data/mapGeometry';

/**
 * The building rule (user rule 2): a street side never touches a building room wall. Building sides (room/corridor spans on a
 * tile edge) must touch another building side or nothing (board edge, hole of an irregular shape); outside spans (street,
 * open ground) face outside spans. See docs/architecture/tile-road-connectivity.md (rule history).
 */
const S = (from: number, to: number): EdgeSpan => ({ from, to, kind: 'street' });
const R = (from: number, to: number): EdgeSpan => ({ from, to, kind: 'room' });
const C = (from: number, to: number): EdgeSpan => ({ from, to, kind: 'corridor' });
const O = (from: number, to: number): EdgeSpan => ({ from, to, kind: 'open' });

describe('building rule: annotated connectors', () => {
  it('joins building to building and outside to outside', () => {
    expect(connectorsJoin([R(0, 1)], [R(0, 1)], 0)).toBe(true);
    expect(connectorsJoin([R(0, 1)], [C(0, 1)], 0)).toBe(true); // a corridor is indoor too
    expect(connectorsJoin([S(0, 1)], [S(0, 1)], 0)).toBe(true);
    expect(connectorsJoin([S(0, 0.3), R(0.3, 0.7), S(0.7, 1)], [S(0, 0.3), R(0.3, 0.7), S(0.7, 1)], 0)).toBe(true);
    expect(isIndoorSpan('room') && isIndoorSpan('corridor') && !isIndoorSpan('street') && !isIndoorSpan('open')).toBe(true);
  });
  it('rejects a street or open ground span facing a building span', () => {
    expect(connectorsJoin([R(0, 1)], [S(0, 1)], 0)).toBe(false);
    expect(connectorsJoin([R(0, 1)], [O(0, 1)], 0)).toBe(false);
    expect(connectorsJoin([C(0, 1)], [S(0, 1)], 0)).toBe(false);
    // a street ending at a building corner is NOT tolerated any more (it was, within 20% of the overlap's ends)
    expect(connectorsJoin([S(0, 0.85), R(0.85, 1)], [S(0, 0.6), R(0.6, 1)], 0)).toBe(false);
    expect(connectorsJoin([S(0, 0.7), R(0.7, 1)], [S(0, 0.5), R(0.5, 1)], 0)).toBe(false);
  });
  it('tolerates only art slop (<= 3% of the overlap)', () => {
    expect(BUILDING_CLASH_TOL).toBeLessThanOrEqual(0.03);
    expect(connectorsJoin([S(0, 0.3), R(0.3, 1)], [S(0, 0.31), R(0.31, 1)], 0)).toBe(true);
    expect(connectorsJoin([S(0, 0.3), R(0.3, 1)], [S(0, 0.4), R(0.4, 1)], 0)).toBe(false);
  });
  it('only the overlap counts: a building side may face nothing (half-offset neighbour)', () => {
    // b is shifted half a tile along the edge: only the lower half of a (street) overlaps it, a's building half faces nothing.
    expect(connectorsJoin([R(0, 0.5), S(0.5, 1)], [S(0, 1)], 0.5)).toBe(true);
    // ... but when the overlapping half is the building one, the street of b faces it
    expect(connectorsJoin([S(0, 0.5), R(0.5, 1)], [S(0, 1)], 0.5)).toBe(false);
  });
  it('keeps the single measured exception, only for the measured face pair (26R/22R)', () => {
    // wm-38 26R/22R: 40% building on one side, a full street strip on the other. The flag is set only for that face pair.
    expect(isFlushWallPair('26R', '22R') && isFlushWallPair('22R', '26R')).toBe(true);
    expect(isFlushWallPair('3R', '7R') || isFlushWallPair('26R', '7R') || isFlushWallPair('26V', '22R')).toBe(false);
    expect(connectorsJoin([S(0, 0.6), R(0.6, 1)], [S(0, 1)], 0, true)).toBe(true);
    // ... never for any other pair (3R's shop band against 7R's street was the user's bug) ...
    expect(connectorsJoin([S(0, 0.6), R(0.6, 1)], [S(0, 1)], 0)).toBe(false);
    expect(connectorsJoin([S(0, 0.3), R(0.3, 0.695), S(0.695, 1)], [S(0, 1)], 0)).toBe(false);
    // ... and even for it, not a majority-building edge, nor against another partial edge
    expect(connectorsJoin([S(0, 0.3), R(0.3, 1)], [S(0, 1)], 0, true)).toBe(false);
    expect(connectorsJoin([S(0, 0.6), R(0.6, 1)], [S(0, 0.8), R(0.8, 1)], 0, true)).toBe(false);
  });
});

describe('building rule: legacy 3x3 fallback', () => {
  // Forced fallback: the 3x3 rule applies only where a tile has no approved annotation, so test it with none.
  beforeAll(() => setAnnotationSource({}));
  afterAll(() => setAnnotationSource(null));
  const names = Object.keys(TILE_ZONES).filter((n) => !/^(10|11|12|13|14|15)[RV]$/.test(n));
  const rotations = [0, 90, 180, 270] as const;
  const colOf = (n: string, r: 0 | 90 | 180 | 270, col: 0 | 2) => rotatedCells(n, r).map((row) => row[col]);

  it('never joins a room cell to a street/open cell across a seam, except the documented thin-strip cases', () => {
    let accepted = 0;
    let withClash = 0;
    for (const a of names) for (const b of names) for (const ra of rotations) for (const rb of rotations) {
      if (!edgesCompatible({ tileName: a, rotation: ra }, 'right', { tileName: b, rotation: rb }, 'left', 0)) continue;
      accepted++;
      const ca = colOf(a, ra, 2);
      const cb = colOf(b, rb, 0);
      const stripA = rotatedEdgeStreets(a, ra).includes('right');
      const stripB = rotatedEdgeStreets(b, rb).includes('left');
      const clash = [0, 1, 2].filter((i) => (ca[i].kind === 'room') !== (cb[i].kind === 'room')).length;
      if (clash === 0) continue;
      withClash++;
      if (stripA || stripB) {
        // A declared strip hugs the edge (street along all of it even where the cell reads room): at most one cell of the other
        // edge may be a building flush against it (rule 2), or both edges are strips (thin-strip art).
        if (!(stripA && stripB)) {
          const nonStrip = stripA ? cb : ca;
          expect(nonStrip.filter((c) => c.kind === 'room').length, `${a}@${ra} / ${b}@${rb}`).toBeLessThanOrEqual(1);
        }
      } else {
        // Only the 3x3 artefact of an inset building (Fort Hendrix 19R/21R): corner cells, room-room in the middle.
        expect(ca[1].kind === 'room' && cb[1].kind === 'room', `${a}@${ra} / ${b}@${rb}`).toBe(true);
        expect(clash).toBeLessThanOrEqual(2);
      }
    }
    expect(accepted).toBeGreaterThan(1000);
    // (Most accepted pairs involve a declared strip: the raw cells under a thin strip often read "room", the strip decides.)
    expect(withClash).toBeGreaterThan(0);
  });

  it('a lone tile has no adjacency, so a building side facing the board edge is never checked', () => {
    expect(tileAdjacencies([{ gridX: 0, gridY: 0 }])).toEqual([]);
  });
});

describe('building rule on generated boards (annotation path)', () => {
  it('a seam never puts a building against outside along more than the documented 40% strip exception', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
    let adjacencies = 0;
    let annotatedPairs = 0;
    for (let seed = 0; seed < 60; seed++) {
      const tiles = generateMap({ cols: 3, rows: 3, allowedTiles: allowed, rng: createRng(`seam-${seed}`), minMouths: 2 });
      if (!tiles) continue;
      for (const t of tiles) for (const u of tiles) {
        const right = u.gridX === t.gridX + 1 && u.gridY === t.gridY;
        const below = u.gridY === t.gridY + 1 && u.gridX === t.gridX;
        if (!right && !below) continue;
        adjacencies++;
        let clash = 0;
        let n = 0;
        let bothAnnotated = true;
        for (let k = 1; k < 40; k++) {
          const f = k / 40;
          const p = right ? [u.gridX * GRID_SIZE, (t.gridY + f) * GRID_SIZE] : [(t.gridX + f) * GRID_SIZE, u.gridY * GRID_SIZE];
          const d = right ? [1, 0] : [0, 1];
          const a = zoneAt(tiles, p[0] - d[0], p[1] - d[1]);
          const b = zoneAt(tiles, p[0] + d[0], p[1] + d[1]);
          if (!a || !b || a.kind === 'blocked' || b.kind === 'blocked') continue;
          bothAnnotated &&= a.annotated && b.annotated;
          n++;
          if (a.room !== b.room) clash++;
        }
        if (!bothAnnotated || n === 0) continue;
        annotatedPairs++;
        // The join rule tolerates a full street strip beside an edge that is at most 40% building (wm-38 26R/22R) and 3% art slop.
        expect(clash / n, `${t.tileName}@${t.rotation} | ${u.tileName}@${u.rotation}`).toBeLessThanOrEqual(0.45);
      }
    }
    expect(adjacencies).toBeGreaterThan(200);
    expect(annotatedPairs).toBeGreaterThan(50);
  });
});

describe('official joins vs the building rule (report)', () => {
  const files = import.meta.glob<FaceAnnotation>('../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
  const proposals: Record<string, FaceAnnotation> = {};
  for (const [path, ann] of Object.entries(files)) {
    const id = path.replace(/^.*\/(.+)\.json$/, '$1');
    if (!id.includes('-')) proposals[id] = ann;
  }
  const faces = buildAnnotations(proposals, {}, { includeProposed: true }).faces;
  const isIn = (k: string) => k === 'room' || k === 'corridor';

  it('measures how many of the 512 official joins clash building-vs-outside (annotated spans and 3x3 cells)', () => {
    const N = 200;
    let joins = 0;
    let none = 0;
    let slop = 0;
    const big: string[] = [];
    const fb: string[] = [];
    for (const m of MISSION_LIBRARY.filter((x) => x.mapReady && x.source !== 'udo' && x.source !== 'classic' && !x.tiles.some((t) => LIBRARY_ONLY_TILES.has(t.tileName) || t.tileName.startsWith('classic-')))) {
     for (const tiles of [m.tiles, ...(m.extraMaps ?? []).map((e) => e.tiles)]) {
      for (const a of tileAdjacencies(tiles)) {
        joins++;
        const A = tiles[a.a];
        const B = tiles[a.b];
        const ca = rotatedConnectors(faces[A.tileName], A.rotation)[a.aEdge];
        const cb = rotatedConnectors(faces[B.tileName], B.rotation)[a.bEdge];
        const lo = Math.max(0, a.offset);
        const hi = Math.min(1, 1 + a.offset);
        const at = (sp: EdgeSpan[], v: number) => sp.find((s) => v >= s.from && v <= s.to)?.kind ?? 'open';
        let bad = 0;
        for (let i = 0; i < N; i++) {
          const v = lo + ((i + 0.5) / N) * (hi - lo);
          if (isIn(at(ca, v)) !== isIn(at(cb, v - a.offset))) bad++;
        }
        if (bad === 0) none++;
        else if (bad / N <= BUILDING_CLASH_TOL) slop++;
        else big.push(`${m.id} ${A.tileName}@${A.rotation} ${a.aEdge} / ${B.tileName}@${B.rotation} ${a.bEdge}: ${((100 * bad) / N).toFixed(0)}%`);
        // 3x3 cells
        const cells = (n: string, r: 0 | 90 | 180 | 270, e: string) => {
          const g = rotatedCells(n, r);
          return e === 'top' ? g[0] : e === 'bottom' ? g[2] : e === 'left' ? g.map((x) => x[0]) : g.map((x) => x[2]);
        };
        const ea = cells(A.tileName, A.rotation, a.aEdge);
        const eb = cells(B.tileName, B.rotation, a.bEdge);
        const u = Math.round(a.offset * 6);
        let clash = 0;
        for (let s = Math.max(0, u); s < Math.min(6, 6 + u); s++) if ((ea[Math.floor(s / 2)].kind === 'room') !== (eb[Math.floor((s - u) / 2)].kind === 'room')) clash++;
        if (clash) fb.push(`${m.id} ${A.tileName}@${A.rotation} ${a.aEdge} / ${B.tileName}@${B.rotation}: ${clash}/6 sub-slots`);
      }
     }
    }
    console.log(
      `building rule on ${joins} official joins (annotated spans): ${none} clash-free, ${slop} with <= ${BUILDING_CLASH_TOL * 100}% slop, ${big.length} real: ${big.join('; ')}\n` +
        `3x3 cells: ${fb.length} joins have a room cell facing a non-room cell (all pass through the strip / thin-strip allowances): ${fb.join('; ')}`,
    );
    expect(joins).toBe(512);
    expect(none + slop + big.length).toBe(512);
    // The only real one is wm-38 26R/22R (checked against the printed map: the bed room of 26R touches the neighbour's street strip).
    // Plus three in wm-46 (Rio park board, map-ready since the vision pass): its tiles were checked by correlation at their printed cells, the
    // picture itself puts a building strip against open ground there.
    expect(big).toEqual([
      expect.stringContaining('wm-38 26R@0 right / 22R@180 left'),
      expect.stringContaining('wm-46 28V@90 bottom / 25V@90 top'),
      expect.stringContaining('wm-46 25V@90 bottom / 23V@0 top'),
      expect.stringContaining('wm-46 27V@270 bottom / 7R@270 top'),
    ]);
    // The 3x3 clashes all involve a declared street strip or the inset-building artefact (Fort Hendrix 21R/19R...): 5 joins.
    expect(fb.length).toBe(8);
  });
});
