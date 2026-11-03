import { describe, expect, it } from 'vitest';
import type { TileRotation } from '../data/types';
import type { TileEdge } from '../data/tileMetadata';
import { rotatedEdgeStreets, TILE_ZONES } from '../data/tileZones';
import { EDGE_TERRAIN, rotatedEdgeTerrain, terrainCompatible } from './edgeTerrain';
import { tileAdjacencies } from './connections';
import { eligibleProceduralTiles, generateMap, rectangleShape } from './mapGenerator';
import { createRng } from './rng';
import { OFFICIAL_SHAPES, shapesInRange, type BoardShape } from './shapes';

const ALL = ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2', 'sg'];

describe('edge terrain', () => {
  it('rotates clockwise like rotatedEdgeStreets', () => {
    expect(rotatedEdgeTerrain('28R', 0, 'bottom')).toBe('sea');
    expect(rotatedEdgeTerrain('28R', 90, 'left')).toBe('sea');
    expect(rotatedEdgeTerrain('28R', 180, 'top')).toBe('sea');
    expect(rotatedEdgeTerrain('28R', 270, 'right')).toBe('sea');
    expect(rotatedEdgeTerrain('28R', 90, 'bottom')).toBe('beach'); // old right
    expect(rotatedEdgeTerrain('28R', 90, 'top')).toBe('beach'); // old left
    expect(rotatedEdgeTerrain('1R', 0, 'top')).toBeUndefined();
    // same shift convention as the street edges
    const rots: TileRotation[] = [0, 90, 180, 270];
    const edges: TileEdge[] = ['top', 'right', 'bottom', 'left'];
    for (const rot of rots) {
      const streets = rotatedEdgeStreets('28R', rot);
      const sea = edges.find((e) => rotatedEdgeTerrain('28R', rot, e) === 'sea')!;
      const baseSea = 'bottom';
      const shifted = edges[(edges.indexOf(baseSea) + rot / 90) % 4];
      expect(sea).toBe(shifted);
      expect(Array.isArray(streets)).toBe(true);
    }
  });

  it('only labels real tile faces; compat is permissive for unlabelled edges', () => {
    for (const name of Object.keys(EDGE_TERRAIN)) expect(TILE_ZONES[name]).toBeDefined();
    expect(terrainCompatible(undefined, 'grass')).toBe(true);
    expect(terrainCompatible('grass', 'grass')).toBe(true);
    expect(terrainCompatible('grass', 'beach')).toBe(false);
  });

  it('generated maps: sea faces the board edge, joined terrains agree', () => {
    const allowedTiles = eligibleProceduralTiles(ALL);
    const shapes: BoardShape[] = [
      rectangleShape(3, 3),
      rectangleShape(2, 3),
      ...OFFICIAL_SHAPES.slice(0, 7).map((s): BoardShape => shapesInRange({ minCols: 1, minRows: 1, maxCols: 8, maxRows: 8, kind: 'irregular' }).find((x) => x.source === s.source)!).filter(Boolean),
    ];
    const seaFaces = new Set<string>();
    let maps = 0;
    for (const shape of shapes) {
      for (let seed = 0; seed < 25; seed++) {
        const tiles = generateMap({ shape, allowedTiles, rng: createRng(`terrain-${shape.tileCount}-${seed}`) });
        if (!tiles) continue;
        maps++;
        const joined = new Set<string>();
        for (const adj of tileAdjacencies(tiles)) {
          const A = tiles[adj.a];
          const B = tiles[adj.b];
          const ta = rotatedEdgeTerrain(A.tileName, A.rotation, adj.aEdge as TileEdge);
          const tb = rotatedEdgeTerrain(B.tileName, B.rotation, adj.bEdge as TileEdge);
          expect(ta).not.toBe('sea');
          expect(tb).not.toBe('sea');
          expect(terrainCompatible(ta, tb), `${A.tileName} ${adj.aEdge} / ${B.tileName} ${adj.bEdge}`).toBe(true);
          joined.add(`${adj.a}:${adj.aEdge}`);
          joined.add(`${adj.b}:${adj.bEdge}`);
        }
        for (const t of tiles) if (['22V', '24V', '28R'].includes(t.tileName)) seaFaces.add(t.tileName);
      }
    }
    expect(maps).toBeGreaterThan(20);
    expect(seaFaces.size).toBeGreaterThan(0); // sea faces stay placeable on the border
  }, 120000);
});
