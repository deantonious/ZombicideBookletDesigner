# Classic token hand fixes

`detect-classic-tokens.py` misses things (spawn zones, exits, start areas, cars under objectives, white open doors, barricades...). Corrections live here, one
file per mission, `classic-<id>.json`. They are applied by `build-library.mjs` (`applyClassicFixes`) on top of `tokens/classic-<id>.json`, so they **survive
detector re-runs**. Never edit `tokens/classic-*.json` by hand.

## Format

```json
{
  "add":     [{ "tokenName": "classic-base-Car-Police", "x": 256, "y": 202, "rotation": 352, "scale": 0.2 }],
  "remove":  [{ "tokenName": "classic-base-Door-Neutral", "x": 63.7, "y": 94.5 }],
  "replace": [{ "from": { "tokenName": "classic-base-Door-Neutral", "x": 63.7, "y": 94.5 }, "to": { "tokenName": "classic-base-Door-Neutral-Open", "rotation": 90 } }],
  "note":    "free text: what was reviewed / why"
}
```

* All arrays and `note` are optional (a file with only a `note` records "reviewed, nothing to fix").
* **Units = library world units**, exactly the `x`/`y` of `tokens` in `src/data/missionLibrary.generated.ts` and of `token-review.py`: **128 per tile**, origin =
  top-left corner of tile (0,0) of the mission's map (`gridX 0 / gridY 0`), x to the right, y down. Tile (gx, gy) spans x in [128 gx, 128 gx + 128). Tokens printed
  on the board edge sit on the edge line (e.g. a spawn at x=128, y=0 is on the top border between tiles 0 and 1); up to 0.2 tile outside the tiles is accepted.
  Multi-board / `verifiedMap` missions use the same single frame (boards sit at their `at` cell of the total grid, e.g. ce04's second floor starts at tile column 3).
* `rotation` = clockwise degrees, normalised to 0-359 (same as `PlacedToken.rotation`; Classic art, no offsets). Compare with a similar detected token in the
  review sheet to pick the right orientation.
* `scale` = `PlacedToken.scale` (printed size). Missing: the median scale of the detector's tokens of that name over all missions (about spawn 0.17, door 0.17,
  objective 0.19, start 0.13, exit 0.17, car 0.2), so an added token looks like a detected one.
* `remove` / `replace.from` match the **nearest token of that tokenName within 0.3 tile (38.4 units)** of x,y. **No match = the build throws**
  (`token-fixes/<id>.json: remove[0]: no detected ... - stale fix?`), so stale fixes (detector re-run moved/removed the token) are caught. Order: replace, remove,
  then add (an `add` is never matched by a remove/replace of the same file). To move / resize / re-rotate / rename a token use `replace` (all `to` keys optional;
  changing `tokenName` resets the scale to that name's default unless `to.scale` is given).
* An unknown tokenName, or an add more than 0.2 tile outside every tile, also throws.
* Fixed tokens get confidence 1.

## How to review a mission

```
python -I scripts/missions/token-review.py classic-a03 classic-a40 [--out DIR] [--pitch 220]
```

Writes `scripts/missions/work/token-review/<id>.png` (git-ignored; ~3 s per mission) and prints the current token list (index, name, x, y, rot, scale).
LEFT = original page map at 220 px/tile, RIGHT = the app tile art with the current library tokens (detected + fixes) drawn with the real token PNGs at their
scale/rotation, numbered with the list index. Both halves carry the same grid: thin line every 0.25 tile (32 units), bold red line every tile, labels in units at
every 0.5 tile (`tN:units` on the bold lines), so read a position off the LEFT page picture and write it in the fix file. Then:

```
npm run missions:build                                    # applies the fixes, rewrites src/data/missionLibrary.generated.ts
python -I scripts/missions/token-review.py classic-a03    # re-render, check the fix shows
```

The review reads the generated library, so always rebuild after editing a fix. Compare LEFT vs RIGHT: same tokens, same places, same orientations? Position
matters (within ~0.1 tile); the drawn size may differ slightly.

## Valid token names (`public/images/{tokens,objectives}/classic-*.png`)

What each looks like on the printed page:

* `classic-base-Spawn-Point-Red` / `-Blue`: zombie-crowd rectangle (black zombie silhouettes) on a red / blue field, ~0.4 x 0.2 tile, usually centred on a board edge or in
  a street; rotation 0 = horizontal, 90 = vertical. `classic-prison-outbreak-Spawn-Point-Green|Violet|White|Yellow`: same art in those colours (green is used on every box).
* `classic-extras-Starting-Area`: blue square with a white group of survivors.
* `classic-base-Exit`: yellow-black hazard-striped rectangle with the word EXIT.
* `classic-base-Door-Neutral|Blue|Green` (+ `-Open`): small door icon in a red (neutral) / blue / green frame; Open = the door shown ajar.
  Prison `classic-prison-outbreak-Door-Violet|White|Yellow[-Open]` (white doors print as a white frame); Rue Morgue `classic-rue-morgue-Door-Pink[-Open]`.
  `classic-prison-outbreak-Prison-Main-Entry-Door-*`, `...-Cell-Door-Violet|White`: big prison gate / cell door strips.
* `classic-base-Objective-Red` (black square with a red X), `-Blue`, `-Green`, `-Green-1`; `classic-prison-outbreak-Objective-Violet|White|Yellow`; `classic-rue-morgue-Objective-Pink`.
* Cars: `classic-base-Car-Police` (police car), `classic-base-Car-Pimpmobile` (flashy pimp car), `classic-prison-outbreak-Car-Taxi|Hippiemobile|Muscle-Car`. The art faces left
  at rotation 0 (90 = nose up).
* `classic-prison-outbreak-Switch-Violet|White|Yellow`: lever/switch square in that colour; `-Rotating-Security-Gate-Front|Back`, `-Torn-Barbwire`, `-Observation-Tower`,
  `-Extra-Zone`, `-Born-Leader-Token`.
* Rue Morgue: `classic-rue-morgue-Spawn-Locator-1..6` (numbered circle, zombie spawn order), `-Event-Trigger-Question` (question mark) / `-Event-Triggered-Check`, `-Stairs`,
  `-Helicopter-Red[-Crashed]`, `-Tent-*` (Administrative, Back, Infirmary, Standard-*).
* Toxic City Mall: `classic-toxic-city-mall-Barricade-Complete|Construction`, `-Mall-Door-Closed|Open`, `-Mall-Double-Door-Red|Blue-Closed|Open`, `-Rubble-Small|Large[-Fire]`.
* Other: `classic-base-Noise-1..3`, `classic-base-First-player-token-1..3`, `classic-base-Skill-Token`, `classic-extras-Crowz|Dogz|VIP|Lost-Zombivor|Helicopter-Blue[-Crashed]|Spawn-Token-Pink-1`,
  `classic-angry-neighbors-Companion-Token[-Check]`.

The authoritative list is the set of `classic-*.png` in those two folders.
