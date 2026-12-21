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

/**
 * The Zombicide 1st edition ("Classic") boxes whose tiles a library mission can need (DD4 is printed with Toxic City Mall tiles). They are separate collection
 * entries (never part of the 2E presets, not owned by default); `labelKey` reuses the editor's `games.classic.expansions.*`
 * names. The ids are what `build-library.mjs` writes into `LibraryMission.materials` for them. The procedural
 * generator never uses them (`TILE_ZONES` has no Classic data), they only decide which of those missions are playable.
 */
export const CLASSIC_EXPANSIONS: { id: string; labelKey: string }[] = [
  { id: 'classic-base', labelKey: 'games.classic.expansions.base' },
  { id: 'classic-prison-outbreak', labelKey: 'games.classic.expansions.prison-outbreak' },
  { id: 'classic-toxic-city-mall', labelKey: 'games.classic.expansions.toxic-city-mall' },
  { id: 'classic-rue-morgue', labelKey: 'games.classic.expansions.rue-morgue' },
  { id: 'classic-angry-neighbors', labelKey: 'games.classic.expansions.angry-neighbors' },
];

export const CLASSIC_EXPANSION_IDS: string[] = CLASSIC_EXPANSIONS.map((e) => e.id);

export const isClassicExpansion = (id: string): boolean => id.startsWith('classic-');

export interface ExpansionGroup {
  gameLabelKey: string;
  expansions: { id: string; labelKey: string }[];
}

/**
 * Collection-step menu: one group per base game that contributes (procedural tiles or library missions). Add another
 * game by pushing an entry here. Empty groups are dropped.
 */
export function expansionGroups(
  tabs: { id: string; labelKey: string }[],
  library: LibraryMission[] | null,
): ExpansionGroup[] {
  const ids = new Set(contributingExpansions(tabs.map((e) => e.id), library));
  const groups: ExpansionGroup[] = [
    { gameLabelKey: 'games.zombicide2e.label', expansions: tabs.filter((e) => ids.has(e.id)) },
    {
      gameLabelKey: 'games.classic.label',
      expansions: CLASSIC_EXPANSIONS.filter((e) => (library ?? []).some((m) => m.materials.includes(e.id))),
    },
  ];
  return groups.filter((g) => g.expansions.length > 0);
}
