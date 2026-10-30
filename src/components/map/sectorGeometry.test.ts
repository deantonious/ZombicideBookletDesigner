import { describe, expect, it } from 'vitest';
import type { MapSector, PlacedTile, SectorRect } from '../../data/types';
import {
  applyCell,
  brushCellAt,
  nextSectorName,
  sectorContainsCell,
  extendDash,
  sectorDashes,
  sectorLabelPoint,
  traceSectorLoops,
} from './sectorGeometry';

const cell = (x: number, y: number, s = 10): SectorRect => ({ x: x * s, y: y * s, w: s, h: s });
const area = (rects: SectorRect[]) => rects.reduce((a, r) => a + r.w * r.h, 0);
const tile = (over: Partial<PlacedTile>): PlacedTile => ({
  id: 't', tileName: 'x', gridX: 0, gridY: 0, rotation: 0, ...over,
});

function paint(cells: [number, number][]): SectorRect[] {
  return cells.reduce<SectorRect[]>((acc, [x, y]) => applyCell(acc, cell(x, y), 'add'), []);
}

describe('applyCell', () => {
  it('merges a horizontal run into one rect', () => {
    expect(paint([[0, 0], [1, 0], [2, 0]])).toEqual([{ x: 0, y: 0, w: 30, h: 10 }]);
  });
  it('merges a filled 2x2 block into one rect', () => {
    expect(paint([[0, 0], [1, 0], [0, 1], [1, 1]])).toEqual([{ x: 0, y: 0, w: 20, h: 20 }]);
  });
  it('is idempotent when re-adding a cell', () => {
    const rects = paint([[0, 0], [1, 0]]);
    expect(applyCell(rects, cell(0, 0), 'add')).toEqual(rects);
  });
  it('removes a cell and splits the remainder', () => {
    const rects = applyCell(paint([[0, 0], [1, 0], [2, 0]]), cell(1, 0), 'remove');
    expect(area(rects)).toBe(200);
    expect(rects).toHaveLength(2);
  });
  it('removing from empty yields empty', () => {
    expect(applyCell([], cell(0, 0), 'remove')).toEqual([]);
  });
  it('absorbs float noise from 128/5 cells', () => {
    const w = 128 / 5;
    const a: SectorRect = { x: 0, y: 0, w, h: w };
    const b: SectorRect = { x: w, y: 0, w, h: w };
    expect(applyCell(applyCell([], a, 'add'), b, 'add')).toHaveLength(1);
  });
  it('reports containment', () => {
    const rects = paint([[0, 0], [1, 0]]);
    expect(sectorContainsCell(rects, cell(1, 0))).toBe(true);
    expect(sectorContainsCell(rects, cell(2, 0))).toBe(false);
  });
});

describe('traceSectorLoops', () => {
  it('traces a rectangle as one 4-vertex loop', () => {
    const loops = traceSectorLoops(paint([[0, 0], [1, 0]]));
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(4);
  });
  it('traces an L-shape as one 6-vertex loop', () => {
    const loops = traceSectorLoops(paint([[0, 0], [0, 1], [1, 1]]));
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(6);
  });
  it('traces a ring as outer loop plus a hole loop', () => {
    const ring: [number, number][] = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) if (!(x === 1 && y === 1)) ring.push([x, y]);
    const loops = traceSectorLoops(paint(ring));
    expect(loops).toHaveLength(2);
    expect(loops.every((l) => l.length === 4)).toBe(true);
  });
  it('returns nothing for no rects', () => {
    expect(traceSectorLoops([])).toEqual([]);
  });
});

describe('sectorLabelPoint / nextSectorName', () => {
  const sector = (over: Partial<MapSector>): MapSector => ({ id: 's', name: 'Sector A', rects: [], ...over });
  it('uses the stored position when set', () => {
    expect(sectorLabelPoint(sector({ labelX: 5, labelY: 6 }))).toEqual({ x: 5, y: 6 });
  });
  it('falls back to the largest rect center', () => {
    const s = sector({ rects: [{ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 40, h: 20 }] });
    expect(sectorLabelPoint(s)).toEqual({ x: 30, y: 10 });
  });
  it('prefers a wide rect over a larger tall, thin column', () => {
    const s = sector({ rects: [{ x: 0, y: 0, w: 10, h: 100 }, { x: 10, y: 0, w: 60, h: 10 }] });
    expect(sectorLabelPoint(s)).toEqual({ x: 40, y: 5 });
  });
  it('is null for an empty sector', () => {
    expect(sectorLabelPoint(sector({}))).toBeNull();
  });
  it('picks the first unused letter', () => {
    expect(nextSectorName([], 'Sector')).toBe('Sector A');
    expect(nextSectorName([sector({ name: 'Sector A' }), sector({ name: 'sector c' })], 'Sector')).toBe('Sector B');
  });
});

describe('brushCellAt', () => {
  it('returns null off any tile', () => {
    expect(brushCellAt([tile({})], 500, 500, 5)).toBeNull();
  });
  it('splits a normal tile into an NxN grid', () => {
    expect(brushCellAt([tile({})], 1, 1, 5)).toEqual({ x: 0, y: 0, w: 25.6, h: 25.6 });
    expect(brushCellAt([tile({})], 127, 127, 5)).toEqual({ x: 102.4, y: 102.4, w: 25.6, h: 25.6 });
  });
  it('uses a tile-relative grid on a half-cell-offset tile', () => {
    // gridX 0.5 puts the tile's left edge at 64px.
    expect(brushCellAt([tile({ gridX: 0.5 })], 65, 1, 5)).toEqual({ x: 64, y: 0, w: 25.6, h: 25.6 });
  });
  it('splits a rotated narrow tile by its real rendered rect', () => {
    // 90 degrees: ~42.67 wide x 128 tall, centered in cell (1,1) = (192,192).
    const t = tile({ tileName: 'western-base-10R', gridX: 1, gridY: 1, rotation: 90 });
    const c = brushCellAt([t], 192, 192, 5)!;
    expect(c.w).toBeCloseTo(42.67 / 5, 1);
    expect(c.h).toBeCloseTo(25.6, 5);
    // Inside the logical cell but outside the strip: no tile there.
    expect(brushCellAt([t], 140, 192, 5)).toBeNull();
  });
});

describe('sectorDashes', () => {
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  it('puts an L-shaped dash centered on every corner', () => {
    const dashes = sectorDashes([square], 25);
    // 4 periods per edge -> 3 mid-edge dashes + 1 corner dash per edge.
    expect(dashes).toHaveLength(16);
    const corners = dashes.filter((d) => d.length === 3);
    expect(corners.map((d) => d[1])).toEqual([square[1], square[2], square[3], square[0]]);
    // Half dash (0.6 * 25 / 2) on each side of the corner.
    expect(corners[0][0]).toEqual({ x: 92.5, y: 0 });
    expect(corners[0][2]).toEqual({ x: 100, y: 7.5 });
  });
  it('fits a whole number of periods to an edge that is not a multiple', () => {
    const rect = [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 10 }, { x: 0, y: 10 }];
    const dashes = sectorDashes([rect], 25);
    // 90 -> 4 periods of 22.5 (3 mid dashes); 10 -> 1 period (corners only).
    expect(dashes.filter((d) => d.length === 2)).toHaveLength(6);
    expect(dashes.filter((d) => d.length === 3)).toHaveLength(4);
  });
  it('extends a dash at both ends', () => {
    expect(extendDash([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2)).toEqual([{ x: -2, y: 0 }, { x: 12, y: 0 }]);
    expect(extendDash([{ x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }], 1)).toEqual([
      { x: 4, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 6 },
    ]);
  });
});
