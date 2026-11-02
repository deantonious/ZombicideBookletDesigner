import { GRID_SIZE } from '../data/mapGeometry';
import { ROAD_INSET } from '../data/mapPlacement';
import { rotatedRoadEdges, type TileEdge } from '../data/tileMetadata';
import type { PlacedTile } from '../data/types';

/** Distance from the board edge to a lane hugging that edge (and to a mouth token). */
const EDGE_INSET = GRID_SIZE / 2 - ROAD_INSET;

export interface BoardSize {
  cols: number;
  rows: number;
}

/** Board size of a whole-cell tile layout that starts at (0,0). */
export function boardSize(tiles: PlacedTile[]): BoardSize {
  let cols = 0;
  let rows = 0;
  for (const t of tiles) {
    cols = Math.max(cols, Math.ceil(t.gridX) + 1);
    rows = Math.max(rows, Math.ceil(t.gridY) + 1);
  }
  return { cols, rows };
}

/** A straight street centerline segment lying along one tile edge. */
export interface Lane {
  orient: 'h' | 'v';
  /** Fixed coordinate: y for a horizontal lane, x for a vertical one. */
  fixed: number;
  /** Span along the lane, world px. */
  from: number;
  to: number;
  /** True when the lane hugs the board border (no paired neighbor strip). */
  onBorder: boolean;
}

/** A place where a street runs off the board: spot for Spawn / Exit tokens. */
export interface StreetMouth {
  x: number;
  y: number;
  /** Board edge the street leaves through. */
  edge: TileEdge;
}

/** Street lanes of one tile (one per rotated road edge). */
export function tileLanes(tile: PlacedTile, cols: number, rows: number): Lane[] {
  const G = GRID_SIZE;
  const gx = tile.gridX;
  const gy = tile.gridY;
  return rotatedRoadEdges(tile.tileName, tile.rotation).map((edge): Lane => {
    switch (edge) {
      case 'top':
        return { orient: 'h', fixed: gy > 0 ? gy * G : gy * G + EDGE_INSET, from: gx * G, to: (gx + 1) * G, onBorder: gy === 0 };
      case 'bottom':
        return {
          orient: 'h',
          fixed: gy < rows - 1 ? (gy + 1) * G : (gy + 1) * G - EDGE_INSET,
          from: gx * G,
          to: (gx + 1) * G,
          onBorder: gy === rows - 1,
        };
      case 'left':
        return { orient: 'v', fixed: gx > 0 ? gx * G : gx * G + EDGE_INSET, from: gy * G, to: (gy + 1) * G, onBorder: gx === 0 };
      case 'right':
        return {
          orient: 'v',
          fixed: gx < cols - 1 ? (gx + 1) * G : (gx + 1) * G - EDGE_INSET,
          from: gy * G,
          to: (gy + 1) * G,
          onBorder: gx === cols - 1,
        };
    }
  });
}

/** All street lanes on the board. */
export function allLanes(tiles: PlacedTile[]): Lane[] {
  const { cols, rows } = boardSize(tiles);
  return tiles.flatMap((t) => tileLanes(t, cols, rows));
}

/**
 * Distinct places where a street leaves the board. A lane exits through a
 * board edge when its tile sits on that edge and has no street strip of its
 * own along that edge (otherwise the street turns the corner instead).
 */
export function computeStreetMouths(tiles: PlacedTile[]): StreetMouth[] {
  const { cols, rows } = boardSize(tiles);
  const G = GRID_SIZE;
  const seen = new Set<string>();
  const out: StreetMouth[] = [];
  const add = (m: StreetMouth) => {
    const key = `${m.edge}:${Math.round(m.x)},${Math.round(m.y)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(m);
  };
  for (const t of tiles) {
    const edges = new Set(rotatedRoadEdges(t.tileName, t.rotation));
    for (const lane of tileLanes(t, cols, rows)) {
      if (lane.orient === 'h') {
        if (t.gridX === 0 && !edges.has('left')) add({ x: EDGE_INSET, y: lane.fixed, edge: 'left' });
        if (t.gridX === cols - 1 && !edges.has('right')) add({ x: cols * G - EDGE_INSET, y: lane.fixed, edge: 'right' });
      } else {
        if (t.gridY === 0 && !edges.has('top')) add({ x: lane.fixed, y: EDGE_INSET, edge: 'top' });
        if (t.gridY === rows - 1 && !edges.has('bottom')) add({ x: lane.fixed, y: rows * G - EDGE_INSET, edge: 'bottom' });
      }
    }
  }
  return out;
}
