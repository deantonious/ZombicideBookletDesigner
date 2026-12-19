# Multi-game tile/token catalog (`scripts/import-tiles.mjs`, `gameManifest.generated.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

The map editor supports 6 Zombicide game lines: Modern Zombicide (Zombicide
2nd edition, the original, 100% hand-typed in `assetManifest.ts` — see the
Tile road connectivity doc, `tile-road-connectivity.md`, and its
`TOKEN_CATEGORIES`/`TOKEN_EXPANSIONS` tables) plus 5 more (Classic
Zombicide, Fantasy Zombicide, SciFi Zombicide, Army of The Dead, Western
Zombicide) imported in bulk from a sibling `../new_tiles/`
folder (outside the repo, never modified — the import script only reads
from it). At ~789 source files across 5 games, hand-typing arrays the way
2nd-edition's data is authored wasn't practical, so this is the repo's
first (and so far only) generated-data pipeline: `scripts/import-tiles.mjs`
(`npm run import-tiles -- --dry-run`, then for real) is a one-time,
re-runnable plain Node script (no new devDependency — the app is a
client-only SPA, so this can only ever run as an offline tool, never at
runtime) that copies/renames source art into the existing flat
`public/images/{tiles,tokens,objectives,survivors,zombies}/` folders and
emits `src/data/gameManifest.generated.ts` (header comment says don't
hand-edit) plus patches to all three locale files.

**Naming**: `<gameSlug>-<expansionSlug>-<localCode>.png` (e.g.
`western-base-10R.png`, `classic-rue-morgue-1R.png`) — required because
tile/token filenames collide constantly across games (every game has its
own "1R"). `assetManifest.ts` gets three small **additive** patches
(`GENERATED_TOKEN_FOLDER`/`GENERATED_TOKEN_SCALE` fallback lookups in
`tokenImageUrl`/`defaultTokenScale`; `tileImageUrl` needed no change at
all, already a pure string builder) — 2nd edition's hand-typed
`TILE_NAMES`/`TOKEN_CATEGORIES`/`TOKEN_EXPANSIONS`/`TOKEN_SCALE_OVERRIDES`
stay byte-for-byte untouched, since that data was verified against
physical box contents (including hash-collision disambiguation) a
mechanical importer would get wrong. `useFabricCanvas.ts`/
`campaignStore.ts`/`TokenLegendBox.tsx` needed **zero** changes — they only
ever call `tileImageUrl`/`tokenImageUrl`/`defaultTokenScale` generically by
string name, with no game/expansion type flowing through them anywhere.

**Classification gotchas actually hit during the import** (useful context
if re-running the script against new source art):
- **Tile vs. token can't be told apart by a size ceiling** — real token/
  component art (cars, tents, vaults, rubble, helicopters) legitimately
  spans the same wide size range as some junk files, so an early
  `width <= 200 && height <= 200` "token" cutoff wrongly flagged dozens of
  real components as ambiguous. A full pixel-dimension histogram across
  all ~650 source files (this session's investigation, not obvious
  upfront) showed a hard gap between 425px and 550px with *zero* files in
  it, and critically that `width === 550` alone is 100% reliable — it
  correctly includes 6 Western tiles that are a narrower 550×198 shape
  (see tileShapeOverrides below) that a naive "must be square" check would
  have missed entirely.
- **Dedup must hash file *content*, never trust the filename pattern
  alone.** Most `-N`-suffixed duplicate clusters (e.g. 18 byte-identical
  copies of one objective icon) really are identical, but at least one
  real case wasn't (`classic/1 Zombicide`'s "Objective Green-1.png" vs
  "Objective Green.png" hash-*mismatch* despite matching the dedup naming
  pattern) — the script keeps both as distinct entries and flags the
  mismatch in its report rather than guessing.
- **Keyword-based token categorization gets specific names wrong** in
  predictable ways (a word like "wolf" matches both `Zombie Wolfz`, a real
  enemy, and `Familiar Wolf`, an ally token) — fixed via a small
  `CATEGORY_OVERRIDES` map in the script, by full id, same pattern as
  `assetManifest.ts`'s `TOKEN_SCALE_OVERRIDES`. Re-check the script's
  report's "low-confidence category" list after any re-run for new cases
  like this.
- Road-edge connectivity (`TILE_METADATA`) is **not** authored for any of
  the imported tiles and isn't a script goal — same fail-safe-to-`[]`
  tolerance the existing game's tiles 22-35 already rely on (see Tile road
  connectivity in `tile-road-connectivity.md`); backfilling it is hand-inspection work for later,
  same as it always has been.

