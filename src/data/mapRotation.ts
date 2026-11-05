import { GRID_SIZE } from './mapGeometry';
import type { MapSector, MapState, PlacedTile, TileRotation } from './types';

// Rotates a whole map 90 degrees clockwise as a rigid body (see
// docs/architecture/map-editor.md, "Rotate map"). World px, y down: a point
// (x, y) about a pivot box with top-left (ox, oy) and height H maps to
//   x' = ox + (H - (y - oy)),  y' = oy + (x - ox)
// so the box's top-left stays put. With tile cell bounds, ox = minX*G and
// H = (maxY - minY + 1)*G, which for a tile's grid coordinates reduces to
//   gridX' = minX + maxY - gridY,  gridY' = minY + (gridX - minX)
// computed directly in cell units (no px round-trip), so half-cell values stay
// exact. A narrow tile's subLane is unchanged: tileLaneOffset's table is itself
// a clockwise quarter-turn (rotation + 90 turns the offset vector the same way).

interface Box {
  ox: number; // px
  oy: number;
  bottom: number; // oy + H
}

const turnRotation = (r: number) => (((r + 90) % 360) + 360) % 360;

function itemBox(map: MapState): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const take = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const tok of map.tokens) take(tok.x, tok.y);
  for (const sec of map.sectors ?? []) {
    for (const r of sec.rects) {
      take(r.x, r.y);
      take(r.x + r.w, r.y + r.h);
    }
  }
  return Number.isFinite(minX) ? { ox: minX, oy: minY, bottom: maxY } : null;
}

export function rotateMapClockwise(map: MapState): MapState {
  const tiles = map.tiles;
  let tileMinX = Infinity;
  let tileMinY = Infinity;
  let tileMaxY = -Infinity;
  for (const t of tiles) {
    tileMinX = Math.min(tileMinX, t.gridX);
    tileMinY = Math.min(tileMinY, t.gridY);
    tileMaxY = Math.max(tileMaxY, t.gridY);
  }
  let box: Box | null;
  if (tiles.length > 0) {
    box = { ox: tileMinX * GRID_SIZE, oy: tileMinY * GRID_SIZE, bottom: (tileMaxY + 1) * GRID_SIZE };
  } else {
    box = itemBox(map);
  }
  if (!box) return map;
  const { ox, oy, bottom } = box;
  const px = (x: number, y: number) => ({ x: ox + (bottom - y), y: oy + (x - ox) });

  const newTiles: PlacedTile[] = tiles.map((t) => ({
    ...t,
    gridX: tileMinX + tileMaxY - t.gridY,
    gridY: tileMinY + (t.gridX - tileMinX),
    rotation: ((t.rotation + 90) % 360) as TileRotation,
  }));
  const newTokens = map.tokens.map((tok) => {
    const p = px(tok.x, tok.y);
    return { ...tok, x: p.x, y: p.y, rotation: turnRotation(tok.rotation) };
  });
  const result: MapState = { ...map, tiles: newTiles, tokens: newTokens };
  if (map.sectors) {
    result.sectors = map.sectors.map((sec): MapSector => {
      const next: MapSector = {
        ...sec,
        rects: sec.rects.map((r) => {
          const p = px(r.x, r.y + r.h);
          return { x: p.x, y: p.y, w: r.h, h: r.w };
        }),
      };
      if (sec.labelX !== undefined && sec.labelY !== undefined) {
        const p = px(sec.labelX, sec.labelY);
        next.labelX = p.x;
        next.labelY = p.y;
      }
      return next;
    });
  }
  return result;
}
