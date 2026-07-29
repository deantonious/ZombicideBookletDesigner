import { GRID_SIZE } from './mapGeometry';
import type { TileRotation } from './types';

// Every tile art asset is expected to be square (one GRID_SIZE cell) - the
// map editor and booklet/print renderers both force-scale tile images to
// exactly GRID_SIZE x GRID_SIZE (independent X/Y scale factors), which
// silently stretches/distorts anything that isn't actually square. Zombicide
// Western's tiles 10/11/12 (R and V) are real exceptions - physically
// narrower "train car" tiles that are 3 board-squares wide but only 1
// board-square tall, instead of the usual 3x3 - so they get an explicit
// override here rather than being forced into a square like everything
// else. Ratios are relative to GRID_SIZE (1 = a normal tile's full width/
// height), hand-picked to the real physical proportions (3 wide x 1 tall)
// rather than the source scan's raw pixel aspect ratio (550x198, close to
// but not exactly 3:1 - likely scan-border noise).
export interface TileSizeRatio {
  widthRatio: number;
  heightRatio: number;
}

const TILE_SIZE_OVERRIDES: Record<string, TileSizeRatio> = {
  'western-base-10R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-10V': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-11R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-11V': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-12R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-12V': { widthRatio: 1, heightRatio: 1 / 3 },
};

const DEFAULT_RATIO: TileSizeRatio = { widthRatio: 1, heightRatio: 1 };

export function tileSizeRatio(tileName: string): TileSizeRatio {
  return TILE_SIZE_OVERRIDES[tileName] ?? DEFAULT_RATIO;
}

// Exported (not just module-private) so useFabricCanvas.ts's drag-snap
// handlers can derive the nearest lane from a raw pixel deviation without
// duplicating this constant.
export const LANE_STEP = GRID_SIZE / 3;

// Rotates a lane offset (defined along the tile's own unrotated
// perpendicular axis - see PlacedTile.subLane) into the screen-space
// {dx, dy} to add on top of the cell-center position, for whichever of
// the 4 allowed rotations (TileRotation) the tile is currently at. Only
// 4 discrete cases exist, so this is a lookup rather than trig. This is
// the single source of truth for the offset math, imported by both the
// map editor (useFabricCanvas.ts) and the booklet/print renderer
// (MapDiagramView.tsx), mirroring exactly how tileSizeRatio itself is
// already shared between those two call sites. Sign conventions were
// confirmed empirically via a throwaway Playwright script (drag a
// western-base tile toward one edge, screenshot, rotate 90 degrees,
// repeat) - see the Topic 2 implementation notes.
export function tileLaneOffset(
  tileName: string,
  rotation: TileRotation,
  subLane: number,
): { dx: number; dy: number } {
  const { widthRatio, heightRatio } = tileSizeRatio(tileName);
  if (widthRatio === 1 && heightRatio === 1) return { dx: 0, dy: 0 }; // square tiles never have a lane
  const offset = subLane * LANE_STEP;
  switch (rotation) {
    case 0:
      return { dx: 0, dy: offset };
    case 90:
      return { dx: -offset, dy: 0 };
    case 180:
      return { dx: 0, dy: -offset };
    case 270:
      return { dx: offset, dy: 0 };
  }
}
