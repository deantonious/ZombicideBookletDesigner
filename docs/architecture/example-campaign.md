# Example campaign (`src/data/exampleCampaign.json` / `exampleCampaign.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

"Load Example" (sidebar) calls `createExampleCampaign()`. The content is
`src/data/exampleCampaign.json`: a plain export of the app (the same JSON the
Export button writes) that the maintainer tunes by hand in the editor and
then replaces wholesale. It is not factory-built and `exampleCampaign.ts`
contains no layout/placement code - only the loader.

It is also loaded automatically on first launch (no autosave in IndexedDB at all, in `App.tsx`'s boot effect); an autosaved empty campaign (after Reset Campaign) stays empty.

## What the loader does on every call

- **Fresh deep copy**: the JSON is round-tripped through a string, so no
  object is shared between calls (mutating one load never affects the next).
- **New ids everywhere**: every `id` found in the JSON (campaign, missions,
  objectives, rules, tiles, tokens, sectors, stains, artworks, extra maps) is
  replaced by a new `nanoid()`. The replacement is a plain string replace over
  the serialised text, so every *reference* to an id follows automatically -
  notably decoration `page` keys of the form `extra-<ExtraMap.id>`
  (`decorationPages.ts`, `extraPageKey`). Without that, decorations on an
  extra map's page would fall back to the first page.
- **Subpath-safe assets**: exports store root-absolute public paths
  (`/images/default_cover.png`, `/images/items/*.png`). `coverPage.illustrationDataUrl`
  and every `artworks[].source` starting with `/` is passed through `assetUrl()`
  (`asset-urls.md`), otherwise they 404 under a subpath deployment. If the new
  JSON references any other public asset path from a field, convert it there too.
- Typed in one place: `JSON.parse(...) as unknown as Campaign`. The JSON is not
  type-checked, so `schemaVersion` migration/tolerance (`data-model.md`) is what
  keeps an old export loadable.

## Updating the example

Build the campaign in the app, Export it, and replace
`src/data/exampleCampaign.json` with the file (do not hand-edit it). Then run
`npx vitest run`: `exampleCampaign.test.ts` and the tests below fail loudly if
the new data breaks a rule. Mission positions, scales, legend sizes and
captions are whatever was saved in the export.

## Showcase content / enforced rules

`exampleCampaign.test.ts` (plus `campaignSettings.test.ts` and `mapCaption.test.ts`, which also load it) enforces:

- No one-sided street pairings between adjacent tiles on any map of any mission (see `tile-road-connectivity.md`). The old test for one use of each physical tile number per mission was removed with this hand-edited example, whose M3 uses tile 2 four times across its two maps, so the example can't be built from a single box of tiles.
- **Inline symbols** (`objectives-and-rules.md`): every `TEXT_SYMBOLS` token appears at least once across the missions' names, descriptions, objectives and rules, and at least one mission has `extraMaps` (`extra-maps.md`).
- Every map is named with its caption visible (`mapCaption.test.ts`).
- Settings defaults are valid (`campaignSettings.test.ts`).
- The last mission (M4 - Paper Trail) showcases the optional Objective Cards / Notes and a 1-column Info Box (`THE DOSSIER`) with an explicit `arrangement` (extra page after the mission page: cards in its left column, the info box before notes in its right column - `extra: { left: ['cards'], right: ['info:<id>', 'notes'] }`; ObjectiveCard1..5 tokens on the map, one blood stain on `cards-0`); the test asserts cards, notes, the 1-column info box, the regenerated ids/arrangement and a matching token per card. The id-regeneration loader walks every `id` key generically, so card/note/info-box ids (and `info:<id>` refs) are covered.
- Ids are unique and regenerated, copies share no references, every `extra-` decoration page key resolves to an extra map, cover/artwork paths equal `assetUrl(original)`, and mission 2 keeps the map beside the text: the test checks the RESOLVED arrangement (`resolveArrangement`: map `missionColumn`, `mission.right` empty, objectives then rules on the left), because the example is a plain app export and M2 still stores the legacy `rulesLayout: 'followObjectivesMapBeside'` + `layout.mapOwnPage: 'off'` (an untouched mission keeps its legacy fields until its layout is edited in the Mission layout panel).

The map-placement helpers (`makeTile`, `createTokenFactory`, `roadPoint`, `streetMouth`, `roomPoint`, `spawnRotationForEdge`) and the map-design rules comment live in `src/data/mapPlacement.ts`; the example no longer uses them, but the mission generator does.
