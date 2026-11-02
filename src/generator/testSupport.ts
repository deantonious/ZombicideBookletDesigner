/**
 * Test-only helpers shared by the generator invariant tests. They let the same invariants run on BOTH paths: the legacy 3x3
 * fallback (`setAnnotationSource({})`) and the annotation path (the committed approved faces).
 */
import { GRID_SIZE } from '../data/mapGeometry';
import { flatPoly } from '../data/tileAnnotations/arc';
import { pointInPoly } from '../data/tileAnnotations/geometry';
import { rotatedZones } from '../data/tileAnnotations/rotate';
import { rotatedCells } from '../data/tileZones';
import type { PlacedTile } from '../data/types';
import { approvedAnnotation } from './annotations';

/**
 * What lies at a world point: the real annotated zone when the tile's face is approved (so `kind` is the zone kind: street,
 * open, room, corridor, blocked), otherwise the 3x3 cell. `null` = a hole in the board. `room` is true for room AND corridor.
 */
export function zoneAt(tiles: PlacedTile[], x: number, y: number): { kind: string; room: boolean; open: boolean; annotated: boolean } | null {
  for (const t of tiles) {
    const fx = x / GRID_SIZE - t.gridX;
    const fy = y / GRID_SIZE - t.gridY;
    if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) continue;
    const ann = approvedAnnotation(t.tileName);
    if (ann) {
      const z = rotatedZones(ann, t.rotation).find((q) => pointInPoly([fx, fy], flatPoly(q)));
      if (z) return { kind: z.kind, room: z.kind === 'room' || z.kind === 'corridor', open: z.kind === 'open', annotated: true };
    }
    const c = rotatedCells(t.tileName, t.rotation)[Math.floor(fy * 3)][Math.floor(fx * 3)];
    return { kind: c.kind, room: c.kind === 'room', open: !!c.open, annotated: false };
  }
  return null;
}
