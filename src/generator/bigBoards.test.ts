import { afterAll, describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../data/mapGeometry';
import type { PlacedTile } from '../data/types';
import { approvedAnnotation, isFlushWallPair, setAnnotationSource } from './annotations';
import { MAP_AXIS_MAX, normalizeMapRange, validMapSizes } from './campaignGenerator';
import { tileAdjacencies } from './connections';
import { eligibleProceduralTiles, generateMap, rectangleShape } from './mapGenerator';
import { composeProceduralMissionDetailed } from './missionComposer';
import { createRng } from './rng';
import { bigBoardObjectiveBonus, bigBoardSpawnBonus, maxCarsFor } from './placementStats';
import { shapesInRange } from './shapes';
import { migrateSettings } from './settingsStorage';
import { DEFAULT_GENERATOR_SETTINGS } from './campaignGenerator';
import { zoneAt } from './testSupport';

/** Boards up to 5x5 (MAP_AXIS_MAX): the size range, shape enumeration, generation, seams, composer and time. */
const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);

function clash(tiles: PlacedTile[], adj: ReturnType<typeof tileAdjacencies>[number]): number {
  const A = tiles[adj.a];
  const B = tiles[adj.b];
  const lo = Math.max(0, adj.offset);
  const hi = Math.min(1, 1 + adj.offset);
  const right = adj.aEdge === 'right';
  let bad = 0;
  let n = 0;
  for (let i = 0; i < 100; i++) {
    const t = lo + ((i + 0.5) / 100) * (hi - lo);
    const px = right ? B.gridX * GRID_SIZE : (A.gridX + t) * GRID_SIZE;
    const py = right ? (A.gridY + t) * GRID_SIZE : B.gridY * GRID_SIZE;
    const z1 = zoneAt(tiles, px - (right ? 1 : 0), py - (right ? 0 : 1));
    const z2 = zoneAt(tiles, px + (right ? 1 : 0), py + (right ? 0 : 1));
    if (!z1 || !z2) continue;
    n++;
    if (z1.room !== z2.room) bad++;
  }
  return n ? bad / n : 0;
}

function badSeams(tiles: PlacedTile[]): string[] {
  const out: string[] = [];
  for (const adj of tileAdjacencies(tiles)) {
    const A = tiles[adj.a];
    const B = tiles[adj.b];
    if (!approvedAnnotation(A.tileName) && !approvedAnnotation(B.tileName)) continue;
    const limit = isFlushWallPair(A.tileName, B.tileName) ? 0.45 : 0.05;
    if (clash(tiles, adj) > limit) out.push(`${A.tileName}-${B.tileName}`);
  }
  return out;
}

