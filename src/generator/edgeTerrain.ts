import type { TileRotation } from '../data/types';
import type { TileEdge } from '../data/tileMetadata';

/**
 * Edge terrain rule (procedural generator only; `edgesCompatible` and the editor / library missions are unaffected).
 *
 * `edgesCompatible` classifies open ground and blocked cells (sea) alike as 'G', so any ground met any ground and a
 * beach / sea edge could end up mid-board touching park grass. The generator therefore also requires:
 *  1. an edge labelled 'sea' never has a neighbour (it faces the board edge or a hole of an irregular shape; this
 *     includes half-offset neighbours);
 *  2. two touching edges that both carry a terrain label must carry the SAME label (grass-grass, beach-beach, ...);
 *     an unlabelled edge (streets, buildings, anything not listed) matches everything.
 *
 * Labels are read from the tile art at rotation 0 (sea is also on 22V / 24V although `tileZones` marks those cells 'o').
 */
export type Terrain = 'sea' | 'beach' | 'grass' | 'field' | 'paved';

const T = (terrain: Terrain, ...edges: TileEdge[]) => edges.map((e) => [e, terrain] as const);

function build(...groups: (readonly (readonly [TileEdge, Terrain])[])[]): Partial<Record<TileEdge, Terrain>> {
  return Object.fromEntries(groups.flat());
}

/** Terrain per edge at rotation 0. */
export const EDGE_TERRAIN: Record<string, Partial<Record<TileEdge, Terrain>>> = {
  '10V': build(T('field', 'top', 'bottom', 'left', 'right')),
  '11V': build(T('field', 'top', 'bottom', 'left', 'right')),
  '13R': build(T('field', 'bottom', 'left', 'right')),
  '15R': build(T('field', 'bottom', 'left', 'right')),
  '14R': build(T('paved', 'bottom', 'left', 'right')),
  '16V': build(T('paved', 'bottom', 'left', 'right')),
  '22V': build(T('sea', 'left'), T('beach', 'top', 'bottom')),
  '23V': build(T('grass', 'left')),
  '24R': build(T('grass', 'top', 'right', 'bottom')),
  '24V': build(T('sea', 'top'), T('beach', 'left', 'right')),
  '25R': build(T('grass', 'right', 'bottom')),
  '25V': build(T('grass', 'top', 'left')),
  '26V': build(T('grass', 'top', 'bottom', 'left')),
  '27V': build(T('grass', 'top', 'bottom', 'left', 'right')),
  '28R': build(T('sea', 'bottom'), T('beach', 'left', 'right')),
  '28V': build(T('grass', 'top', 'bottom', 'right')),
  '31R': build(T('grass', 'top', 'right', 'bottom')),
  '32R': build(T('grass', 'top', 'right', 'bottom')),
  '33R': build(T('grass', 'top', 'right', 'bottom')),
  '34R': build(T('grass', 'top', 'right', 'bottom')),
};

const EDGES: TileEdge[] = ['top', 'right', 'bottom', 'left'];

/** Terrain of the board-space `edge` of a tile rotated clockwise (same shift as `rotatedEdgeStreets`). */
export function rotatedEdgeTerrain(tileName: string, rotation: TileRotation, edge: TileEdge): Terrain | undefined {
  const base = EDGE_TERRAIN[tileName];
  if (!base) return undefined;
  const steps = (rotation / 90) % 4;
  const original = EDGES[(EDGES.indexOf(edge) - steps + 4) % 4];
  return base[original];
}

/** Two joined edges match when either is unlabelled or both carry the same terrain. */
export function terrainCompatible(a: Terrain | undefined, b: Terrain | undefined): boolean {
  return a === undefined || b === undefined || a === b;
}
