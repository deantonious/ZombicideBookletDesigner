# Legend (`TokenLegendBox.tsx`, `.token-legend*` in `print.css`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

`Mission.legendPosition` is `'auto' | 'top' | 'right' | 'bottom' | 'left'`.
There is no dropdown for it anywhere anymore. The map modal's copy was
replaced by `LegendEnabledToggle` (on/off only, not position) first — see
that component's own doc comment; the mission modal's `LegendPositionSelect`
survived longer but was deleted later still, once dragging the legend
directly in the booklet preview (see "Per-mission manual overrides" in `legend-layout-editor.md`,
the **legend** move grip's four drop zones) made a second, redundant way to
set the same field pointless. `resolveLegendPosition(position, tiles)` in
`tileDiagram.ts` resolves `'auto'`: for a solid rectangular layout (every
cell in the bounding box occupied) it's just aspect ratio — a map wider
than it is tall (in grid cells) puts the legend on `bottom`, everything
else defaults to `right`; for an irregular layout (gaps in the bounding
box — an L-shape, a staircase/pyramid) aspect ratio of the bounding box is
the wrong question, and the choice instead comes from the edge-flush tile
spans described below (see "The legend is now ALWAYS attached to one of
the map's four sides").

**Map/legend/tile-diagram fitting** (`missionLayout.ts` +
`MissionPage.tsx`): all sizing/placement of the map, legend, and
required-tiles diagram is decided by one pure function,
`solveMissionLayout` in `src/components/booklet/missionLayout.ts` — it
replaced the old fixed 320px `MAX_MAP_RENDER_SIZE` cap. Auto mode makes
the map as big as fits: the horizontal budget is `CONTENT_WIDTH` per
`PageSize` (page CSS width minus `main`'s 60+90px side padding minus
`.mission-map-section`'s own 20px side padding — forgetting the section
padding once made the row wider than its container, which silently broke
`margin: 0 auto` centering and put the row 9px from the side ribbon; a
row that fits the true container clears the ribbon by ≥17px for free,
which covers the required 15px minimum with no separate ribbon term), the
vertical budget is *measured* by `useAvailableMapSectionHeight`
(ResizeObserver on `.mission-columns`; loop-safe because that element's
height never depends on the map block below it) and handed to the solver,
which does a **descending 100-step scale scan, not a binary search** — a
side legend's width is a step function of scale (columns drop at discrete
thresholds), so "fits at scale s" is not monotone. The scan may exceed
native 1:1 scale (small maps upscale to fill the space; tile art is far
higher-res than 128px/cell so this stays crisp — the old `min(1, ...)`
cap was deliberately removed). **The map always wins**: `evaluate()`
sizes the legend with the auto formulas only, never `overrides.
legendWidth`, so resizing the legend can never shrink the map — instead
the legend override is clamped post-solve to what fits beside/below the
already-sized map (for top/bottom legends `legendMinWidth` rises so a
narrow-but-tall legend can't overflow the page). The solver also picks
the diagram placement (`'above'`/`'beside'`/`'inline'` in the map's empty
cells, whichever allows the biggest map) and validates inline placement
at the *scaled* size (`MapDiagramView` counter-scales the inline diagram
by `1/displayScale` so chips render at true size). `MapDiagramView` still
CSS-scales the native `GRID_SIZE`-per-cell canvas inside the
`.map-diagram-scale` wrapper, so no tile/token math changes with scale.
Its layout math constants (legend column width, row height, etc.) are
tuned to `print.css` and live only in `missionLayout.ts` — keep them in
sync with the CSS by hand. `TokenLegendBox` itself imports none of this
math any more (see "`TokenLegendBox` no longer derives ANY column math"
below) — it just renders whatever grid the solver already resolved.
`.token-legend` is `box-sizing: border-box` specifically so the inline
width `TokenLegendBox` sets equals the rendered width the solver
budgeted — as `content-box` its 2px borders added 4px the width math
didn't account for.

**The legend is now ALWAYS attached to one of the map's four sides, and its
along-axis extent is bounded by the EDGE-FLUSH TILE SPAN on that side, not
the bounding rectangle.** `getMapEdgeSpans(tiles)` (`tileDiagram.ts`)
returns, per side, the union extent of only the tiles that actually REACH
that side's outer edge — for a `XXX / XX. / X..` staircase map, only row 0
reaches the right edge, so a right legend may not extend down beside rows
1-2 even though the bounding box is 3 rows tall. It's computed on
`getTileSubCells`'s shared sub-cell occupancy grid — the exact same grid
`getMapOutlineSegments` traces the map's own silhouette outline on — so the
drawn outline and the legend's permitted extent can never disagree,
including for a narrow Western "train car" tile (see the Non-square tiles
paragraph in `multi-game-tile-catalog.md`). `OUTLINE_SUBDIVS` is **6** (was 3): the lowest common multiple of 2 (tiles
snap to half-cell positions, so `gridX * 6` is always whole) and 3 (the
narrow-tile `LANE_STEP`). Px conversion must stay integer-first —
`(n * gridSize) / OUTLINE_SUBDIVS` — because 128/6 isn't exactly
representable and the outline merge compares segment ends by exact
equality. `EDGE_FLUSH_SLACK_SUBCELLS` (`= OUTLINE_SUBDIVS -
1` = 5) lets any tile within the same outermost grid cell still count as
edge-flush — a no-op for ordinary whole-cell square tiles (every shortfall
there is a multiple of 6), and a half-cell-offset tile (3 short) also still
counts as flush; it exists to stop one narrow/rotated tile from
disqualifying the full-size tiles sharing its row or column. The other
helpers in `tileDiagram.ts` that used to assume integer cells now work on
real geometry: `clampPointToTiles` (distance to each tile's `GRID_SIZE`
square), `getLargestEmptyRect` and `resolveLegendPosition`'s "solid" check
(a half-cell occupancy grid; "solid" still counts a narrow tile as filling
its whole cell, as before). `resolveLegendPosition`'s irregular-layout branch (the `'auto'`
resolution mentioned above, for a bounding box with gaps in it) was
refounded on these spans instead of raw row/column run-lengths — the side
with the longest span wins, ties broken left/right over top/bottom, then
right over left, then bottom over top — and reproduces every previous
fixture unchanged (`tileDiagram.test.ts`).

**A side whose edge-flush span is shorter than one full tile is not a
legal legend side AT ALL, explicit or auto.** `legalLegendSides(tiles,
gridSize = GRID_SIZE)` (`tileDiagram.ts`, beside `getMapEdgeSpans`) filters
the four sides down to those whose span `length >= gridSize` (a hair of
float tolerance — `getMapEdgeSpans`'s own `toSpan` is integer-first so
exact equality should already hold, but this doesn't rely on it holding for
every possible caller-supplied `gridSize`). `EDGE_FLUSH_SLACK_SUBCELLS`
(above) already lets a side reached by one narrow/rotated tile alongside
full-size neighbors still count as a full `GRID_SIZE` run, so a side that
still fails this check is one reached ONLY by narrow/rotated tiles with no
full-size neighbor to rescue it — the Western "train car" tile sitting
by itself is the motivating case. Two fallbacks, both returning all four
sides so the legend is never left with nowhere legal to attach: an EMPTY
map (all-zero spans, mirroring `solveMissionLayout`'s own full-extent
fallback for that case), and the case where the filter would otherwise
leave NOTHING legal (every side reached solely by narrow tiles — currently
only reachable by deliberately constructing a "plus"-shaped arrangement of
narrow tiles with none in the center, since any single real tile always
leaves one opposite pair of sides full-length; see
`tileDiagram.test.ts`'s own fixture for the exact geometry).

`resolveLegendPosition` restricts BOTH of its `'auto'` branches to this
legal set — the solid-rectangle aspect-ratio pick and the longest-span
search alike — and, **a REVERSAL of this function's earlier behavior**, an
EXPLICIT (non-`'auto'`) position that is no longer legal now falls through
to the auto resolution instead of passing straight through unchanged. Maps
get edited after the legend was already placed against a side that's since
lost its edge-flush tiles; a previously-fine `legendPosition: 'left'` left
sitting in a mission's data is not grandfathered in once that side stops
qualifying. `MissionLayoutEditor.tsx`'s drop zones are restricted to this
same legal set too — see `legend-layout-editor.md`'s own note on
`legendZones`/`legalSides`.

**The old hard invariant — "the legend must never render wider or taller
than the map, in any position" — no longer holds in full.** It survives
only on the legend's ALONG axis (parallel to the attached edge), in the
stricter form "legend along-extent ≤ the edge-flush tile span it's
attached to" (not the map's own full width/height any more — see above).
On the AWAY axis (perpendicular to the attached edge) the invariant is
dropped entirely: the legend may now legitimately render wider (side
legend) or taller (top/bottom legend) than the map itself, bounded only by
whatever page/section leftover space actually exists there. Removing the
away-axis ceiling is what makes the along-axis cap enforceable in the
first place — capping away-axis growth is exactly what used to force the
legend to overflow past the map's own ends whenever there wasn't room to
grow the other way. The old documented exception (a legend allowed to
render taller than the map specifically when `legendEntryCount` couldn't
fit within the map-width-bounded column count) is superseded by this
change — there's no longer a special "taller than the map" case, because
"taller than the map" is now just the ordinary away-axis behavior.

**`solveLegendBox(entryCount, alongLimit, isSide)` (`missionLayout.ts`)
replaced both of the old fixed-formula size helpers (`sideLegendSize` and
`horizontalLegendSize`) with one function that sizes both orientations the
same way**: given how much room the legend has ALONG the map's edge
(`alongLimit` — the edge-flush span above, or occasionally the map's full
extent, see `fitLegend` below), it picks the fewest rows (side legend) or
columns (horizontal legend) that keep the along-axis extent within that
limit, growing the AWAY axis as far as it needs to instead. There is
deliberately no away-axis ceiling any more (the old `MAX_AUTO_COLUMNS`) —
capping away-axis growth is exactly what used to force the overflow past
the map's own ends; now the away axis is free, and the along axis is
what's hard-capped by the edge-flush span. This is still "reduced to
minimum content" for the along axis's default sizing, mirroring the old
`sideLegendSize`/`horizontalLegendSize` philosophy — a top/bottom legend
still doesn't stretch to the map's full width by default, it picks just
enough columns for one row, wrapping into more rows only if a single row
would exceed the along-limit (the original motivating bug: a 4x1 map with
only 3 token types used to render a legend stretched across the map's
entire width by CSS `align-items: stretch`, with the 3 items spread far
apart by the grid's leftover `1fr` space, instead of a small box hugging
them). That default-width behavior is also why `.map-and-legend.pos-bottom`
/`.pos-top` switched from `align-items: stretch` to `flex-start` in
`print.css`, retiring the `.token-legend { width: auto }` and `align-self:
center` companion rules that used to be needed to stretch a horizontal
legend to the map's width: `legendAlongOffset` (below) is measured from the
map's own left edge and applied as `marginLeft`, which only means what the
solver says it means if the map sits at the row's own start — `align-items:
stretch` would let a legend wider than the map (now a legitimate outcome)
stretch the row and shift the map itself rightward, decoupling the two.

**The along-axis cap is CONDITIONAL, and now walks a THREE-tier escalation
chain gated by a two-pass search** (`fitLegend`/`resolvedLegendAlongLimit`
in `missionLayout.ts`). `fitLegend` tries candidate along-limits
`[spanAlong, fullAlong, pageAlong]` in ascending order and takes the FIRST
whose resulting away-axis extent fits the away room actually available (or
the last/largest if none do): `spanAlong` is the edge-flush span (tier 1,
described above); `fullAlong` is the map's own full extent on that axis
(tier 2 — the only yield this section used to document); `pageAlong` — the
page's own content budget on that axis, `contentWidth` for a top/bottom
legend or the measured `availableHeight` for a side one — is a third,
last-resort tier that is NOT tried on the first pass at all. Escalating to
tier 3 lets the legend overhang the map's own extent entirely, which the
edge-span rule otherwise forbids, so it's only worth paying for when the
alternative is worse. Two live-reproduced bugs shaped exactly where that
line is drawn:

(a) With only tiers 1-2 (the old two-tier behavior), a bottom legend with
enough entries on a narrow `XXX/XX./X..` map could still overflow tier 2's
own along-limit too — a narrow map's full extent is small on that axis as
well — so the scale scan crushed the map to a 120×120 postage stamp trying
to make room, while the legend itself ran off the bottom of the page as one
endless narrow column. That's what tier 3 exists to fix.

(b) But tier 3 can't simply always be a candidate either: with it
unconditionally in play, a 5-entry `top` legend rendered a full 410px wide
against a much narrower 392px map — escalating past the map's own width
merely because vertical room was a bit tight, not because the map had
nowhere left to shrink. That breaks "legend must not overhang the map" (see
below) for no real gain, and it's the map that's supposed to win the fight
for space, not the legend: a merely smaller map is always the better trade
than an overhanging legend when the map wasn't actually crushed.

Hence the two-pass gate: `solveMissionLayout` runs the WHOLE
placement/scale search (`runPlacementSearch`) once with
`allowPageEscalation` off, and only re-runs it with tier 3 on if that first
pass genuinely bottomed the map out at `sMin` — keeping whichever pass
produces the larger `mapScale` (`usedPageEscalation` records which pass
won). That flag is threaded through every legend geometry computed AFTER
the scan too (`legendAlongCap`, the width/height bounds,
`resolveLegendGrid`'s grid) — not just the scan's own fit checks — so the
scale the scan picked and the legend actually rendered can never disagree
about which tier is in force. `missionLayout.test.ts` has regression tests
for both: `mapScale > minMapScale` (plus a real, non-postage-stamp
`mapHeight`) for (a), and a dedicated "two-pass page-escalation gate" suite
asserting the exact 410px/392px shape from (b) settles at a real scale
using only tier 2, with the legend kept within the map's own width, proving
tier 3 does NOT fire on a merely-tight-not-crushed case.

**`minMapScale` is no longer always just the plain `MIN_MAP_RENDER_SIZE`
floor (`sMin`) — once a legend is PINNED (an explicit `legendWidth`/
`legendHeight` override, see `legend-layout-editor.md`'s pinning section),
it rises to whatever scale keeps THIS section's own along-axis cap from
re-clamping the pinned legend smaller than it was pinned to.** This is the
map-side half of the map/legend independence fix: the along-axis cap
above was always a plain function of the SCALED edge span
(`attachedSpanNative × mapScale`), so shrinking `mapScale` shrank the cap
right along with it — previously the ONLY thing standing between a
drastic map shrink and a re-clamped pinned legend was nothing at all, and
this section's own escalation chain would happily re-clamp it, same as an
un-pinned legend. `missionLayout.ts`'s `legendFloorScale` (`pinnedAlong /
alongSpanNative`, computed once, up front, from the same fixed
`pinnedLegendBox` the SCAN already uses — see `legend-layout-editor.md`'s
SCAN vs RENDER split) is the scale at which the SCALED span would exactly
equal the pinned legend's own along-extent; flooring `mapScale` there is
what stops this section's cap from ever re-clamping a pinned legend again
— ALL-OR-NOTHING against `maxMapScale`, not clamped down to it: an
unsatisfiable floor (the page has no room for a map big enough) is
DROPPED entirely, falling back to plain `sMin`, rather than pinned to
`maxMapScale` — clamping it there would instead turn the lower bound into
a forced maximum, silently inflating an explicitly-requested `mapScale`
toward the ceiling in a doomed attempt to satisfy a floor that can never
actually be reached (reproduced live: `mapScale: 1` inflated to `2.89` —
see `legend-layout-editor.md`'s own dedicated section for the exact
regression this caused, including how the resulting squeezed away-room
paradoxically defeated THIS section's own span cap via the tier-1→tier-2
escalation above). See that same section for the full mechanism, proof,
and the inline-fallback gotcha — this paragraph exists so a reader of
THIS section's escalation chain doesn't come away thinking `mapScale` is
still an independent input to it for a pinned legend.

**`legendAlongOffset` is now measured from the map's own bounding-box
start on that axis, and defaults to the attached side's edge-flush span
start rather than 0** — for an irregular map the span doesn't necessarily
start at the bounding box's own origin, and the legend should default to
sitting flush with the tiles it's actually attached to, not the bounding
box corner. It's cleared, along with `legendWidth`/`legendHeight`, the
moment the legend is dropped onto a different side
(`MissionLayoutEditor.tsx`'s `handleLegendMovePointerDown`) — a size or
offset measured on the old axis is meaningless on the new one, and under
the new hard along-cap a stale value could actively overflow the new
side's span instead of just looking a little off.

**The drag's upper clamp, `legendAlongOffsetMax`, is built from a MEASURED
legend size, not the sizing estimate** (`LayoutInput.measuredLegendAlong`,
fed by the new `useMeasuredLegendAlong` hook —
`src/components/booklet/useMeasuredLegendAlong.ts` — which observes the
real `.map-and-legend > .token-legend` with a `ResizeObserver` plus a
post-commit, no-dependency-array `useLayoutEffect`, mirroring
`useColumnGaps`'s own measure-after-every-render-plus-ResizeObserver-
fallback pattern and its de-duplicating `setState` guard). It is used for
exactly one thing: clamping `legendAlongOffsetMax`. Every SIZING decision
(`ITEM_ROW_HEIGHT`, `solveLegendBox`, `resolveLegendGrid`, all of it) still
runs entirely off the hand-tuned estimates, unchanged — feeding the
measurement into sizing would close a real feedback loop (measure → resize
→ measure → ...), but clamping where an already-sized legend is allowed to
SLIDE along the edge can't: `legendAlongOffset` never feeds back into
`legendHeight`/`legendWidth`/`legendColumns`, which are already fixed by
the time this clamp is computed, so using the real measurement here closes
no loop at all. The bug this fixes: the size estimate deliberately
over-budgets for sizing headroom (a real 316px-tall legend estimates as
`5 × ITEM_ROW_HEIGHT = 380`px), so clamping the drag against the estimate
stopped it 64px short of the map's own bottom/right edge — a drag that
wrote the correct `legendAlongOffset` (100) into the store still rendered
only 36px of that offset once the estimate-based clamp re-clamped the
override on the next solve, so a side legend could never actually be
dragged flush with the map's own bottom edge. `resolvedLegendAlongLimit`'s
result (`layout.legendAlongExtent`, still estimate-based) stays the SIZING
answer; only the drag bound changed. `MissionLayoutEditor.tsx`'s
`handleLegendMovePointerDown` also keeps its own local
`getBoundingClientRect()`-based re-derivation of this bound as a
belt-and-braces fallback for the one render before
`useMeasuredLegendAlong`'s first measurement lands (or the rare case the
legend element can't be found mid-remount) — `layout.legendAlongOffsetMax`
(now solver-computed from `measuredLegendAlong`) is the primary source of
truth, not this local re-derivation. This is a narrower, more targeted use
of DOM measurement than the older, since-deleted `useLegendHeightProbe`
hook (used for the column-gap-docking feature that has also since been
removed from this codebase — see the now-dead `legendColumnGap` field
below): that probe measured a hidden, invisible clone to decide a
placement question; this measures the real, already-placed legend only to
clamp a drag range, deciding nothing about placement or sizing.

**`legendAlongOffsetMax` is built from the RAW edge-flush span
(`spanLen`), not `legendAlongCap`** — a separate, independent fix from the
measured-vs-estimate one directly above (that one changed the SUBTRACTED
term, `clampAlong`; this one changes the term it's subtracted FROM).
`legendAlongCap` can legitimately exceed `spanLen` once the escalation
chain above reaches tier 2 (the map's own full extent) or tier 3 (the
page's own budget) — using it here let the legend slide past the far end
of the tiles it's actually attached to, since sliding is bounded by
whatever the cap allowed rather than by the tiles themselves. A legend
that has already grown wider/taller than its own attached span (an
unavoidable consequence of an escalated tier — see above) now has
NOWHERE left to legally slide: `legendAlongOffsetMax` collapses to
`legendAlongOffsetMin` in that case, rather than reporting a large
positive amount of "room" that would only ever detach the legend further
from the map's own silhouette. `clampAlong` (the measured-size fix above)
is unchanged — the legend still reaches flush with the span's own end
when it fits within it; only the ceiling this is measured against changed.

**`TokenLegendBox` no longer derives ANY column math itself** —
`resolveLegendGrid` (`missionLayout.ts`) is the one place
`legendColumns`/`legendWidth`/`legendHeight` get resolved (folding a
manual width override on top of `solveLegendBox`'s auto grid), and the
component just renders whatever grid the solver handed it via
`LayoutResult`. That duplication (the solver computing one answer, the
component re-deriving its own via CSS `auto-fill`) was a standing source
of solver/render disagreement. **This used to come with a subtlety for an
un-overridden SIDE legend — `legendWidth` stayed `undefined` there
because `COLUMN_WIDTH`/`LEGEND_CHROME_WIDTH` used to over-estimate the
real CSS width by ~12-15px, and CSS `width: fit-content` had to be left
to size the box correctly instead of forcing the over-estimate on as an
inline width. That subtlety is GONE, on two independent counts, not one:
`COLUMN_WIDTH`/`LEGEND_CHROME_WIDTH` are now exact (see the "always hug"
rewrite below for the constants themselves), so the over-estimate no
longer exists to worry about — AND, separately, `TokenLegendBox` no
longer receives a `width` prop at all regardless of orientation or
override state (same section below), so there is no "explicit inline
width vs. `fit-content`" distinction left to make in the first place.**
`legendWidth` (`LayoutResult`) is simply always a populated number now,
for both orientations, override or not — see the "always hug" rewrite
immediately below for the full story.

**Manual resizing is now content-exact HUG sizing — the box is never
bigger than its items on any side — and this is a REVERSAL of a
reversal, the third state in this feature's history, not the second.**
In order: (1) the original grid-quantized `resolveLegendGrid` derived a
manual override's rendered width/height PURELY from the resolved
column/row count (`columns * COLUMN_WIDTH + chrome`) — so a drag could
only ever land on one of a handful of discrete steps, and a side
legend's HEIGHT override also silently forced MORE columns via a
`colsH` term (fewer, but wider, rows) whenever a requested height
implied more columns than the width alone would pick, reflowing the
whole grid mid-drag purely because the box got shorter; (2) "free
(continuous) sizing" replaced that with the raw dragged px, verbatim, on
both axes (`width: wantWidth ?? <auto formula>`, `height:
Math.max(wantHeight ?? contentHeight, contentHeight)`), tracking the
pointer with no 78px/76px jumps; (3) THIS state, "always hug, both
axes," reverses (2) back to a grid-derived size — but NOT the same
grid-derived size as (1), because free px sizing and grid-quantized
sizing failed in different ways and the fix has to not reopen either
failure.

**The bug that ended state (2): resizing the legend always left a blank
band along its bottom and far edge — "huge blank space, always empty,
not adjusting to the inner elements tightly."** Two root causes: (a) the
box rendered at the raw dragged px with icons packed at the start corner
(`.token-legend.sized`), and every item is fixed-size (70px, `min-content`
rows), so every px between two column thresholds was dead space *by
construction* — a fixed-size grid cannot fill an arbitrary requested px,
so free (continuous) px sizing and "no dead space" can never coexist, no
matter how the constants are tuned, which is why state (3) does not try
to keep both; (b) the shrink floors came from over-estimating constants
(`ITEM_ROW_HEIGHT` 76 vs a real ~47-60px row; `COLUMN_WIDTH`/
`LEGEND_CHROME_WIDTH` 78/46 vs a real 75/37), so a 1-column 5-entry
legend could not be dragged below 380px however tightly its ~255px of
content packed. Measured, real browser, example campaign, corner drags
across several column counts: pre-fix, dead space was 12-38px on the far
edge and 64-170px at the bottom at every step of every drag; post-fix,
0px on all four sides at every step, both orientations.

**Superseded for explicitly sized legends: see "Explicit legend size (`legendSize`)" at the end of this file. "Always hug" still holds for every legend WITHOUT `legendSize` (including legacy `legendWidth`-only saves).**

**The decision, made after the trade-offs were shown explicitly: ALWAYS
HUG, BOTH AXES.** A corner drag chooses the COLUMN count; the row count,
and therefore the height, fall out of that; the box then renders at
exactly that grid's content size — never larger than its items on any
side. Accepted, deliberate costs, stated plainly here so a future reader
doesn't "fix" them back into a regression of state (2): the box snaps
between column-count shapes instead of tracking the pointer px-for-px,
and a purely vertical drag on a side legend (horizontal on a top/bottom
one) does nothing by itself — there is no height/width input left on
that axis to drive.

**The hug is STRUCTURAL, not arithmetic — the load-bearing part of this
design.** `TokenLegendBox` receives no `width`/`height`/`sized` prop at
all any more (see "`TokenLegendBox` no longer receives a size prop"
below) — CSS `width: fit-content` plus natural block-flow height size
the box from its own items, with nothing left in the render path that
could hold it open past its content. No constant can drift back into
visible dead space, because no constant is ever handed to the DOM as a
literal box size — `ITEM_ROW_HEIGHT`/`COLUMN_WIDTH`/etc. only decide
which GRID SHAPE (column/row count) the solver reports.

**Width constants (`COLUMN_WIDTH` 75, `LEGEND_CHROME_WIDTH` 37,
`H_LEGEND_ITEM` 75, `H_LEGEND_CHROME_WIDTH` 7 — renamed from
`H_LEGEND_PADDING`, which was never an accurate name even before this
retune) are now EXACT, re-derived from `print.css`, not conservative
estimates.** Width has zero content dependence — every item is a fixed
70px, and the border/triangle-strip/grid-padding never change — so
exactness is safe there: there is nothing content-dependent left to
guard against by over-estimating. `ITEM_ROW_HEIGHT` (90) and
`LEGEND_CHROME_HEIGHT` (30) are DELIBERATELY still conservative
over-estimates, because a real row's height varies with label wrapping
(1-3 lines depending on locale/length) — and that over-estimate no
longer causes visible dead space (the box is content-sized, full stop),
it only slightly over-reserves the map's own size budget, which is this
file's long-standing deliberate safe bias.

**`ITEM_ROW_HEIGHT` was 76, then rose to 90 for a second, unrelated
reason: hugging the box tightly exposed a real content overflow the old
dead space used to hide by accident.** `.token-legend-label` is a flex
item in a column-flex `.token-legend-item` with `align-items: center`,
so without an explicit constraint its box is max-content sized and can
render WIDER than the fixed 70px item column — measured live, a Spanish
label ("Zona Inicial de Supervivientes") came out 86.9px wide against
the 70px item, 4.5px of it sitting outside the legend's own black
border. English is unaffected; Spanish and French token names both trip
it. `print.css`'s `.token-legend-label` now carries `max-width: 100%`
(constrains the box back to its column) AND `overflow-wrap: break-word`
(lets a single word longer than 70px on its own, e.g. "Supervivientes,"
break instead of overflowing anyway — `max-width` alone does not stop
an unbreakable run of text from overflowing its box, both rules are
required together). Forcing a label to wrap onto more lines costs real
row height, which is why `ITEM_ROW_HEIGHT` had to rise alongside the
CSS fix, not just the CSS: measured (Playwright, dev server + example
campaign, every legend forced to its narrowest/tallest 1-column shape,
swept across all three locales — en/es/fr — over every distinct token
label the example campaign uses), the worst case is the same Spanish
label wrapping to 4 lines at 84.375px (English's own worst case,
"Survivor Starting Zone," is only 2 lines at 71.78px — Spanish/French
token names run measurably longer than English ones). 90 keeps this
file's usual few-px conservative slack over that measured worst case.
**This constant is now load-bearing for label WRAPPING, not just an
approximate line count** — a future change to `.token-legend-label`
(font size, line-height, max-width) has to re-measure it, not just
eyeball a new number.

**`resolveLegendGrid` takes no `wantHeight` parameter at all — "always
hug" removed the height axis as an input, not just as a column-count
driver.** A corner drag supplies only `wantWidth`; width and height are
the grid-derived content formulas again (`width: columns * COLUMN_WIDTH
+ LEGEND_CHROME_WIDTH`, `height: rows * ITEM_ROW_HEIGHT`, mirrored for a
horizontal legend), never `wantWidth`/`wantHeight` verbatim. The old
`Math.max(wantHeight ?? contentHeight, contentHeight)` floor is gone
along with the parameter — it existed only to protect a raw px height
from clipping content shorter than its own grid, and there is no raw px
height left to protect.

**`colsW` uses `Math.round`, not `Math.floor`, now** — halves the
worst-case gap between where the pointer is released and the
column-count boundary the box actually snaps to (~37px, half of
`COLUMN_WIDTH`, instead of ~74px: `Math.floor` could round all the way
down to the next-smaller column count even when the pointer was released
a single px short of the boundary above). This matters far more under
"always hug" than it did under free (continuous) sizing, which never
snapped at all — the box rendered wherever the pointer was, however far
that was from any column boundary; under always-hug, EVERY drag lands on
a column boundary, so which one it rounds to is the entire visible
result of the drag.

**`colsH` — the mechanism that used to let a height override force MORE
columns — stays dropped, but this is no longer merely "a height override
no longer influences the column count": there is no height override left
to influence anything with.** `overrides.legendHeight` is not read
anywhere in `resolveLegendGrid`, or anywhere else in `missionLayout.ts` —
the field is dead (kept only in `types.ts` for round-trip tolerance, see
below). The only dial left is width/columns, full stop; height is purely
a function of `rows = ceil(entryCount / columns)`.

**A WIDTH OVERRIDE WINS OUTRIGHT over `auto.columns` — `columns =
wantWidth != null ? colsW : auto.columns` for BOTH orientations.** An
earlier version of this change clamped the request to `auto.columns`
(`Math.max` for a side legend, `Math.min` for a horizontal one) as a
"last-mile guarantee" that the resulting grid still respected the
along-limit. **That guarantee was a trap and the user overruled it**:
"once the legend is resized it clips to the corner and does not allow to
shrink it to 1 item column or row." `auto.columns` is derived from
`legendAlongCap`, which is derived from the map's CURRENT scaled edge
span — and the map shrinks precisely BECAUSE the legend was dragged
wider. So the bound tightened as a direct consequence of the user's own
drag and never loosened again. Measured on a 5-entry `right` legend:
dragging to 304px wide took `mapScale` 0.793 → 0.515, which took the
one-column floor 124 → 202, permanently stranding the legend at 3
columns. **This rule is UNCHANGED by the free-sizing → always-hug
reversal below and is still load-bearing** — it is what lets the legend
shrink all the way to one column at all; the map growing to cover it
(`legendFloorScale`/`sFloor`, next paragraph) is the other half. (The
124/202 figures above are historical, taken under the then-current
over-estimated width constants — `MIN_SIDE_LEGEND_WIDTH` is 112 under
the exact constants now in force, see below — the trap and its fix are
what's load-bearing here, not the specific px.)

**"Never overrun the map's edge" is still enforced — by growing the MAP,
not by refusing the drag.** Honoring a request for fewer columns makes
the legend taller than the map's edge span; `pinnedLegendBox` feeds the
real requested grid into the scale SCAN, and `legendFloorScale`/`sFloor`
floor `mapScale` at exactly `pinnedAlong / alongSpanNative` — the scale
whose scaled span equals the legend's own along-extent. The map simply
grows until its edge covers the legend. The one case where it can't
(`sFloor`'s all-or-nothing rule drops an unsatisfiable floor: the page
has no room for a map that big, or `overrides.mapScale` pins it) the
legend honestly overhangs — see `missionLayout.test.ts`'s paired
"shrinks all the way to ONE item column" / "the map GROWS to keep a
shrunk-to-one-column legend within the span" tests for both halves.
Refusing the user's drag outright is no longer on the table.

**The same trap, same fix, on `legendMinWidth`.** Its `requiredWidth`
term ("how wide must the legend be for its rows to fit the along cap")
still contributes to `legendMaxWidthBound`, but is no longer the FLOOR.
The floor is one item column (`MIN_SIDE_LEGEND_WIDTH` /
`MIN_H_LEGEND_WIDTH`), full stop. The top/bottom form of this was the
flagrant one: a horizontal legend's `requiredWidth` came from the
VERTICAL room left below an auto-sized map, which is only ever ~one row
tall, pinning the floor at all-entries-in-one-row (410px for 5 entries)
so the legend could not be narrowed by a single pixel anywhere in its
range. **A floor may only ever be a fact about the legend's own content,
never a fact about how much room the map currently occupies** — that is
the general rule this whole section is an instance of.

**`overrides.legendHeight` no longer pins, sizes, or otherwise changes
anything at all — the field is not read.** This supersedes what used to
be documented here as "a height-only override can no longer shrink the
box below its column count's own content floor": that framing still
implied a height override does *something* (floors, doesn't reflow
columns). It doesn't do anything any more. `legendPinned` no longer
looks at it (`hasLegend && overrides.legendWidth != null` — see
`legend-layout-editor.md`'s own note on this), `resolveLegendGrid` takes
no height parameter to read it into, and a stale/hand-edited
`legendHeight` left over from an older export round-trips harmlessly and
is simply inert (`missionLayout.test.ts`'s "a lone legendHeight override
no longer pins the legend, or changes anything at all" asserts the
result is byte-identical to not setting it). The ONLY dial that changes
legend height is width: dragging wider/narrower changes the column
count, which changes the row count, which changes the height that falls
out of it — there is no other lever, and no partial one either (see
`legend-layout-editor.md`'s own note on the corner-resize handle no
longer having a vertical drag component at all). `types.ts` keeps the
`legendHeight` field itself (not deleted) for the same round-trip
tolerance reason `legendColumnGap` is kept below — `schemaVersion` is
deliberately never bumped, so a key that's simply never read again is
safer than one that vanishes from older exports' shape.

**`TokenLegendBox` no longer receives a size prop at all — no `width`,
no `height`, no `sized`.** `LayoutResult.legendWidth` is now ALWAYS a
populated number (0 when there's no legend, never `undefined`) and
`legendHeight` was always populated already — both are purely SIZING
figures now, read by `solveMissionLayout`'s own downstream math
(`blockWidth`, the `BlockElement` span table) and by
`MissionLayoutEditor` (to pin the current grid's width back as
`overrides.legendWidth`), never passed to the component as inline CSS.
This retires two fields that used to live here: `legendRenderHeight`
(the "undefined unless overridden" twin to `legendWidth`) and
`legendGridWidth` (the solver-side twin that stayed populated when
`legendWidth` didn't) are both DELETED — with `legendWidth` now always
populated and never rendered as an inline style, the distinction both
fields existed to carry (SIZING figure vs. RENDER-facing prop; auto vs.
overridden) no longer has two different values to distinguish. Every
former reader of `legendGridWidth` now reads `legendWidth` instead — see
`legend-layout-editor.md`'s note on the map-resize pin handler, which
used to be the one place the split mattered.

**`.token-legend.sized .token-legend-grid` (print.css) is deleted, along
with the `sized` prop that fed it** — there is no repacking rule left
because there is no longer any scenario for it to repack. That CSS
existed to re-pack a freely-resized box that had grown bigger than its
own content (icons packed at the start corner, blank space soaked up by
`flex: 1`/`justify-content: start`); under "always hug" the box is never
bigger than its content on any axis, so the situation that rule existed
to handle cannot occur. `TokenLegendBox`'s grid tracks are a plain fixed
`repeat(columns, 70px)` for BOTH orientations now — the old
horizontal-only `minmax(70px, 1fr)` (stretch-to-fill an auto-fill grid)
is gone too, for the same reason: with no inline width ever set, there is
no leftover box space for `1fr` tracks to stretch into. `legendPinned`
(`LayoutResult`) still exists — `legend-layout-editor.md`'s pinning
machinery still needs to know "has the user dragged this legend" — it is
just no longer threaded down into `TokenLegendBox` at all, since the
CSS-packing distinction it used to gate (`sized` vs. not) no longer
exists for the component to switch between.

**`fillPinnedLegendBox` (the function that fills in `pinnedLegendBox`,
the fixed footprint the scale-SCAN reserves room for) collapses to a
single `resolveLegendGrid` call driven by `overrides.legendWidth` — see
`legend-layout-editor.md`'s own section on this for the full mechanism
and its regression history.** The two SCAN-specific hazards that section
used to document (an absurd along-axis override crushing `mapScale`; a
missing axis needing a fill value that could disagree with the known
axis) are handled very differently now than when this paragraph was
first written: hazard #2 (the "which axis is missing" problem) no longer
has a case to cover at all, since there is only ever one override
(`legendWidth`) and `resolveLegendGrid` derives BOTH the column count and
the row count/height from it in one call — there is no second,
independently-requested axis left to reconcile against. Hazard #1 (an
unbounded along-axis value crushing the scan) is still real and still
fixed at this construction site, not by reintroducing quantization into
`resolveLegendGrid` — see that same `legend-layout-editor.md` section for
the live-reproduced regression (a 7-entry `right` legend dragged to one
column) that keeps it that way.


The legend `entryCount` fed to the solver now also includes one entry per
non-empty map sector (see `sectors.md`); the solver itself is unchanged.

## Explicit legend size (`legendSize`) and the free legend

`overrides.legendSize = { w, h }` (written by the legend's 2-D corner resize, `legend-layout-editor.md`) supersedes
"always hug" for that legend: the box is exactly `w x h` (border-box), clamped to
`[legendMinBoxW/H, page margin box]`, exposed as `LayoutResult.legendBoxSize` (non-null only when the override is set
and there is a legend) with `legendWidth`/`legendHeight` equal to it. A legend with only the legacy `legendWidth` (or
nothing) still hugs its grid exactly as described above. `legendSize` wins over `legendWidth` when both exist.

Solver differences for a `legendSize` legend (all in `solveMissionLayout`):
- Bounded only by the page margin box (`marginBoxWidth/Height`), NOT the map's edge span or `legendAlongCap`: the
  `legendMin*/legendMax*Bound` outputs are the loose box bounds. It may therefore overhang the map's span while
  attached (min overlap `LEGEND_MIN_OVERLAP` = 24px; see the editor doc); `blockWidth`/`blockHeight` include the
  overhang past the end.
- `legendPinned` is true (it is a fixed box that doesn't track `mapScale`), and `fillPinnedLegendBox` returns the exact
  size for the SCAN (only the ALONG axis is capped at `legendPageAlong`, the usual crush-prevention), so the map still
  shrinks to make room for it. The legend floor scale (`legendFloorScale`, "the map may not be shrunk below the pinned
  legend's span") is SKIPPED for `legendSize`: an overhanging legend must not force the map bigger.
- A **free** legend (`overrides.legendFreePosition`, `legendPlacement: 'free'`) is excluded from everything the map
  fits around (`attachedLegend` replaces `hasLegend` in the scan, `evaluate`, block size and top-profile elements): it
  reserves NO space, so the map grows into the vacated side. Its box size is still resolved (loose page bounds) and its
  position is clamped into the margin box on read (`legendFreePosition` in the result).

**Content fit (`useLegendFit.ts`, `TokenLegendBox` `size` prop).** A sized box has arbitrary dimensions, so its items
are laid out and scaled to fill it rather than hugged:
- `TokenLegendBox` renders a hidden zero-size `.token-legend-probe` (same items, `--legend-item-scale: 1`) and
  `useLegendItemSize` measures the natural item size (`itemW` x `itemH`, the max over children, so wrapped labels are
  counted) and the strip thickness (`ResizeObserver` + `document.fonts.ready`). Measuring at scale 1 never depends on
  the scale chosen from it, so there is no feedback loop.
- `fitLegendGrid(n, itemW, itemH, innerW, innerH)` picks the column count with the largest uniform scale (ties: least
  empty cells, then fewer columns). Inner area = box minus `LEGEND_BORDER` (4), `LEGEND_GRID_PADDING` (8) and the
  strip on the strip axis. Scale is clamped to `[LEGEND_MIN_SCALE 0.4, LEGEND_MAX_SCALE 1.25]`; slack beyond 1.25 is
  not scaled up (larger scales made labels huge relative to icons and broke words mid-word) but spread by
  `space-evenly` on both axes.
- The scale is written as `--legend-item-scale` on `.token-legend.sized`; every size in the `.sized` rules in
  `print.css` (item width, icon row height/gap, icon img, count/label font size, label margin, sector chip) is the
  unsized value times that variable via `calc()`, so proportions stay identical to the unsized legend at any scale (no
  transform/zoom, crisp in print). Grid tracks are `repeat(columns, calc(70px * scale))` with `gridAutoRows` from the
  measured row height. In `.sized`, labels wrap at word boundaries only (`overflow-wrap: normal; word-break: normal;
  hyphens: auto`; `index.html` pins `lang="en"` and nothing updates it per locale, so hyphenation is English-only).

**Why this does not reintroduce the old blank-band bug** (state (2) above: a raw-px box with fixed-size items packed at
one corner left dead space). Dead space is allowed to exist inside a sized box on purpose, but it is never packed into
one corner: items scale up to the 1.25 cap and the remainder is distributed evenly (`space-evenly`) between and around
the items on both axes, so there is no single blank band. The size is also the user's explicit choice rather than a
side effect of a column-count drag, and nothing computed from the fit (columns, scale) feeds back into the solver,
which only sees `legendSize`.

## Map on its own page (`Mission.arrangement.map`; legacy `Mission.layout.mapOwnPage`)

Big maps used to render tiny because intro/objectives/rules eat the page.
`decideMapOwnPage` (`missionLayout.ts`) decides per mission, and `MissionPage`
then renders TWO `.mission-page-row`s: page 1 = title, intro, materials,
objectives, rules; page 2 = a title header (`.map-page-header`, reserved as
`OWN_PAGE_HEADER_HEIGHT`) plus the whole map section (required-tiles diagram,
map, legend), sized by the same solver with `availableHeight` = page height -
theme top/bottom margins - header.

- **Modes**: `decideMapOwnPage`'s `mode` ('auto' | 'on' | 'off') is now derived from the map slot of the Mission layout (`resolveArrangement(mission).map`):
  `ownPage` -> 'on', `missionBelow` / `missionColumn` / the extra-page slots -> 'off', `auto` -> auto (the old `layout.mapOwnPage` is read only as a
  legacy fallback by `resolveArrangement`). The function's inputs are unchanged. UI: the map chip of the Mission layout row and `MapOwnPageSelect` in the
  map modal footer, both writing `arrangement.map` via `setMissionArrangement`; `resetMissionLayout` leaves it alone.
- **Select shows the auto result**: when the stored mode is auto and the map
  actually landed on its own page, `MapOwnPageSelect` displays "Own page"
  (read from the non-persisted `paginationStore`, fed by `BookletPreview`'s
  `handlePagination`). The mission data is not changed; picking Auto still
  stores `undefined`.
- **Auto threshold**: own page iff the map beside the text would render below
  `OWN_PAGE_MIN_SCALE` = 0.75 (96 CSS px, ~2.5cm, per 128px native tile cell:
  smaller and tile art/tokens are hard to read in print) AND a page of its own
  lets it grow by `OWN_PAGE_MIN_GAIN` = 1.25x (don't burn a sheet for nothing,
  e.g. a very wide map limited by page width either way). Never for a map with
  no tiles.
- **No feedback loop**: the decision solves the layout twice with NO overrides
  and null column gaps / measured legend extents (they only affect drag
  ranges), from `useAvailableMapSectionHeight`'s measurement, which always
  comes from page 1's text columns whichever page the map is on.
- **Manual layouts**: in auto mode a mission with ANY hand-tuned map/legend/
  diagram override (`hasManualMapLayout`) stays single-page - those offsets
  were authored against the single-page flow. 'on' applies the overrides on
  the map page (the layout editor then binds to the map page's `pageRef`/
  solved layout; column-gap drag room is null there, so the map can't be
  dragged up).
- **Legend below on the map page**: a left/right legend shares the page WIDTH with the map, so a 5x5 board came out at ~0.45 scale (~37% of the
  page width) and auto mode did not even move it to its own page. When the mission's legend side is automatic (`legendPosition` auto/unset)
  and 'bottom' is legal, `decideMapOwnPage(..., legendMayGoBottom)` also solves the map page with the legend at the bottom and, if that map is
  > 5% larger, uses it (`MapOwnPageDecision.ownLegendPosition`, applied by `MissionPage` only while `ownPage`; single-page layout and explicit
  legend positions are untouched). The 5x5 map goes ~0.45 -> ~0.69 and auto now puts it on its own page. The required-tiles diagram above the
  map is still what limits the height.
- **Legend placement**: the legend stays with the map on page 2 - it is a key
  to the tokens/sectors drawn on the map and is physically attached to a map
  edge by the solver, so splitting them would leave page 2 un-readable.
- Blood stains/artwork stay on page 1 (page-relative to the text page);
  free-placed map/diagram blocks and the editor drop-zone overlay go with the
  map. Both rows carry `data-mission-id` (scrollspy/scroll-to use the first);
  page 2 also `data-map-page`.

- **Header on the map page**: the map-only page has NO mission title. `.map-page-header` is only a 28px map-label caption
  (`OWN_PAGE_HEADER_HEIGHT`), rendered only when the map's name is visible (`mapCaptionVisible`: auto = several maps, or the explicit
  `mapLabelVisible`/`labelVisible` flag, see `extra-maps.md`); a hidden name leaves no header
  and the solver budget reclaims the 28px (`ownPageHeaderHeight(hasCaption)` = 0 / 28; `decideMapOwnPage`'s last
  parameter `hasCaption`, passed as `mapCaptionVisible(mission)` by `MissionPage`). When the map shares the page with the
  text, the caption is the in-flow `.map-caption-inline` line (`INLINE_CAPTION_HEIGHT` = 18px) and that height is
  subtracted from `availableHeight` in `MissionPage` (layout input and the flow plan's `mapWantsOwnPage`) so map/legend/
  diagram never overlap it. On a flipped (left-ribbon) page the map page
  uses mirrored `pageMargins` (`ribbonSide.ts`).

**Map beside the text (map slot `missionColumn`; also `extraColumn` on the extra page, whose room is the last extra page's right column).** The solver gets a narrower budget, not a new mode:
`besideColumnInput(input, columnRoom)` returns overrides with `contentWidth = floor((contentWidth + 20) / 2 - 20)` (the right column's inner width:
half the `main` box minus `.column`'s 10px side padding; `.mission-map-section.beside` adds none), `availableHeight = columnRoom` (free height inside the column's
content box, minus the inline caption), and the column-gap/text-edge fields null (no dragging up over text). The section keeps its 10px vertical padding, so
`SECTION_VERTICAL_CHROME` (20 padding + 2x10 block margins) applies unchanged. `decideMapOwnPage(..., singleOverride)` applies it only to the `singleScale` solve
(`overrides` stays `{}`, the own-page solve is full width). With an automatic legend side, `chooseBesideLegendPosition(input, legalSides, resolved)` prefers `top`
(reference layout) and only switches to `bottom`/the resolved side for a map more than 5% larger; an explicit side is used as is. See `print.md`.

**Text that needs several pages.** When the mission text itself overflows a page it is flowed over continuation pages and the map
is placed under the last text page (or on its own page) by `chooseFlowPlan`, which uses this section's `decideMapOwnPage`
threshold logic with the room left under that page's text; see "Text flow across columns and pages" in `print.md`.
