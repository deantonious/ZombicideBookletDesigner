import { GRID_SIZE } from '../data/mapGeometry';
import type { TileEdge } from '../data/tileMetadata';
import { rotatedDoorSpots } from '../data/tileDoors';
import { rotatedCells } from '../data/tileZones';
import { flatPoly } from '../data/tileAnnotations/arc';
import { deriveDoorwayKind, isIndoorZone } from '../data/tileAnnotations/doorways';
import { pointInPoly } from '../data/tileAnnotations/geometry';
import { rotatedDoorways, rotatedZones } from '../data/tileAnnotations/rotate';
import type { PlacedTile } from '../data/types';
import { approvedAnnotation } from './annotations';

export type DoorKind = 'exterior' | 'interior';

/** A doorway printed in a placed tile's art that opens from a room onto the street or into another room. */
export interface WorldDoorSpot {
  /** Index into the tiles array. */
  tile: number;
  /** The doorway centre on the wall line, world px. */
  x: number;
  y: number;
  /** Side of the room the doorway is on = the direction the door faces outward. */
  wall: TileEdge;
  /** Building key (`<tile index>:<building id>`), the same format the token placer uses. */
  building: string;
  /** Room zone key of the room behind the doorway. */
  room: string;
  /**
   * `exterior` = a building door onto the outside (street / open ground): CLOSED by default, so it never gets a Closed-door
   * token and starts open only with an Open-door token. `interior` = between two building zones (room|room, room|corridor),
   * across a tile seam too: OPEN by default, closed only by a Closed-door token, never given an Open-door token.
   */
  kind: DoorKind;
}

const DIR: Record<TileEdge, [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
/** How far past the wall the "does it face a street" probe looks, as a fraction of a tile. */
const PROBE = 0.06;

/**
 * Every printed doorway (`tileDoors.ts`) of the placed tiles whose far side is
 * usable: a street/open-ground cell or a room cell, on the same tile or across a
 * tile seam on the neighbouring tile. Doorways facing the board edge, a hole in
 * an irregular shape or blocked ground are dropped.
 */
export function doorSpots(tiles: PlacedTile[]): WorldDoorSpot[] {
  const grids = tiles.map((t) => rotatedCells(t.tileName, t.rotation));
  // Per tile with an approved annotation: its rotated zone polygons (a seam probe reads the real zone, not the 3x3 cell).
  const annotated = tiles.map((t) => {
    const ann = approvedAnnotation(t.tileName);
    return ann ? rotatedZones(ann, t.rotation).map((z) => ({ kind: z.kind, ring: flatPoly(z) })) : null;
  });
  /** What lies at a world point: `indoor` = a room/corridor, `blocked`, or outside (street / open ground); null = no tile. */
  const probeAt = (x: number, y: number): { indoor: boolean; blocked: boolean } | null => {
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const lx = (x - t.gridX * GRID_SIZE) / GRID_SIZE;
      const ly = (y - t.gridY * GRID_SIZE) / GRID_SIZE;
      if (!(lx >= 0 && lx < 1 && ly >= 0 && ly < 1)) continue;
      const zs = annotated[i];
      if (zs) {
        const z = zs.find((q) => pointInPoly([lx, ly], q.ring));
        if (z) return { indoor: isIndoorZone(z.kind), blocked: z.kind === 'blocked' };
      }
      const c = grids[i][Math.floor(ly * 3)][Math.floor(lx * 3)];
      return { indoor: c.kind === 'room', blocked: c.kind === 'blocked' };
    }
    return null;
  };
  const out: WorldDoorSpot[] = [];
  tiles.forEach((t, ti) => {
    const ann = approvedAnnotation(t.tileName);
    if (ann) {
      // Approved annotation: doorways are segments between two real zones (see tile-annotations.md).
      const zones = rotatedZones(ann, t.rotation);
      const byId = new Map(zones.map((z) => [z.id, z]));
      for (const d of rotatedDoorways(ann, t.rotation)) {
        const za = byId.get(d.zones[0]);
        const zb = d.zones[1] ? byId.get(d.zones[1]) : undefined;
        // The door belongs to a room: the first zone, or the second when only that one is a room.
        const [room, other] = za?.kind === 'room' ? [za, zb] : zb?.kind === 'room' ? [zb, za] : [undefined, undefined];
        if (!room || !room.building) continue;
        const mx = (d.a[0] + d.b[0]) / 2;
        const my = (d.a[1] + d.b[1]) / 2;
        // Direction facing out of the room: perpendicular to the doorway, away from the room's polygon centre.
        const ex = d.b[0] - d.a[0];
        const ey = d.b[1] - d.a[1];
        const len = Math.hypot(ex, ey) || 1;
        let nx = ey / len;
        let ny = -ex / len;
        const cx = room.poly.reduce((a, p) => a + p[0], 0) / room.poly.length;
        const cy = room.poly.reduce((a, p) => a + p[1], 0) / room.poly.length;
        if ((mx - cx) * nx + (my - cy) * ny < 0) [nx, ny] = [-nx, -ny];
        const wall: TileEdge = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : ny > 0 ? 'bottom' : 'top';
        const x = (t.gridX + mx) * GRID_SIZE;
        const y = (t.gridY + my) * GRID_SIZE;
        let kind: DoorKind;
        if (other) {
          if (other.kind === 'blocked') continue;
          kind = deriveDoorwayKind(room.kind, other.kind).kind ?? 'exterior'; // corridor counts as indoor
        } else {
          // Tile border = seam doorway: always interior (join rule: a building side on a tile edge faces another building or
          // nothing). It needs a building room on the neighbouring tile; the board edge, blocked ground or an outside zone
          // there (a join-rule violation) means no door token can ever go on it.
          const beyond = probeAt(x + nx * PROBE * GRID_SIZE, y + ny * PROBE * GRID_SIZE);
          if (!beyond || beyond.blocked || !beyond.indoor) continue;
          kind = 'interior';
        }
        if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 4)) continue;
        out.push({ tile: ti, x, y, wall, building: `${ti}:${room.building}`, room: `${ti}:${room.id}`, kind });
      }
      return;
    }
    for (const d of rotatedDoorSpots(t.tileName, t.rotation)) {
      const room = grids[ti][d.room[0]][d.room[1]];
      if (room.kind !== 'room' || !room.building || !room.room) continue;
      const x = (t.gridX + d.fx) * GRID_SIZE;
      const y = (t.gridY + d.fy) * GRID_SIZE;
      const [dx, dy] = DIR[d.wall];
      const beyond = probeAt(x + dx * PROBE * GRID_SIZE, y + dy * PROBE * GRID_SIZE);
      if (!beyond || beyond.blocked) continue;
      // Two tiles can both list the same seam doorway: keep one.
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 4)) continue;
      out.push({ tile: ti, x, y, wall: d.wall, building: `${ti}:${room.building}`, room: `${ti}:${room.room}`, kind: beyond.indoor ? 'interior' : 'exterior' });
    }
  });
  return out;
}

/** Bar-on-the-wall rotation of our Door-Closed art (bar on the left at rotation 0) for a door facing `wall`. */
export const DOOR_ROTATION: Record<TileEdge, number> = { left: 0, top: 90, right: 180, bottom: 270 };
