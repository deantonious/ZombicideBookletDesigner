import { describe, expect, it } from 'vitest';
import { tileExpansion } from '../data/assetManifest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import type { PlacedTile } from '../data/types';
import { findRoadMismatches } from './__fixtures__/mapChecks';
import { boardEdgeMouths, deadEnds, streetGraph } from './connections';
import { eligibleProceduralTiles, generateMap, rectangleShape, tileNumber, validateLayout } from './mapGenerator';
import { createRng } from './rng';
import { isRectangular, shapesInRange, type BoardShape } from './shapes';

const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh']);
const ALL_OWNED = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);

function checkMap(tiles: PlacedTile[], shape: BoardShape, allowed: string[], minMouths: number) {
  expect(tiles).toHaveLength(shape.tileCount);
  expect(findRoadMismatches(tiles)).toEqual([]);
  const numbers = tiles.map((t) => tileNumber(t.tileName));
  expect(new Set(numbers).size).toBe(numbers.length);
  for (const t of tiles) expect(allowed).toContain(t.tileName);
  const g = streetGraph(tiles);
  expect(deadEnds(g)).toEqual([]);
  expect(boardEdgeMouths(g).length).toBeGreaterThanOrEqual(minMouths);
  expect(validateLayout(tiles, minMouths)).toBeNull();
  // Positions are exactly the shape's cells.
  const key = (c: { gridX: number; gridY: number }) => `${c.gridX},${c.gridY}`;
  expect(tiles.map(key).sort()).toEqual(shape.cells.map(key).sort());
}

describe('generateMap on rectangles', () => {
  for (const [cols, rows] of [
    [1, 2],
    [2, 1],
    [1, 4],
    [4, 1],
    [2, 2],
    [3, 2],
    [3, 3],
  ]) {
    it(`builds valid ${cols}x${rows} maps across 300 seeds`, () => {
      const shape = rectangleShape(cols, rows);
      const min = cols * rows <= 2 ? 1 : 2;
      let nulls = 0;
      for (let seed = 0; seed < 300; seed++) {
        const tiles = generateMap({ cols, rows, allowedTiles: ALLOWED, minMouths: min, rng: createRng(`s${seed}`) });
        if (!tiles) {
          nulls++;
          continue;
        }
        checkMap(tiles, shape, ALLOWED, min);
      }
      expect(nulls).toBeLessThan(15);
    });
  }
});

