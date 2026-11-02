# Example campaign (`src/data/exampleCampaign.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

"Load Example" (sidebar) calls `createExampleCampaign()`, which
builds a full 3-mission campaign from the same factories the store uses
(`createMission`/`createObjective`/`createSpecialRule`/`createBloodStain`),
not a frozen JSON blob — every load gets fresh `nanoid()` ids.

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

The reusable placement helpers (`makeTile`, `createTokenFactory`, `roadPoint`, `streetMouth`, `roomPoint`, `spawnRotationForEdge`) and the map-design rules comment live in `src/data/mapPlacement.ts`.
