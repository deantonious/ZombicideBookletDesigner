import { GENERATED_TILES } from './gameManifest.generated';

// Generated-game tile ids are `<game>-<expansion>-<code>` (e.g.
// "western-base-10R") - necessary for global uniqueness once merged into
// the app's flat public/images/tiles/ folder, but far too long to read as
// a required-tiles-diagram chip or in the "Tiles needed: ..." text line.
// The prefix length is deterministic (each id was built from exactly
// `${game}-${expansionId}-${code}`), so it can be stripped reliably even
// though expansionId itself can contain hyphens (e.g. "prison-outbreak").
// 2nd-edition tile names (e.g. "16V") aren't in the generated catalog and
// pass through unchanged - they're already short.
const LOCAL_CODE_BY_TILE_ID: Record<string, string> = Object.fromEntries(
  GENERATED_TILES.map((tile) => [tile.id, tile.id.slice(tile.game.length + tile.expansionId.length + 2)]),
);

export function tileDisplayCode(tileName: string): string {
  return LOCAL_CODE_BY_TILE_ID[tileName] ?? tileName;
}
