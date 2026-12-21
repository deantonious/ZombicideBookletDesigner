import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { OFFICIAL_SHAPES, isConnected, isRectangular, shapesInRange } from './shapes';
import { tileAdjacencies } from './connections';

const Q = { minCols: 1, minRows: 2, maxCols: 4, maxRows: 4 } as const;

describe('shapesInRange', () => {
  it('returns valid, distinct, in-range shapes', () => {
    const all = shapesInRange({ ...Q, kind: 'any' });
    const keys = new Set<string>();
    for (const s of all) {
      expect(s.tileCount).toBeGreaterThanOrEqual(2);
      expect(s.cells).toHaveLength(s.tileCount);
      expect(s.cols).toBeGreaterThanOrEqual(Q.minCols);
      expect(s.cols).toBeLessThanOrEqual(Q.maxCols);
      expect(s.rows).toBeGreaterThanOrEqual(Q.minRows);
      expect(s.rows).toBeLessThanOrEqual(Q.maxRows);
      const half = s.cells.map((c): [number, number] => [c.gridX * 2, c.gridY * 2]);
      expect(Math.min(...half.map((c) => c[0]))).toBe(0);
      expect(Math.min(...half.map((c) => c[1]))).toBe(0);
      expect(half.every((c) => Number.isInteger(c[0]) && Number.isInteger(c[1]))).toBe(true);
      expect(isConnected(half)).toBe(true);
      for (let i = 0; i < half.length; i++) {
        for (let j = i + 1; j < half.length; j++) {
          expect(Math.abs(half[i][0] - half[j][0]) >= 2 || Math.abs(half[i][1] - half[j][1]) >= 2).toBe(true);
        }
      }
      keys.add(half.map((c) => c.join(',')).join(';'));
    }
    expect(keys.size).toBe(all.length);
  });

  it('splits rectangular / irregular and keeps all orientations', () => {
    const rect = shapesInRange({ ...Q, kind: 'rectangular' });
    const irr = shapesInRange({ ...Q, kind: 'irregular' });
    expect(rect.every(isRectangular)).toBe(true);
    expect(irr.some(isRectangular)).toBe(false);
    expect(rect.length + irr.length).toBe(shapesInRange({ ...Q, kind: 'any' }).length);
    // rectangles with rows 2..4 and cols 1..4: 3 x 4 = 12
    expect(rect.length).toBe(12);
    // L-tromino appears in 4 orientations in a 2x2 box
    const l = irr.filter((s) => s.cols === 2 && s.rows === 2 && s.tileCount === 3);
    expect(l).toHaveLength(4);
    // plus appears in 3x3
    expect(irr.some((s) => s.family === 'plus' && s.tileCount === 5)).toBe(true);
  });

  it('includes brick, half diagonal, T, S and U families', () => {
    const fams = new Set(shapesInRange({ ...Q, kind: 'irregular' }).map((s) => s.family));
    for (const f of ['L', 'T', 'S', 'plus', 'U', 'staircase', 'half-diagonal', 'brick']) {
      expect(fams.has(f as never), f).toBe(true);
    }
  });

  it('respects ranges and the min box', () => {
    for (const s of shapesInRange({ minCols: 3, minRows: 3, maxCols: 3, maxRows: 3, kind: 'any' })) {
      expect(s.cols).toBe(3);
      expect(s.rows).toBe(3);
    }
    expect(shapesInRange({ minCols: 1, minRows: 1, maxCols: 1, maxRows: 1, kind: 'any' })).toEqual([]);
  });
});

describe('official shapes', () => {
  it('match the non-rectangular boards of the map-ready library, and nothing else is irregular', () => {
    const found = new Set<string>();
    // the original missions are built from the catalogue, so only transcribed boards feed it
    for (const m of MISSION_LIBRARY.filter((x) => x.source !== 'original' && x.mapReady && !x.tiles.some((t) => t.tileName.startsWith('classic-')))) {
     for (const t of [m.tiles, ...(m.extraMaps ?? []).map((e) => e.tiles)]) {
      const par = t.map((_, i) => i);
      const f = (x: number): number => (par[x] === x ? x : (par[x] = f(par[x])));
      for (const a of tileAdjacencies(t)) par[f(a.a)] = f(a.b);
      const boards = new Map<number, number[]>();
      t.forEach((_, i) => boards.set(f(i), [...(boards.get(f(i)) ?? []), i]));
      for (const idx of boards.values()) {
        const mx = Math.min(...idx.map((i) => t[i].gridX));
        const my = Math.min(...idx.map((i) => t[i].gridY));
        const cells = idx.map((i) => [Math.round((t[i].gridX - mx) * 2), Math.round((t[i].gridY - my) * 2)]);
        const w = Math.max(...cells.map((c) => c[0])) / 2 + 1;
        const h = Math.max(...cells.map((c) => c[1])) / 2 + 1;
        if (cells.length === w * h && Number.isInteger(w) && Number.isInteger(h)) continue;
        if (w > 4 || h > 4) continue; // a 5-wide board is wider than the generator's 4x4 shape catalogue
        const key = cells
          .map((c) => c.join(','))
          .sort()
          .join(';');
        found.add(`${m.id}|${key}`);
      }
     }
    }
    // The catalogue also keeps the outlines of removed library missions, so that random maps do not change.
    const cellsOf = (key: string) => key.slice(key.indexOf('|') + 1);
    const listed = OFFICIAL_SHAPES.map(
      (s) =>
        `${s.source}|${s.cells
          .map((c) => c.join(','))
          .sort()
          .join(';')}`,
    );
    expect([...found].map(cellsOf).filter((c) => !listed.map(cellsOf).includes(c))).toEqual([]);
    const ids = new Set(MISSION_LIBRARY.map((m) => m.id));
    expect(listed.filter((k) => ids.has(k.split('|')[0]) && !found.has(k))).toEqual([]);
  });

  it('are present in the catalogue with their source id', () => {
    const all = shapesInRange({ minCols: 1, minRows: 1, maxCols: 4, maxRows: 4, kind: 'any' });
    for (const o of OFFICIAL_SHAPES) {
      const key = [...o.cells]
        .sort((a, b) => a[1] - b[1] || a[0] - b[0])
        .map((c) => c.join(','))
        .join(';');
      const hit = all.find((s) => s.cells.map((c) => `${c.gridX * 2},${c.gridY * 2}`).join(';') === key);
      expect(hit, o.source).toBeDefined();
      expect(hit!.source, o.source).toBeDefined();
    }
  });
});
