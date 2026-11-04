export const GRID_SIZE = 128;
export const MAP_GRID_CELLS = 5;
export const MAP_CANVAS_SIZE = GRID_SIZE * MAP_GRID_CELLS;

/**
 * Tile positions snap to half-cell steps on both axes, so a tile can sit
 * centered over the seam between two others. PlacedTile.gridX/gridY stay in
 * cell units but may therefore be multiples of 0.5 (old whole-number saves
 * are still valid - no migration).
 */
export const SNAP_STEP = 0.5;

/**
 * The editor's world is unbounded (negative grid coords are fine: everything
 * downstream is relative to the tiles' bounding box); this is only a sanity
 * clamp against runaway values, in cells from the origin on each axis.
 */
export const MAP_WORLD_LIMIT_CELLS = 100;

/**
 * Pixel center coordinate (on one axis) -> snapped grid coordinate in cell
 * units, clamped only to +-MAP_WORLD_LIMIT_CELLS. Shared by the
 * canvas's drag/modify handlers and the picker's drop handler so a dropped
 * tile lands exactly where a dragged-and-released one would. `step` is
 * overridable (1 = whole cells) for a narrow tile's lane axis, where a
 * 1/3-cell lane offset would otherwise round to a half-cell step.
 */
export function snapGridCoord(px: number, step = SNAP_STEP): number {
  const snapped = Math.round((px - GRID_SIZE / 2) / GRID_SIZE / step) * step;
  return Math.min(Math.max(snapped, -MAP_WORLD_LIMIT_CELLS), MAP_WORLD_LIMIT_CELLS);
}