**Non-square tiles** (`src/data/tileShapeOverrides.ts`): every tile render
path forces art to exactly one `GRID_SIZE` cell via *independent* X/Y scale
factors (`useFabricCanvas.ts`'s Fabric `scaleX`/`scaleY`, `MapDiagramView`'s
CSS `width`/`height`) — correct for every tile except Western's 10/11/12
(R and V), real physical "train car" tiles that are 3 board-squares wide
but only 1 tall instead of the usual 3×3, which were getting stretched
into a distorted square. `tileSizeRatio(tileName)` returns a
`{ widthRatio, heightRatio }` override (hand-picked as an exact 1/3 for
these six, not the source scan's raw ~198/550 pixel ratio, which has some
border noise) consumed at both render sites; the smaller box is **centered**
within its full `GRID_SIZE` cell rather than anchored to a corner —
`useFabricCanvas` gets this for free (`originX/Y: 'center'` was already
how every tile is positioned), `MapDiagramView` adds the centering offset
explicitly to its `left`/`top` so the two stay pixel-consistent with each
other, and so `rotate()` (which pivots on the box's own center by default
in both Fabric and CSS) rotates in the same place either way. The
grid/bounds/outline system (`tileDiagram.ts`'s `getTileBounds`/
`getMapOutlineSegments`/etc.) is deliberately **not** touched — a narrow
tile still logically occupies one full cell for adjacency/layout purposes,
only its own rendered art is smaller within that cell.

**Short tile codes** (`src/data/tileDisplay.ts`): the generated ids are far
too long to read as a required-tiles-diagram chip or in the "Tiles needed:
..." mission text (`western-base-10R` vs. `10R`) — `tileDisplayCode(name)`
strips the `<game>-<expansion>-` prefix using each `GeneratedTile`'s own
known `game`/`expansionId` string lengths (reliable even though an
`expansionId` itself can contain hyphens, e.g. `prison-outbreak`, which
rules out splitting on hyphen position). 2nd-edition names aren't in the
generated catalog and pass through unchanged — already short. Used in
`TileDiagramView.tsx`'s chip text, `MissionPage.tsx`'s "Tiles needed:"
line, and `TilePicker.tsx`'s thumbnail tooltips.

**`TilePicker.tsx`'s two-level tab system**: a game-tab row (`GAME_TABS` =
`'zombicide2e'` + every generated `GameId`) sits above the existing
expansion-tab row; selecting a game recomputes which expansion tabs show
(`GAMES.find(...).expansions`, or the original hardcoded `EXPANSION_TABS`
for 2nd edition) and resets `activeExpansion` to that game's first one, so
a stale expansion id is never shown against the wrong game's tab set. The
picker's `sections` computation branches the same way: 2nd edition filters
the original `TILE_NAMES`/`TOKEN_CATEGORIES` exactly as before, every other
game filters `GENERATED_TILES`/`GENERATED_TOKENS` by
`game === activeGame && expansionId === activeExpansion` — both branches
feed the identical `<img>` rendering/`handleDragStart` drag-ghost code, no
duplication. The active game is remembered via
`localStorage['zc-last-game']` as a pure UI preference — **never** written
to `Campaign`/`Mission` data, since tiles/tokens from different games can
be freely mixed on one map (the tabs are a browsing filter, not an
enforcement rule; nothing else in the app enforces expansion consistency
either). The two rows use an intentionally different color scheme (game
row: black background/yellow text, inverted on the active tab; expansion
row: the original white/black) plus small "GAME"/"EXPANSION" labels above
each — an earlier version reused identical styling for both rows and they
were genuinely hard to tell apart at a glance.


**Locale merging**: `scripts/import-tiles.mjs` exports the pure helper
`mergeLocaleGames(existingGames, generatedGames, locale)` (unit-tested in
`scripts/import-tiles.test.mjs`; CLI work is guarded by an `import.meta.url`
check so importing the helper has no side effects). For `en`, generated
English labels win. For non-`en` locales (`es`/`fr`), any existing non-empty
string at the same key (including `games.zombicide2e.label`) is preserved;
only missing/empty keys fall back to the English label. Official product
titles stay in English while generic family/base labels are translated.
Side effect: because the side ribbon's default edition text comes from the
theme's `labelKey`, the default ribbon edition is now localized too (e.g.
`"ZOMBICIDE MODERNO"` / `"ZOMBICIDE MODERNE"`).

## Squid Game expansion (2E, `sg`, tiles 36-39) - hand-added, not generated

Zombicide 2E's Squid Game box (4 double-sided tiles 36-39, white/red tokens) is a normal 2E expansion, so it follows
the Rio/PariZ path (hand-typed `assetManifest.ts`, `Expansion` id `sg`, `tileExpansion()` n >= 36, label
`tokens.expansionSG` in en/es/fr, `EXPANSION_TABS`), not `import-tiles.mjs`.

**Faces shipped (5 of 8)**: `36V 37R 37V 38V 39R`, PNG 500x500 (Rio/PariZ are 550, 1-21 are 250; rendering rescales).
`36R`, `38R`, `39V` are NOT shipped: the only source is the rulebook's ~160 px/tile maps covered with tokens.
They are absent from `TILE_NAMES`; add them if clean art turns up (then also `tileExpansion`/`build-library.mjs` `TILE_NAMES`).

**Provenance** (art stays out of git except the final PNGs; raw downloads/PDFs were never committed):
- `36V 37V 38V 39R`: official art from zombicide.com's Squid Game page (500x500, tile + wall bleed). Aligned to the WM50
  print with OpenCV ECC (affine, scale 0.961, offset ~9.5 px = the bleed is cropped), so the catalog image is exactly
  the tile footprint. Orientation = the WM50 map orientation (36V/38V were rotated 180, 39R 270 vs the web image);
  `37V` has no map reference and keeps the published orientation (bleed cropped the same way).
