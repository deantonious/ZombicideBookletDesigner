import { afterAll, describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../data/mapGeometry';
import { rotatedCells, rotatedEdgeStreets } from '../data/tileZones';
import type { PlacedTile, TileRotation } from '../data/types';
import { approvedAnnotation, connectorsJoin, isFlushWallPair, setAnnotationSource } from './annotations';
import { edgesCompatible, tileAdjacencies } from './connections';
import { eligibleProceduralTiles, generateMap, rectangleShape } from './mapGenerator';
import { createRng } from './rng';
import { shapesInRange } from './shapes';
import { zoneAt } from './testSupport';

/**
 * The building rule on EVERY seam of generated boards, aligned and half-offset (irregular / brick / diagonal shapes alike): across any
 * seam a building side (room/corridor) touches a building side or nothing, never a street or open ground. Two checkers:
 * - annotation path: samples the real zone on both sides of every shared seam segment (`zoneAt`: annotated polygon, else 3x3 cell) for
 *   every pair where at least one face is annotated (annotated<->annotated and the mixed annotated<->3x3 seams);
 * - forced fallback (no annotations): the 3x3 cells with the documented thin-strip / inset-building allowances.
 * Regression: a staggered 7R@180 | 3R@180 | 2V@180 layout used to be accepted (3R's shop band flush against 7R's street strip).
 */
const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);

function boards(): PlacedTile[][] {
  const shapes = [
    rectangleShape(2, 2),
    rectangleShape(3, 3),
    ...shapesInRange({ minCols: 2, minRows: 2, maxCols: 4, maxRows: 4, kind: 'irregular' }).filter((_, i) => i % 4 === 0),
  ];
  const out: PlacedTile[][] = [];
  shapes.forEach((shape, si) => {
    for (let seed = 0; seed < 3; seed++) {
      const tiles = generateMap({ shape, allowedTiles: ALLOWED, rng: createRng(`seam-rule-${si}-${seed}`), minMouths: 2 });
      if (tiles) out.push(tiles);
    }
  });
  return out;
}

/** Share of the shared seam segment where a building side meets a non-building side (real zones). */
function realClash(tiles: PlacedTile[], adj: ReturnType<typeof tileAdjacencies>[number]): number {
  const A = tiles[adj.a];
  const B = tiles[adj.b];
  const lo = Math.max(0, adj.offset);
  const hi = Math.min(1, 1 + adj.offset);
  const right = adj.aEdge === 'right';
  let clash = 0;
  let n = 0;
  for (let i = 0; i < 100; i++) {
    const t = lo + ((i + 0.5) / 100) * (hi - lo);
    const px = right ? B.gridX * GRID_SIZE : (A.gridX + t) * GRID_SIZE;
    const py = right ? (A.gridY + t) * GRID_SIZE : B.gridY * GRID_SIZE;
    const z1 = zoneAt(tiles, px - (right ? 1 : 0), py - (right ? 0 : 1));
    const z2 = zoneAt(tiles, px + (right ? 1 : 0), py + (right ? 0 : 1));
    if (!z1 || !z2) continue;
    n++;
    if (z1.room !== z2.room) clash++;
  }
  return n ? clash / n : 0;
}