describe('generateMap on shapes', () => {
  const ranges = [
    { minCols: 1, minRows: 2, maxCols: 3, maxRows: 2 },
    { minCols: 2, minRows: 2, maxCols: 3, maxRows: 3 },
    { minCols: 1, minRows: 2, maxCols: 4, maxRows: 3 },
  ];
  for (const [ri, range] of ranges.entries()) {
    for (const kind of ['rectangular', 'irregular', 'any'] as const) {
      it(`range ${ri} / ${kind}: valid maps across 300 seeds`, () => {
        const shapes = shapesInRange({ ...range, kind });
        if (kind === 'irregular') expect(shapes.every((s) => !isRectangular(s))).toBe(true);
        if (kind === 'rectangular') expect(shapes.every(isRectangular)).toBe(true);
        expect(shapes.length).toBeGreaterThan(0);
        let built = 0;
        for (let seed = 0; seed < 300; seed++) {
          const rng = createRng(`r${ri}${kind}${seed}`);
          const shape = rng.fork('shape').pick(shapes);
          expect(shape.cols).toBeGreaterThanOrEqual(range.minCols);
          expect(shape.cols).toBeLessThanOrEqual(range.maxCols);
          expect(shape.rows).toBeGreaterThanOrEqual(range.minRows);
          expect(shape.rows).toBeLessThanOrEqual(range.maxRows);
          const min = shape.tileCount <= 2 ? 1 : 2;
          const tiles = generateMap({ shape, allowedTiles: ALL_OWNED, minMouths: min, rng });
          if (!tiles) continue;
          built++;
          checkMap(tiles, shape, ALL_OWNED, min);
          for (const t of tiles) expect(['base', 'zc', 'fh', 'rio', 'pariz']).toContain(tileExpansion(t.tileName));
        }
        expect(built).toBeGreaterThan(285); // >95% feasibility
      }, 120000);
    }
  }

  it('half-offset shapes (brick, diagonal) build valid maps', () => {
    const shapes = shapesInRange({ minCols: 1, minRows: 2, maxCols: 4, maxRows: 4, kind: 'irregular' }).filter((s) =>
      s.cells.some((c) => c.gridX % 1 !== 0 || c.gridY % 1 !== 0),
    );
    expect(shapes.length).toBeGreaterThan(5);
    let built = 0;
    let total = 0;
    for (const [i, shape] of shapes.entries()) {
      for (let k = 0; k < 3; k++) {
        total++;
        const tiles = generateMap({ shape, allowedTiles: ALL_OWNED, minMouths: 2, rng: createRng(`half${i}-${k}`) });
        if (!tiles) continue;
        built++;
        checkMap(tiles, shape, ALL_OWNED, 2);
      }
    }
    expect(built / total).toBeGreaterThan(0.9);
  }, 120000);

  it('uses only owned expansions', () => {
    const shape = shapesInRange({ minCols: 2, minRows: 2, maxCols: 3, maxRows: 3, kind: 'any' })[3];
    for (let seed = 0; seed < 50; seed++) {
      const tiles = generateMap({ shape, allowedTiles: eligibleProceduralTiles(['rio', 'pariz']), rng: createRng(seed) });
      if (!tiles) continue;
      for (const t of tiles) expect(['rio', 'pariz']).toContain(tileExpansion(t.tileName));
    }
  });

  it('is deterministic for the same rng', () => {
    const shape = shapesInRange({ minCols: 2, minRows: 2, maxCols: 3, maxRows: 3, kind: 'irregular' })[2];
    const strip = (t: PlacedTile[]) => t.map((x) => [x.tileName, x.rotation, x.gridX, x.gridY]);
    expect(strip(generateMap({ shape, allowedTiles: ALL_OWNED, rng: createRng('d') })!)).toEqual(
      strip(generateMap({ shape, allowedTiles: ALL_OWNED, rng: createRng('d') })!),
    );
  });

  it('honors forceInclude', () => {
    let built = 0;
    for (let seed = 0; seed < 100; seed++) {
      const tiles = generateMap({ cols: 3, rows: 2, allowedTiles: ALLOWED, forceInclude: ['9R', '17V'], rng: createRng(`f${seed}`) });
      if (!tiles) continue;
      built++;
      const names = tiles.map((t) => t.tileName);
      expect(names).toContain('9R');
      expect(names).toContain('17V');
    }
    expect(built).toBeGreaterThan(50);
  });

  it('returns null with too few tiles or conflicting forced faces', () => {
    expect(generateMap({ cols: 3, rows: 3, allowedTiles: ['1R', '2R', '3R'], rng: createRng(1) })).toBeNull();
    expect(generateMap({ cols: 2, rows: 2, allowedTiles: ALLOWED, forceInclude: ['5R', '5V'], rng: createRng(1) })).toBeNull();
  });

  it('eligibleProceduralTiles respects owned expansions', () => {
    expect(eligibleProceduralTiles(['base']).every((n) => Number(n.replace(/[RV]/, '')) <= 9)).toBe(true);
    expect(eligibleProceduralTiles([])).toEqual([]);
    expect(eligibleProceduralTiles(['rio']).map(tileNumber).every((n) => Number(n) >= 22 && Number(n) <= 28)).toBe(true);
  });
});

describe('validateLayout', () => {
  it('accepts nearly all official maps (the 23R alley and one enclosed street are the exceptions)', () => {
    const ready = MISSION_LIBRARY.filter((m) => m.mapReady && m.source !== 'classic' && !m.tiles.some((t) => t.tileName.startsWith('classic-')));
    const failing = ready.filter((m) => validateLayout(m.tiles, 0) !== null);
    expect(failing.length).toBeLessThanOrEqual(3);
  });
});