describe('5x5 boards', () => {
  afterAll(() => setAnnotationSource(null));

  it('the size range allows up to 5x5 and clamps beyond', () => {
    expect(MAP_AXIS_MAX).toBe(5);
    expect(normalizeMapRange({ mapMinCols: 2, mapMinRows: 2, mapMaxCols: 9, mapMaxRows: 5 })).toEqual({ minCols: 2, minRows: 2, maxCols: 5, maxRows: 5 });
    expect(validMapSizes({ mapMinCols: 5, mapMinRows: 5, mapMaxCols: 5, mapMaxRows: 5 })).toEqual([{ cols: 5, rows: 5 }]);
    const s = migrateSettings({ mapMaxCols: 5, mapMaxRows: 5 }, DEFAULT_GENERATOR_SETTINGS);
    expect([s.mapMaxCols, s.mapMaxRows]).toEqual([5, 5]);
    expect(DEFAULT_GENERATOR_SETTINGS).toMatchObject({ mapMinCols: 2, mapMinRows: 2, mapMaxCols: 3, mapMaxRows: 3 });
  });

  it('generates rectangular and irregular 5x5 boards with valid seams, reporting the time', () => {
    setAnnotationSource(null);
    const irregular = shapesInRange({ minCols: 5, minRows: 5, maxCols: 5, maxRows: 5, kind: 'irregular' });
    expect(irregular.length).toBeGreaterThan(3);
    const shapes = [rectangleShape(5, 5), ...irregular.filter((_, i) => i % Math.max(1, Math.floor(irregular.length / 5)) === 0).slice(0, 5)];
    let built = 0;
    const ms: number[] = [];
    for (const [si, shape] of shapes.entries()) {
      for (let seed = 0; seed < 2; seed++) {
        const t0 = performance.now();
        const tiles = generateMap({ shape, allowedTiles: ALLOWED, rng: createRng(`big-${si}-${seed}`), minMouths: 2 });
        ms.push(performance.now() - t0);
        if (!tiles) continue;
        built++;
        expect(tiles).toHaveLength(shape.tileCount);
        expect(new Set(tiles.map((t) => t.tileName.replace(/[RV]$/, ''))).size).toBe(tiles.length);
        expect(badSeams(tiles)).toEqual([]);
      }
    }
    const total = ms.reduce((a, b) => a + b, 0);
    console.log(`5x5 generation: ${built}/${shapes.length * 2} built, avg ${Math.round(total / ms.length)} ms, max ${Math.round(Math.max(...ms))} ms`);
    expect(built).toBeGreaterThanOrEqual(shapes.length);
    expect(Math.max(...ms)).toBeLessThan(20000);
  }, 180000);

  it('composes a 5x5 mission within the time cap, with tokens scaled to the board', () => {
    const m = composeProceduralMissionDetailed({
      difficulty: 'medium', survivors: 6, durationTarget: 90, minMinutes: 30, maxMinutes: 180,
      shape: rectangleShape(5, 5), allowedTiles: ALLOWED, doors: true, cars: true, openDoors: true, abominations: true, specialTokens: true,
      rng: createRng('big-compose'),
    });
    expect(m.mission.map.tiles.length).toBeGreaterThanOrEqual(2);
    expect(m.mission.duration).toBeLessThanOrEqual(Math.round(180 * 1.1));
    expect(m.mission.map.tokens.length).toBeGreaterThan(3);
    console.log(`5x5 compose: ${m.mission.map.tiles.length} tiles, ${m.mission.duration} min, ${m.mission.map.tokens.length} tokens`);
  }, 120000);

  it('the big-board bonuses are 0 up to 9 tiles and grow monotonically', () => {
    let prev = [0, 0, 0];
    for (let t = 1; t <= 25; t++) {
      const cur = [bigBoardSpawnBonus(t), bigBoardObjectiveBonus(t), maxCarsFor(t)];
      if (t <= 9) expect(cur.slice(0, 2)).toEqual([0, 0]);
      cur.forEach((v, k) => expect(v).toBeGreaterThanOrEqual(prev[k]));
      prev = cur;
    }
    expect(bigBoardSpawnBonus(25)).toBeGreaterThanOrEqual(3);
    expect(bigBoardObjectiveBonus(25)).toBeGreaterThanOrEqual(4);
  });

  it('5x5 boards get >= 5 spawn tokens (incl. the Starting Spawn) and >= 4 objectives, with matching texts and spacing', () => {
    const avg: Record<number, number> = {};
    for (const [c, r] of [[3, 3], [4, 4], [5, 5]] as const) {
      let spawns = 0;
      let objs = 0;
      const N = 40; // 8 was too few for the 16-vs-9-tile spawn comparison (expected gap ~0.3) once new templates changed the seeded draws
      for (let k = 0; k < N; k++) {
        const m = composeProceduralMissionDetailed({
          difficulty: 'medium', survivors: 4, durationTarget: 90, minMinutes: 30, maxMinutes: 240,
          shape: rectangleShape(c, r), allowedTiles: ALLOWED, doors: true, cars: true, openDoors: true,
          rng: createRng(`big-tokens-${c}-${k}`),
        }).mission;
        const names = m.map.tokens.map((t) => t.tokenName);
        const nSpawn = names.filter((n) => /^Spawn-/.test(n)).length;
        const nObj = names.filter((n) => n.startsWith('Objective-')).length;
        spawns += nSpawn;
        objs += nObj;
        if (m.map.tiles.length === 25) {
          expect(nSpawn).toBeGreaterThanOrEqual(5);
          expect(names.filter((n) => n === 'Survivor Starting Zone')).toHaveLength(1);
          expect(names.filter((n) => n === 'Spawn-StartingSpawn')).toHaveLength(1);
          expect(names.filter((n) => n === 'Exit').length).toBeLessThanOrEqual(1);
          expect(names.filter((n) => n.startsWith('Car-')).length).toBeLessThanOrEqual(3);
        }
        // "Take all N <colour> Objectives" style texts must match the placed token count of that colour.
        for (const o of m.objectives) {
          const t = /(?:all|Take the|Every|Take) (\d+) (Red|Blue|Green) Objectives|(\d+) (Red|Blue|Green) Objectives/.exec(o.text);
          const n = t ? Number(t[1] ?? t[3]) : 0;
          const col = t ? (t[2] ?? t[4]) : '';
          if (n && /Take all|Take the|\(\d+ in all\)|Take at least/.test(o.text) === false) continue;
          if (n) expect(names.filter((x) => x === `Objective-${col}`).length).toBe(n);
        }
        // Spacing: non-door tokens never stack.
        const solid = m.map.tokens.filter((t) => !t.tokenName.startsWith('Door-'));
        for (let a = 0; a < solid.length; a++) {
          for (let b = a + 1; b < solid.length; b++) {
            expect(Math.hypot(solid[a].x - solid[b].x, solid[a].y - solid[b].y)).toBeGreaterThan(30);
          }
        }
      }
      avg[c * r] = spawns / N;
      if (c === 5) expect(objs / N).toBeGreaterThanOrEqual(4);
    }
    expect(avg[25]).toBeGreaterThan(avg[9]);
    expect(avg[16]).toBeGreaterThanOrEqual(avg[9]);
  }, 120000);
});