describe('building rule on every seam of generated boards', () => {
  afterAll(() => setAnnotationSource(null));

  it('annotation path: no building meets a street/open side, aligned or half-offset (26R/22R excepted)', () => {
    setAnnotationSource(null);
    let seams = 0;
    let offsetSeams = 0;
    let mixed = 0;
    const bad: string[] = [];
    const all = boards();
    for (const tiles of all) {
      for (const adj of tileAdjacencies(tiles)) {
        const A = tiles[adj.a];
        const B = tiles[adj.b];
        const nAnn = Number(!!approvedAnnotation(A.tileName)) + Number(!!approvedAnnotation(B.tileName));
        if (nAnn === 0) continue; // pure 3x3 pairs: see the fallback test
        seams++;
        if (adj.offset !== 0) offsetSeams++;
        if (nAnn === 1) mixed++;
        const limit = isFlushWallPair(A.tileName, B.tileName) ? 0.45 : 0.05;
        const c = realClash(tiles, adj);
        if (c > limit) bad.push(`${A.tileName}@${A.rotation}(${A.gridX},${A.gridY}) ${adj.aEdge} ${B.tileName}@${B.rotation}(${B.gridX},${B.gridY}) off=${adj.offset}: ${(c * 100).toFixed(0)}%`);
      }
    }
    expect(all.length).toBeGreaterThan(60);
    expect(seams).toBeGreaterThan(300);
    expect(offsetSeams).toBeGreaterThan(30);
    expect(mixed).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  }, 120000);

  it('forced fallback (3x3 only): a room cell never faces a street/open cell except the thin-strip / inset-building cases', () => {
    setAnnotationSource({});
    const bad: string[] = [];
    let seams = 0;
    let offsetSeams = 0;
    const all = boards();
    const cellsOf = (t: PlacedTile, edge: 'top' | 'right' | 'bottom' | 'left') => {
      const g = rotatedCells(t.tileName, t.rotation as TileRotation);
      return edge === 'top' ? g[0] : edge === 'bottom' ? g[2] : edge === 'left' ? g.map((r) => r[0]) : g.map((r) => r[2]);
    };
    for (const tiles of all) {
      for (const adj of tileAdjacencies(tiles)) {
        seams++;
        if (adj.offset !== 0) offsetSeams++;
        const A = tiles[adj.a];
        const B = tiles[adj.b];
        const ca = cellsOf(A, adj.aEdge);
        const cb = cellsOf(B, adj.bEdge);
        const stripA = rotatedEdgeStreets(A.tileName, A.rotation).includes(adj.aEdge);
        const stripB = rotatedEdgeStreets(B.tileName, B.rotation).includes(adj.bEdge);
        const u = Math.round(adj.offset * 6);
        let clash = 0;
        for (let s = Math.max(0, u); s < Math.min(6, 6 + u); s++) if ((ca[Math.floor(s / 2)].kind === 'room') !== (cb[Math.floor((s - u) / 2)].kind === 'room')) clash++;
        if (!clash) continue;
        const rooms = (c: typeof ca) => c.filter((x) => x.kind === 'room').length;
        let ok: boolean;
        if (stripA && stripB) ok = true;
        else if (stripA || stripB) ok = rooms(stripA ? cb : ca) <= 1; // at most one building cell flush against a street strip
        else ok = ca[1].kind === 'room' && cb[1].kind === 'room' && clash <= 4; // inset building (19R/21R): room-room in the middle
        if (!ok) bad.push(`${A.tileName}@${A.rotation} ${adj.aEdge} ${B.tileName}@${B.rotation} off=${adj.offset}`);
      }
    }
    setAnnotationSource(null);
    expect(seams).toBeGreaterThan(300);
    expect(offsetSeams).toBeGreaterThan(30);
    expect(bad).toEqual([]);
  }, 120000);

  it('rejects the user-reported staggered 7R@180 | 3R@180 | 2V@180 layout (3R shop band against 7R street)', () => {
    setAnnotationSource(null);
    const r7 = { tileName: '7R', rotation: 180 as TileRotation };
    const r3 = { tileName: '3R', rotation: 180 as TileRotation };
    const v2 = { tileName: '2V', rotation: 180 as TileRotation };
    // 3R sits to the right of 7R, half a tile higher (offset -0.5); 2V right of 3R, half a tile higher again.
    const ok73 = edgesCompatible(r7, 'right', r3, 'left', -0.5);
    const ok32 = edgesCompatible(r3, 'right', v2, 'left', -0.5);
    expect(ok73 && ok32).toBe(false);
    // The old behaviour, for the record: the generic 26R/22R flush exception let a full street strip meet 3R's shop band.
    expect(
      connectorsJoin(
        [{ from: 0, to: 1, kind: 'street' }],
        [
          { from: 0, to: 0.3, kind: 'street' },
          { from: 0.3, to: 0.695, kind: 'room' },
          { from: 0.695, to: 1, kind: 'street' },
        ],
        0,
        true,
      ),
    ).toBe(true);
    expect(edgesCompatible(r7, 'right', r3, 'left', 0)).toBe(false);
  });
});
