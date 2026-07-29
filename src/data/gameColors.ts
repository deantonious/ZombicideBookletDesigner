import type { GameId } from './gameManifest.generated';

// Fixed per-game-line color, used to visually flag which game a mission's
// map content comes from: a bulleted "Material needed" entry (MissionPage)
// colors its tile-id list in the group's game color (the game/expansion
// name itself stays plain bold black text), and the required-tiles
// diagram (TileDiagramView) colors each chip's tile-code text the same
// way - in both places the chip/list-item background stays the plain
// default grey/white, only the tile-id text is colored. A standalone
// "global" config rather than per-campaign - which game a given tile's
// art belongs to is a fixed fact about that asset, not something a
// campaign customizes.
type AnyGameId = 'zombicide2e' | GameId;

// Fixed hex per game line, specified by the user directly (not drawn from
// the dataviz-skill validated palette).
const GAME_COLORS: Record<AnyGameId, string> = {
  zombicide2e: '#00D2D3', // Modern Zombicide
  classic: '#3A5A40', // Classic Zombicide
  fantasy: '#9b1479', // Fantasy Zombicide
  scifi: '#483D8B', // SciFi Zombicide
  aotd: '#BDB76B', // Army of The Dead
  western: '#A0522D', // Western Zombicide
};

// Neutral fallback for a tile/token name that resolves to no known game
// (shouldn't happen for anything actually placed via the picker, but see
// gameAndExpansionForTile's own null-return caveat for hand-edited/
// imported campaign JSON) - loosely typed as `string` rather than
// `AnyGameId` so callers elsewhere in the app (useGameSelector.ts, which
// already has its own equivalent type) don't need to import this file's
// type just to call this function.
const DEFAULT_GAME_COLOR = '#757575';

export function gameColor(game: string): string {
  return (GAME_COLORS as Record<string, string>)[game] ?? DEFAULT_GAME_COLOR;
}