- `37R`: no clean art exists; it is the 37R cell of the WM50 token-free map (3186x2124 image object on page 2) un-faded.
  WM prints are washed out (baked in). A per-channel monotone LUT (median per input level, smoothed) was fit on the
  aligned, blurred interiors of 36V/38V/39R (corners/labels/edges and high-gradient pixels excluded). Leave-one-face-out
  RMSE (0-255): LUT 9.3 / 9.3 / 4.1 (mean 7.6) vs raw fade 77 / 67 / 59; the 3x3 linear (9.3), quadratic (8.1) and cubic (8.6)
  colour models were worse. Caveat: the existing catalog art for `5V`/`8V` is the SAME faded WM print (RMSE 10 to the raw
  WM50 crop, mean saturation 12 vs 17 raw vs 47 un-faded), so un-fading cannot be validated against them and the new
  tiles look more saturated than 5V/8V on one map. Corner labels ("37R") of that crop remain in the art.
- Tokens come from the WM50 PDF image objects (alpha kept): `Spawn-White`, `Objective-White`, `Door-Closed-White`
  (rotated so the bar is on the left like the other doors), `SquidGame-SpecialZone` (pink target; the box has 8 with
  circle/triangle/square symbols, only the circle exists as a clean object), `SquidGame-YoungHee` (doll). Scales in
  `TOKEN_SCALE_OVERRIDES`. Not added: open white door, activation tokens, other special-zone symbols (no clean source).

**Zone data, generator pool**: `tileZones.ts` has 3x3 `RAW` entries for the five faces (editor/library/`rotatedCells`
consumers need them) but `LIBRARY_ONLY_TILES` keeps them out of the procedural generator (`eligibleProceduralTiles`,
candidate table). No `tileDoors`/annotation (`tile-annotations.md`) data and no `TILE_METADATA` road edges (all indoor/
courtyard, `[]`). Tests that apply the street/building join rule to every map-ready library mission skip missions
using these faces (indoor-to-indoor joins are outside that rule). The wizard's tile chips list only generator-eligible tiles.

## Tile colour variants ("Tile colours" app setting)

`Campaign.settings.tileColourMode` ('faded' default | 'vivid'; stored on the campaign, mirrored to `appSettingsStore` so non-React `tileImageUrl` can read it; control in `AppSettingsPanel`).
`tileImageUrl(name, mode = store value)` (`assetManifest.ts`, still through `assetUrl()`) resolves:
faded mode -> `VIVID_ORIGINAL_TILES.has(n) ? tiles-faded/<n>.webp : tiles/<n>.png`; vivid mode -> `VIVID_ORIGINAL_TILES.has(n) ? tiles/<n>.png : tiles-vivid/<n>.webp`.
`public/images/tiles/*.png` is never modified. The variants (webp q85, identical pixel size and alpha, ~18.4 MB total: tiles-vivid 17 MB / 290 files,
tiles-faded 1.4 MB / 21 files) and `src/data/tileVariants.generated.ts` come from `python -I scripts/tiles/make-tile-variants.py`
(re-runnable, ~1 min; `--only <substr>`, `--sheet out.png` for an original|variant contact sheet). Adding a tile set = add its set
to `FADED_SETS` (or `VIVID_SETS`) in that script and re-run.

**Classification** (interior luma p1 / mean saturation, corner labels and 7% border excluded): faded = 1-21, 22-35, classic-*, fantasy-*, scifi-*,
western-*; full colour = 36-39 (Squid Game) and aotd-* (dark point 27-33, sat 62-72 vs 14-30 and dark point 110-138 for the rest).
**Vivid** inverts the wash `c' = d + c*(255-d)/255` -> `c = (c'-d)*255/(255-d)` (clamped; black label ink stays black), then a saturation
multiplier about the luma and a mild smoothstep S-curve. Parameters (d, sat, curve): 1-21 136/1.45/0.15 (d nudged per tile towards its own p1,
clamped -10/+8); 22-35 118/1.15/0.15; classic 130/1.65/0.20; fantasy 112/1.70/0.30 (set value only: frame lines at luma 58 make p1 unreliable);
scifi 108/1.35/0.20 (set value only); western 112/1.60/0.25. **Fade** (full-colour sets): saturation x0.90 then `130 + c*(125/255)`, giving mean sat ~15 and
median luma ~195 like the 2E faded tiles (17 / 193).

**Consumers re-render/reload on change**: `MapDiagramView`, `TilePicker`, the wizard hover preview and `MapThumbnail` call `useTileColourMode()` and pass the mode
to `tileImageUrl` (MapThumbnail's URL-keyed image cache needs no change because the URL differs per mode; its draw effect depends on the mode). The
fabric editor swaps placed tiles in place (see `map-editor.md`). Print uses the same render path, so it follows the setting.
Known limit: original tiles already faded in the source (e.g. 5V/8V) restore to a slightly dark/blue look; Vivid is an enhancement, not the true art.
