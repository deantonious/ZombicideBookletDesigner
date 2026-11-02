import { useState } from 'react';
import { GAMES, GENERATED_TILES, type GameId } from '../../data/gameManifest.generated';
import { TILE_NAMES, tileExpansion, type Expansion } from '../../data/assetManifest';

// 'zombicide2e' keeps using the hand-typed TILE_NAMES/TOKEN_CATEGORIES/
// Expansion system in assetManifest.ts unchanged; every other game reads
// from the generated manifest (GAMES/GENERATED_TILES/GENERATED_TOKENS) -
// see gameManifest.generated.ts and TilePicker's own doc comments on why
// the two systems are kept separate rather than migrated.
export type AnyGameId = 'zombicide2e' | GameId;

export const GAME_TABS: { id: AnyGameId; labelKey: string }[] = [
  { id: 'zombicide2e', labelKey: 'games.zombicide2e.label' },
  ...GAMES.map((g) => ({ id: g.id, labelKey: g.labelKey })),
];

export const EXPANSION_TABS: { id: Expansion; labelKey: string }[] = [
  { id: 'base', labelKey: 'tokens.expansionBase' },
  { id: 'zc', labelKey: 'tokens.expansionZC' },
  { id: 'fh', labelKey: 'tokens.expansionFH' },
  { id: 'rio', labelKey: 'tokens.expansionRio' },
  { id: 'pariz', labelKey: 'tokens.expansionPariz' },
  { id: 'cbe2', labelKey: 'tokens.expansionCBE2' },
  { id: 'sg', labelKey: 'tokens.expansionSG' },
];

const LAST_GAME_STORAGE_KEY = 'zc-last-game';

function readLastGame(): AnyGameId {
  try {
    const stored = localStorage.getItem(LAST_GAME_STORAGE_KEY);
    if (stored && GAME_TABS.some((g) => g.id === stored)) return stored as AnyGameId;
  } catch {
    // localStorage may be unavailable (e.g. private browsing) - fall through.
  }
  return 'zombicide2e';
}

export function firstExpansionFor(game: AnyGameId): string {
  if (game === 'zombicide2e') return EXPANSION_TABS[0].id;
  return GAMES.find((g) => g.id === game)!.expansions[0].id;
}

// Which game/expansion tab a placed tile's own art came from - used to
// jump the picker to a tile's source tabs when it's clicked on the canvas
// (see MapEditor). Checked against GENERATED_TILES first: a generated
// tile's id is already prefixed `<game>-<expansion>-...` (see
// scripts/import-tiles.mjs), so an exact-match lookup there is authoritative
// and cheap; only 2nd edition's hand-typed TILE_NAMES falls through to
// tileExpansion's own base/zc/fh/rio/pariz/cbe2/sg inference. Returns null for
// a name that matches neither (shouldn't happen for anything actually
// placed via the picker, but a hand-edited/imported campaign JSON could
// reference an unknown tile) - the caller leaves the current tabs alone.
export function gameAndExpansionForTile(tileName: string): { game: AnyGameId; expansion: string } | null {
  const generated = GENERATED_TILES.find((t) => t.id === tileName);
  if (generated) return { game: generated.game, expansion: generated.expansionId };
  if (TILE_NAMES.includes(tileName)) return { game: 'zombicide2e', expansion: tileExpansion(tileName) };
  return null;
}

// i18n key for a (game, expansion) pair's expansion tab label - mirrors
// TilePicker's own expansionTabs computation (2nd edition's hand-typed
// EXPANSION_TABS vs. every other game's GAMES-provided list) so a game/
// expansion badge shown elsewhere (MissionPage's "Material needed" list,
// TileDiagramView's chip coloring) reads with the exact same name the
// picker itself uses for that tab. Returns undefined for an unknown pair
// (mirrors gameAndExpansionForTile's own null-tolerance).
export function expansionLabelKeyFor(game: AnyGameId, expansionId: string): string | undefined {
  if (game === 'zombicide2e') return EXPANSION_TABS.find((e) => e.id === expansionId)?.labelKey;
  return GAMES.find((g) => g.id === game)?.expansions.find((e) => e.id === expansionId)?.labelKey;
}

// Shared game/expansion selection state for the map editor, lifted out of
// TilePicker so the game-tab row can render as its own full-width row
// above the browser/canvas columns (see MapEditor's render) while the
// expansion-tab row + picker grid (still TilePicker) stay controlled by
// this same state one level up. Was previously private state inside
// TilePicker with no other consumer, hence being its own hook now instead
// of two separate useState calls duplicated at each call site.
export function useGameSelector() {
  const [activeGame, setActiveGameState] = useState<AnyGameId>(readLastGame);
  const [activeExpansion, setActiveExpansion] = useState<string>(() => firstExpansionFor(readLastGame()));

  // Selecting a game resets the expansion row to that game's own first tab
  // (each game has an entirely different expansion set) and persists the
  // choice as a plain UI preference - never written to Campaign/Mission
  // data, since tiles/tokens from different games can be freely mixed on
  // one map (the tabs are a pure browsing filter, not an enforcement rule).
  function setActiveGame(game: AnyGameId) {
    selectGameAndExpansion(game, firstExpansionFor(game));
  }

  // Jumps both tabs directly, without resetting to the game's first
  // expansion - used when a placed tile is clicked on the canvas (see
  // MapEditor/gameAndExpansionForTile) to reveal its actual source
  // expansion, not just its game.
  function selectGameAndExpansion(game: AnyGameId, expansion: string) {
    setActiveGameState(game);
    setActiveExpansion(expansion);
    try {
      localStorage.setItem(LAST_GAME_STORAGE_KEY, game);
    } catch {
      // ignore write failures (e.g. storage disabled)
    }
  }

  return { activeGame, setActiveGame, activeExpansion, setActiveExpansion, selectGameAndExpansion };
}
