import { describe, expect, it } from 'vitest';
import { rotateMapClockwise } from './mapRotation';
import { GRID_SIZE as G } from './mapGeometry';
import { tileOverlaps, tileRect } from '../components/map/tileDiagram';
import type { MapState, PlacedTile, PlacedToken, TileRotation } from './types';

const tile = (id: string, gridX: number, gridY: number, rotation: TileRotation = 0, extra: Partial<PlacedTile> = {}): PlacedTile => ({
  id,
  tileName: 'base-1R',
  gridX,
  gridY,
  rotation,
  ...extra,
});
const token = (id: string, x: number, y: number, rotation = 0): PlacedToken => ({ id, tokenName: 't', x, y, rotation, scale: 0.5, order: 3 });

// Non-square L: 3 wide x 2 tall, one cell missing.
const lMap = (): MapState => ({
  tiles: [tile('a', 0, 0, 0), tile('b', 1, 0, 90), tile('c', 2, 0, 180), tile('d', 0, 1, 270)],
  tokens: [],
});

// Clockwise quarter turn of a px rect about the tile-bounds pivot.
function rotRect(r: { left: number; top: number; right: number; bottom: number }, minX: number, minY: number, maxY: number) {
  const ox = minX * G;
  const oy = minY * G;
  const bottom = (maxY + 1) * G;
  const px = (x: number, y: number) => ({ x: ox + (bottom - y), y: oy + (x - ox) });
  const a = px(r.left, r.bottom); // old bottom-left becomes top-left
  const b = px(r.right, r.top);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

describe('rotateMapClockwise', () => {
  it('moves tiles of a non-square map by the pivot formula and adds 90 degrees', () => {
    const out = rotateMapClockwise(lMap());
    const byId = Object.fromEntries(out.tiles.map((t) => [t.id, t]));
    // minX 0, maxY 1, minY 0: gridX' = 1 - gridY, gridY' = gridX
    expect([byId.a.gridX, byId.a.gridY, byId.a.rotation]).toEqual([1, 0, 90]);
    expect([byId.b.gridX, byId.b.gridY, byId.b.rotation]).toEqual([1, 1, 180]);
    expect([byId.c.gridX, byId.c.gridY, byId.c.rotation]).toEqual([1, 2, 270]);
    expect([byId.d.gridX, byId.d.gridY, byId.d.rotation]).toEqual([0, 0, 0]);
  });

  it('keeps the top-left cell bound for an offset map', () => {
    const out = rotateMapClockwise({ tiles: [tile('a', 3, 5), tile('b', 4, 5), tile('c', 3, 6)], tokens: [] });
    expect(Math.min(...out.tiles.map((t) => t.gridX))).toBe(3);
    expect(Math.min(...out.tiles.map((t) => t.gridY))).toBe(5);
  });

  it('four rotations restore the original data (half cells, tokens, sectors)', () => {
    const map: MapState = {
      tiles: [tile('a', -1.5, 0.5, 90), tile('b', -0.5, 0.5, 270), tile('c', 0, 1, 180), tile('d', 0.5, 2.5, 0)],
      tokens: [token('k', 17, 33, 0), token('l', 100.5, 200.25, 90)],
      sectors: [{ id: 's', name: 'S', rects: [{ x: 10, y: 20, w: 30, h: 50 }], labelX: 55, labelY: 66 }],
    };
    let m = map;
    for (let i = 0; i < 4; i++) m = rotateMapClockwise(m);
    expect(m).toEqual(map);
  });

  it('introduces no overlaps and keeps ids', () => {
    const map: MapState = { tiles: [tile('a', 0, 0), tile('b', 0.5, 1), tile('c', 1.5, 0.5, 90), tile('d', -1, 0)], tokens: [] };
    let m = map;
    for (let i = 0; i < 4; i++) {
      m = rotateMapClockwise(m);
      for (const t of m.tiles) expect(tileOverlaps(m.tiles, t, t.id)).toBe(false);
      expect(m.tiles.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
    }
  });

  it.each([0, 90, 180, 270] as TileRotation[])('narrow tile rendered rect rotates with it (rotation %i, every lane)', (rotation) => {
    for (const subLane of [-1, 0, 1] as const) {
      const narrow = tile('n', 2, 1, rotation, { tileName: 'western-base-10R', subLane });
      const map: MapState = { tiles: [tile('a', 0, 0), tile('b', 1, 2), tile('c', 3, 0), narrow], tokens: [] };
      const out = rotateMapClockwise(map);
      const got = tileRect(out.tiles.find((t) => t.id === 'n')!);
      const want = rotRect(tileRect(narrow), 0, 0, 2);
      for (const k of ['left', 'top', 'right', 'bottom'] as const) expect(got[k]).toBeCloseTo(want[k], 6);
      expect(out.tiles.find((t) => t.id === 'n')!.subLane).toBe(subLane);
    }
  });

  it('leaves an absent subLane absent', () => {
    const out = rotateMapClockwise(lMap());
    expect('subLane' in out.tiles[0]).toBe(false);
  });

  it('transforms tokens (centre point, rotation, other fields kept)', () => {
    const map: MapState = { tiles: [tile('a', 0, 0), tile('b', 1, 0), tile('c', 0, 1)], tokens: [token('k', 200, 50, 0), token('l', 10, 10, 270)] };
    const out = rotateMapClockwise(map);
    // pivot ox=0, oy=0, bottom=2G: x' = 2G - y, y' = x
    expect(out.tokens[0]).toEqual({ ...map.tokens[0], x: 2 * G - 50, y: 200, rotation: 90 });
    expect(out.tokens[1].rotation).toBe(0);
    expect(out.tokens[1].order).toBe(3);
    expect(out.tokens[1].scale).toBe(0.5);
  });

  it('transforms sector rects and labels, only labels when both set', () => {
    const map: MapState = {
      tiles: [tile('a', 0, 0), tile('b', 1, 0), tile('c', 0, 1)],
      tokens: [],
      sectors: [
        { id: 's', name: 'S', rects: [{ x: 10, y: 20, w: 30, h: 40 }], labelX: 15, labelY: 25 },
        { id: 't', name: 'T', rects: [], labelX: 5 },
      ],
    };
    const out = rotateMapClockwise(map);
    // x' = 2G - y, y' = x
    expect(out.sectors![0].rects).toEqual([{ x: 2 * G - 60, y: 10, w: 40, h: 30 }]);
    expect([out.sectors![0].labelX, out.sectors![0].labelY]).toEqual([2 * G - 25, 15]);
    expect(out.sectors![1].labelX).toBe(5);
    expect(out.sectors![1].labelY).toBeUndefined();
  });

  it('leaves sectors absent when absent', () => {
    expect('sectors' in rotateMapClockwise(lMap())).toBe(false);
  });

  it('returns an empty map unchanged', () => {
    const empty: MapState = { tiles: [], tokens: [] };
    expect(rotateMapClockwise(empty)).toEqual(empty);
  });

  it('pivots on the item bounding box for a tokens-only map', () => {
    const map: MapState = { tiles: [], tokens: [token('a', 100, 50), token('b', 300, 150)] };
    const out = rotateMapClockwise(map);
    // box ox=100, oy=50, bottom=150: x' = 100 + (150 - y), y' = 50 + (x - 100)
    expect([out.tokens[0].x, out.tokens[0].y]).toEqual([200, 50]);
    expect([out.tokens[1].x, out.tokens[1].y]).toEqual([100, 250]);
  });

  it('pivots on sector bounds for a sectors-only map', () => {
    const map: MapState = { tiles: [], tokens: [], sectors: [{ id: 's', name: 'S', rects: [{ x: 0, y: 0, w: 200, h: 100 }] }] };
    expect(rotateMapClockwise(map).sectors![0].rects).toEqual([{ x: 0, y: 0, w: 100, h: 200 }]);
  });

  it('does not mutate its input', () => {
    const map = lMap();
    const snapshot = JSON.stringify(map);
    rotateMapClockwise(map);
    expect(JSON.stringify(map)).toBe(snapshot);
  });
});
