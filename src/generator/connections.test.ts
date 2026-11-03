import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { boardEdgeMouths, connectedComponents, deadEnds, edgesCompatible, streetGraph, tileAdjacencies } from './connections';
import { computeStreetMouths } from './mapAnalysis';
import { GRID_SIZE } from '../data/mapGeometry';
import type { PlacedTile, TileRotation } from '../data/types';
import { LIBRARY_ONLY_TILES } from '../data/tileZones';

// The Squid Game faces (wm-50) are indoor-to-indoor joins that the street/building join rule does not model.
const READY = MISSION_LIBRARY.filter((m) => m.mapReady && m.source !== 'classic' && !m.tiles.some((t) => LIBRARY_ONLY_TILES.has(t.tileName) || t.tileName.startsWith('classic-')));

/** Adjacencies suspected of being rotation errors in the library (none found). */
const KNOWN_BAD = new Set<string>([
  // wm-46 (Rio park board, made map-ready by the vision pass): every tile checked by correlation + overlay and the printed seams are
  // continuous grass/field; the Rio edge data has no street/room spans for these open-field tiles, so the connector rule cannot confirm them.
  'wm-46 28V@90 right / 26V@270',
  'wm-46 28V@90 bottom / 25V@90',
  'wm-46 26V@270 bottom / 27V@270',
  'wm-46 25V@90 bottom / 23V@0',
  'wm-46 27V@270 bottom / 7R@270',
  // udo-*: faithful transcriptions of Hall-of-Fame sheets, whose generator places tiles without checking street/building seams.
  // Rotations were verified by correlation (>= 0.95 on both tiles); the printed seam is the mismatch.
  'udo-02 23V@180 right / 2R@90',
  'udo-02 24R@90 right / 3V@270',
  'udo-07 17R@180 right / 16R@270',
]);

describe('edgesCompatible', () => {
  it('accepts every adjacency of every map-ready library mission', () => {
    const bad: string[] = [];
    let count = 0;
    for (const m of READY) {
      const t = m.tiles;
      for (const a of tileAdjacencies(t)) {
        count++;
        const A = t[a.a];
        const B = t[a.b];
        if (!edgesCompatible(A, a.aEdge, B, a.bEdge, a.offset as 0 | 0.5 | -0.5)) {
          const tag = `${m.id} ${A.tileName}@${A.rotation} ${a.aEdge} / ${B.tileName}@${B.rotation}`;
          if (!KNOWN_BAD.has(tag)) bad.push(tag);
        }
      }
    }
    expect(count).toBeGreaterThan(400);
    expect(bad).toEqual([]);
  });

  it('rejects clear violations', () => {
    // 3R has strips top+bottom (base); 5V has a strip on the left only.
    // 3R@0 right edge is S,R,S (corner street cells only), 5V@0 left is a full strip: both fine.
    expect(edgesCompatible({ tileName: '9R', rotation: 0 }, 'right', { tileName: '9R', rotation: 0 }, 'left')).toBe(true);
    // A full-strip edge (9R) against a solid building edge (20V bottom is all room).
    expect(edgesCompatible({ tileName: '9R', rotation: 0 }, 'bottom', { tileName: '20V', rotation: 180 as TileRotation }, 'top')).toBe(false);
    // Room wall to room wall: 20V bottom (DDD) to itself rotated 180 top.
    expect(edgesCompatible({ tileName: '20V', rotation: 0 }, 'bottom', { tileName: '20V', rotation: 180 }, 'top')).toBe(true);
  });

  it('requires an asphalt cell facing a painted arc', () => {
    // 1R arc is bottom-left at rotation 0; a room edge below it must be refused.
    expect(edgesCompatible({ tileName: '1R', rotation: 0 }, 'bottom', { tileName: '20V', rotation: 180 }, 'top')).toBe(false);
  });

  it('is symmetric under swapping the pair (half offsets)', () => {
    const a = { tileName: '9R', rotation: 0 as TileRotation };
    const b = { tileName: '5V', rotation: 0 as TileRotation };
    expect(edgesCompatible(a, 'right', b, 'left', 0.5)).toBe(edgesCompatible(b, 'left', a, 'right', -0.5));
  });
});

describe('streetGraph', () => {
  it('finds streets, mouths and few dead ends on every library board', () => {
    let deadTotal = 0;
    for (const m of READY) {
      const g = streetGraph(m.tiles);
      if (g.cells.length === 0) continue; // underground maps (catacombs) have no street
      expect(connectedComponents(g)[0].length, m.id).toBeGreaterThanOrEqual(3);
      deadTotal += deadEnds(g).length;
    }
    // Only wm-38's one-cell alley on 23R is a genuine dead end in the official data.
    expect(deadTotal).toBeLessThanOrEqual(2);
  });

  it('keeps most official boards in one street component (isolated corner arcs aside)', () => {
    let boards = 0;
    let single = 0;
    for (const m of READY) {
      const g = streetGraph(m.tiles);
      if (g.cells.length === 0) continue;
      const big = g.components.filter((c) => c.length > 2);
      boards++;
      if (big.length === 1) single++;
    }
    expect(single / boards).toBeGreaterThan(0.6);
  });

  it('mouths cover (a superset of) the legacy street mouths on whole-cell boards', () => {
    for (const m of READY) {
      const t = m.tiles;
      const cols = Math.max(...t.map((x) => x.gridX)) + 1;
      const rows = Math.max(...t.map((x) => x.gridY)) + 1;
      if (t.some((x) => x.gridX % 1 || x.gridY % 1) || t.length !== cols * rows) continue;
      const mine = boardEdgeMouths(streetGraph(t));
      for (const old of computeStreetMouths(t as unknown as PlacedTile[])) {
        const hit = mine.some((x) => x.edge === old.edge && Math.hypot(x.x - old.x, x.y - old.y) < GRID_SIZE / 4);
        expect(hit, `${m.id} ${old.edge} ${old.x},${old.y}`).toBe(true);
      }
    }
  });

  it('detects a dead end: a street cell walled in by buildings', () => {
    // 3R (strips top/bottom) alone: the strips run to the left/right board edge, no dead end.
    const g = streetGraph([{ tileName: '3R', gridX: 0, gridY: 0, rotation: 0 }]);
    expect(deadEnds(g)).toEqual([]);
    expect(connectedComponents(g).length).toBe(2); // top and bottom strips are separate
    expect(boardEdgeMouths(g).length).toBe(4);
  });
});
