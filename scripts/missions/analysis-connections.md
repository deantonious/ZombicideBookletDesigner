# Tile connection analysis (official maps)

Data: 70 mapReady library missions, 72 boards, 458 adjacencies (456 whole-cell, 2 half-offset in wm-48).
Source of truth for zones: `src/data/tileZones.ts`. Rule implementation: `src/generator/connections.ts`.

## Edge-strip pairs (`edgeStreets`, rotated)

| facing pair | count |
|---|---|
| strip-strip | 273 |
| none-none | 183 |
| strip-none | 1 (26R/22R, wm-38) |
| none-strip | 1 (16R/19V, wm-27) |

Cell pairs over overlapping 6-subslots (S asphalt, O open, R room, B blocked): SS 2094, RR 616, RS 16, OS 8, BO 4, OO 4. Mismatches only occur on corner cells or where both edges are strips.

## Old `roadEdges` rule vs zone rule

- Old rule rejected 52/456 official joins, all involving the 8 wrong tiles (7R, 8R, 16R, 17R, 18R, 20R, 20V, 21R) — now fixed in `tileMetadata.ts`.
- Zone strip-equality rejected 2: 16R/19V (19V annotation error — right column is a paved strip; fixed) and 26R/22R (legit: a strip may meet a partly built-up edge).

## Final rule (accepts 458/458)

1. Arc: a painted corner arc facing a neighbour needs an asphalt cell on the neighbour's facing corner (112/112 in data).
2. strip + strip: OK.
3. strip + no strip: OK only if the no-strip edge has at least 2 asphalt cells.
4. no strip + no strip: overlapping cells must be street-street, room-room or ground-ground (open/blocked); only street-room on a corner cell is tolerated.

Accepts 42% of all right-left pairings over 58 non-mansion faces (plain strip-equality: 52%).

## Street network

- 26 boards have isolated corner-arc components (legit).
- Excluding arcs, 14/72 boards (19%) have >1 street component (parallel boulevards running off-board) — a single connected network is NOT an official requirement.
- Dead ends: one in the whole library (23R alley in wm-38). Generator should reject dead ends.

## Shapes

Official non-rectangular boards: a plus (from a removed mission), wm-30 two L-trominoes, wm-48 half-offset diagonal (wm-28 is a filled rectangle + separate board). See `src/generator/shapes.ts`.
