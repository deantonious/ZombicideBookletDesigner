# Example campaign (`src/data/exampleCampaign.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

"Load Example" (sidebar) calls `createExampleCampaign()`, which
builds a full 3-mission campaign from the same factories the store uses
(`createMission`/`createObjective`/`createSpecialRule`/`createBloodStain`),
not a frozen JSON blob — every load gets fresh `nanoid()` ids.

It is also loaded automatically on first launch (no autosave in IndexedDB at all, in `App.tsx`'s boot effect); an autosaved empty campaign (after Reset Campaign) stays empty.

Tile layouts are hand-picked combinations of tile name + rotation verified
against `tileMetadata.ts` to pair correctly (see `tile-road-connectivity.md`). Three placement
helpers cover the three kinds of spots a token goes: `roadPoint(gridX,
gridY, edge, along?)` for a point on a tile's own street strip,
`streetMouth(cols, rows, edge, line)` for the spot where a boulevard runs
off the board (Spawn/Exit tokens — `line` is the grid line the boulevard
is centered on), and `roomPoint(gridX, gridY, fx, fy)` for a point inside
a building room at fractional coordinates of the *rotated* art (fractions
were read off the tile PNGs by eye; the rotation mapping is in its doc
comment). `exampleCampaign.test.ts` is a permanent regression test that
walks every mission's tiles and asserts no one-sided street pairs — if you
edit a mission's tile layout, this will catch a mismatched edge.

Car and spawn-zone token art have different native orientations (car PNGs
are portrait/nose-up at rotation 0, spawn-icon PNGs are landscape), so
"rotate to match the street direction" is a different formula for each —
see `spawnRotationForEdge` (cars: vertical streets = 0°/180°, horizontal =
90°/270°, opposite for spawn icons). The full map-design rules the
missions follow (unique physical tile numbers per mission — `R`/`V` are
two faces of the same tile, one Survivor Starting Zone in a room, one Exit
at a street mouth, spawns at street mouths, ≤2 cars and only on ≥3x3
maps, crates/objectives inside rooms, no play-state tokens) are documented
in a comment block in `exampleCampaign.ts` itself — read it before editing
the missions; only the street-pairing rule is machine-checked.

## Showcase content

The example doubles as a feature showcase (`exampleCampaign.test.ts` enforces it):

- **Inline symbols** (`objectives-and-rules.md`): every `TEXT_SYMBOLS` token appears at least once across the three
  missions - dice `[d1]`..`[d6]` as a roll table in M2's "Rival Scavengers" (rule descriptions do NOT preserve
  newlines, so the outcomes are inline sentences), `[noise]`, `[spawn]`, `[objective-blue|red|green]`, `[door]`, `[exit]`
  in M1/M2/M3 objectives and rules, and the white `[objective]` in M3's radio objective.
- **Extra maps**: M3 has `mapLabel: 'The Crossroads'` plus one `extraMaps` entry, "Radio Tower" (`radioTowerMap()`), a
  2x1 board of 3R + 4R (both rotated 90, N-S boulevard between them, no corner arcs). Tile numbers are unique per
  MISSION across all its maps, so the second map uses 3R/4R, not numbers already on the main map. It has its own Survivor
  Starting Zone, two Spawns at the boulevard mouths and a white Objective, but no Exit (a mission has one Exit, on the
  main map); M3's "Split Up" rule lets Map 2 Survivors count as in the Exit zone once that Objective is taken. The
  street-pairing test and a per-mission tile-number uniqueness test walk every map via `missionMaps`.

- **Map names**: every map is named and its caption forced on (`mapLabelVisible: true` / `labelVisible: true`): M1 "The Supermarket Block",
  M2 "The Clinic District", M3 "The Crossroads" + "Radio Tower" (guarded by `mapCaption.test.ts`). The inline caption costs 18px of map
  height (`INLINE_CAPTION_HEIGHT`). M3's free tile diagram sits at `diagramPosition (527, 970)`, under the right-hand legend
  (it used to overlap the legend's last row) and inside the 40px bottom margin; M2's toolkit artwork was nudged up so it
  clears the caption. Auto layout would push M3's map to its own page, which is why the diagram stays free-placed.

The reusable placement helpers (`makeTile`, `createTokenFactory`, `roadPoint`, `streetMouth`, `roomPoint`, `spawnRotationForEdge`) and the map-design rules comment live in `src/data/mapPlacement.ts`.
