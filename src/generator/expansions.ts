import type { LibraryMission } from '../data/missionLibrary/types';
import { eligibleProceduralTiles } from './mapGenerator';

/**
 * Expansions worth listing in the wizard: those with procedural tiles
 * (zone data in `TILE_ZONES`) or at least one library mission that needs
 * them. `library` may be null/empty while the lazy library is still loading
 * (then only the tile-based ones are known).
 */
export function contributingExpansions(expansionIds: string[], library: LibraryMission[] | null): string[] {
  return expansionIds.filter(
    (id) => eligibleProceduralTiles([id]).length > 0 || (library ?? []).some((m) => m.materials.includes(id)),
  );
}
