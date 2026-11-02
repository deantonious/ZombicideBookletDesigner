import type { PlacedTile } from '../../data/types';
import { edgesCompatible, tileAdjacencies } from '../connections';

/** Adjacent tiles (whole- or half-cell) that fail `edgesCompatible`. */
export function findRoadMismatches(tiles: PlacedTile[]): string[] {
  const problems: string[] = [];
  for (const a of tileAdjacencies(tiles)) {
    const A = tiles[a.a];
    const B = tiles[a.b];
    if (!edgesCompatible(A, a.aEdge, B, a.bEdge, a.offset as 0 | 0.5 | -0.5)) {
      problems.push(`${A.tileName}@${A.rotation}(${A.gridX},${A.gridY}) ${a.aEdge} <-> ${B.tileName}@${B.rotation}`);
    }
  }
  return problems;
}
