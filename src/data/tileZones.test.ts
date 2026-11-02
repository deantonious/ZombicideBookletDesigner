import { describe, expect, it } from 'vitest';
import {
  LIBRARY_ONLY_TILES,
  TILE_ZONES,
  edgeProfile,
  rotatedArcs,
  rotatedCells,
  rotatedEdgeStreets,
} from './tileZones';
import { TILE_METADATA, rotatedRoadEdges, type TileEdge } from './tileMetadata';
import type { TileRotation } from './types';

const ROTATIONS: TileRotation[] = [0, 90, 180, 270];
const EDGES: TileEdge[] = ['top', 'right', 'bottom', 'left'];

const ALL_FACES: string[] = [];
for (let i = 1; i <= 35; i++) ALL_FACES.push(`${i}R`, `${i}V`);

describe('TILE_ZONES coverage and shape', () => {
  it('covers every 2E face 1R..35V plus the library-only Squid Game faces, and nothing else', () => {
    expect(Object.keys(TILE_ZONES).sort()).toEqual([...ALL_FACES, ...LIBRARY_ONLY_TILES].sort());
  });

  it('only describes tiles whose art exists', () => {
    const art = Object.keys(import.meta.glob('/public/images/tiles/*.png', { query: '?url' }));
    for (const name of Object.keys(TILE_ZONES)) {
      expect(art, name).toContain(`/public/images/tiles/${name}.png`);
    }
  });

  it('has consistent 3x3 grids for cells / buildings / rooms / open', () => {
    for (const [name, z] of Object.entries(TILE_ZONES)) {
      for (const grid of [z.cells, z.buildings, z.rooms, z.open] as unknown[][][]) {
        expect(grid.length, name).toBe(3);
        for (const row of grid) expect(row.length, name).toBe(3);
      }
      const roomBuilding = new Map<string, string>();
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const kind = z.cells[r][c];
          const b = z.buildings[r][c];
          const room = z.rooms[r][c];
          if (kind === 'room') {
            expect(b, `${name} ${r},${c}`).not.toBeNull();
            expect(room, `${name} ${r},${c}`).not.toBeNull();
            expect(z.open[r][c], `${name} ${r},${c}`).toBe(false);
            // A room belongs to exactly one building.
            const prev = roomBuilding.get(room as string);
            if (prev !== undefined) expect(prev, `${name} room ${room}`).toBe(b);
            roomBuilding.set(room as string, b as string);
          } else {
            expect(b, `${name} ${r},${c}`).toBeNull();
            expect(room, `${name} ${r},${c}`).toBeNull();
          }
          if (z.open[r][c]) expect(kind, `${name} ${r},${c}`).toBe('street');
        }
      }
    }
  });

  it('keeps edgeStreets and arcs consistent with the grid', () => {
    for (const [name, z] of Object.entries(TILE_ZONES)) {
      for (const edge of z.edgeStreets) {
        // A strip may be thinner than a cell, but some street cell must lie on that edge.
        expect(edgeProfile(name, 0, edge).includes('street'), `${name} ${edge}`).toBe(true);
      }
      for (const arc of z.arcs ?? []) {
        const r = arc.startsWith('top') ? 0 : 2;
        const c = arc.endsWith('left') ? 0 : 2;
        expect(z.cells[r][c], `${name} ${arc}`).toBe('street');
        expect(z.open[r][c], `${name} ${arc}`).toBe(false);
      }
    }
  });

  it('encodes the arcs documented in tile-road-connectivity.md', () => {
    expect(TILE_ZONES['1R'].arcs).toEqual(['bottom-left']);
    expect(TILE_ZONES['2R'].arcs).toEqual(['bottom-left']);
    expect(TILE_ZONES['9V'].arcs).toEqual(['bottom-left']);
    expect(TILE_ZONES['7V'].arcs).toEqual(['bottom-right']);
    expect(TILE_ZONES['5R'].arcs).toEqual(['top-right']);
    for (const n of ['2V', '3R', '5V', '6V', '8V', '16V', '17V', '18V', '19V', '10V']) {
      expect(TILE_ZONES[n].arcs ?? [], n).toEqual([]);
    }
  });

  it('matches the spot checks from the art (5R, 3V)', () => {
    // 5R: street top row + left/right columns, center column rows 1-2 one building (two rooms).
    const z5 = TILE_ZONES['5R'];
    expect(z5.cells.map((r) => r.map((k) => (k === 'room' ? 'R' : 'S')).join(''))).toEqual(['SSS', 'SRS', 'SRS']);
    expect(z5.buildings[1][1]).toBe(z5.buildings[2][1]);
    // 3V: 2x2 building top-left, right column and bottom row street.
    const z3 = TILE_ZONES['3V'];
    expect(z3.cells.map((r) => r.map((k) => (k === 'room' ? 'R' : 'S')).join(''))).toEqual(['RRS', 'RRS', 'SSS']);
  });
});

