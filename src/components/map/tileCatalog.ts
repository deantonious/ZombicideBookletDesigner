import { TILE_NAMES, tileExpansion } from '../../data/assetManifest';
import { GAMES, GENERATED_TILES } from '../../data/gameManifest.generated';
import { EXPANSION_TABS, type AnyGameId } from './useGameSelector';

export function expansionTabsForGame(game: AnyGameId): { id: string; labelKey: string }[] {
  return game === 'zombicide2e' ? EXPANSION_TABS : GAMES.find((g) => g.id === game)!.expansions;
}

/** Shared list of tile names/ids belonging to a `(game, expansion)` tab. */
export function tileNamesForGameExpansion(game: AnyGameId, expansionId: string): string[] {
  if (game === 'zombicide2e') {
    return TILE_NAMES.filter((name) => tileExpansion(name) === expansionId);
  }
  return GENERATED_TILES.filter((tile) => tile.game === game && tile.expansionId === expansionId).map(
    (tile) => tile.id,
  );
}