describe('rotation helpers', () => {
  it('rotating four quarter turns returns the identity', () => {
    for (const name of Object.keys(TILE_ZONES)) {
      const base = rotatedCells(name, 0);
      // 360 is not a TileRotation; compose four 90s through the grid indirectly
      // by checking 90 -> 180 -> 270 are mutually consistent with a manual spin.
      let g = base;
      for (let i = 0; i < 4; i++) {
        g = [0, 1, 2].map((r) => [0, 1, 2].map((c) => g[2 - c][r]));
      }
      expect(g, name).toEqual(base);
      const r90 = rotatedCells(name, 90);
      const r180 = rotatedCells(name, 180);
      const spun = [0, 1, 2].map((r) => [0, 1, 2].map((c) => r90[2 - c][r]));
      expect(spun, name).toEqual(r180);
    }
  });

  it('rotates clockwise: top-left cell goes to top-right at 90', () => {
    for (const name of ['1R', '7V', '35V']) {
      const base = rotatedCells(name, 0);
      const r90 = rotatedCells(name, 90);
      expect(r90[0][2], name).toEqual(base[0][0]);
      expect(r90[2][2], name).toEqual(base[0][2]);
      expect(r90[2][0], name).toEqual(base[2][2]);
      expect(r90[0][0], name).toEqual(base[2][0]);
    }
  });

  it('edgeProfile(top, 90) is the artwork left column read bottom to top', () => {
    for (const name of Object.keys(TILE_ZONES)) {
      expect(edgeProfile(name, 90, 'top'), name).toEqual([...edgeProfile(name, 0, 'left')].reverse());
      expect(edgeProfile(name, 90, 'right'), name).toEqual(edgeProfile(name, 0, 'top'));
      expect(edgeProfile(name, 90, 'bottom'), name).toEqual([...edgeProfile(name, 0, 'right')].reverse());
      expect(edgeProfile(name, 90, 'left'), name).toEqual(edgeProfile(name, 0, 'bottom'));
      expect(edgeProfile(name, 180, 'top'), name).toEqual([...edgeProfile(name, 0, 'bottom')].reverse());
      expect(edgeProfile(name, 270, 'top'), name).toEqual(edgeProfile(name, 0, 'right'));
    }
  });

  it('rotatedEdgeStreets / rotatedArcs follow the same clockwise shift as rotatedRoadEdges', () => {
    for (const name of Object.keys(TILE_ZONES)) {
      for (const rot of ROTATIONS) {
        const expected = TILE_ZONES[name].edgeStreets.map((e) => EDGES[(EDGES.indexOf(e) + rot / 90) % 4]);
        expect(rotatedEdgeStreets(name, rot), name).toEqual(expected);
      }
    }
    // 1R arc is bottom-left; one clockwise quarter turn moves it to top-left.
    expect(rotatedArcs('1R', 90)).toEqual(['top-left']);
    expect(rotatedArcs('5R', 90)).toEqual(['bottom-right']);
    // The grid agrees with the arc: street corner cell where the arc is.
    expect(rotatedCells('1R', 90)[0][0].kind).toBe('street');
  });
});

/**
 * `TILE_METADATA.roadEdges` was corrected (7R, 8R, 16R, 17R, 18R, 19V, 20R,
 * 20V, 21R) to match `edgeStreets` after cross-checking all official
 * mission adjacencies, so the two data sets must now agree everywhere.
 */
describe('edgeStreets vs TILE_METADATA.roadEdges', () => {
  it('agrees for tiles 1-21', () => {
    for (const [name, meta] of Object.entries(TILE_METADATA)) {
      expect([...TILE_ZONES[name].edgeStreets].sort(), name).toEqual([...meta.roadEdges].sort());
    }
  });

  it('an edge whose three cells are all asphalt street is always an edgeStreet', () => {
    for (const [name, z] of Object.entries(TILE_ZONES)) {
      for (const edge of EDGES) {
        const prof = edgeProfile(name, 0, edge);
        const asphalt = prof.every((k) => k === 'street');
        if (!asphalt) continue;
        // open-ground-only edges (lawn, beach) are not roads
        const g = rotatedCells(name, 0);
        const cells =
          edge === 'top' ? g[0] : edge === 'bottom' ? g[2] : g.map((row) => row[edge === 'left' ? 0 : 2]);
        if (cells.some((x) => x.open)) continue;
        expect(z.edgeStreets, `${name} ${edge}`).toContain(edge);
      }
    }
  });

  it('rotatedEdgeStreets matches rotatedRoadEdges where the two data sets agree', () => {
    for (const name of Object.keys(TILE_METADATA)) {
      for (const rot of ROTATIONS) {
        expect([...rotatedEdgeStreets(name, rot)].sort(), name).toEqual([...rotatedRoadEdges(name, rot)].sort());
      }
    }
  });
});
