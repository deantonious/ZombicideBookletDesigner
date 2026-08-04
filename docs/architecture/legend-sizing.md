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
paragraph in `multi-game-tile-catalog.md`). `EDGE_FLUSH_SLACK_SUBCELLS` (`= OUTLINE_SUBDIVS -
1`) lets any tile within the same outermost grid cell still count as
edge-flush — a no-op for ordinary square tiles (every shortfall there is
already a multiple of a full sub-cell run), it only exists to stop one
narrow/rotated tile from disqualifying the full-size tiles sharing its row
or column. `resolveLegendPosition`'s irregular-layout branch (the `'auto'`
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
manual width/height override on top of `solveLegendBox`'s auto grid), and
the component just renders whatever grid the solver handed it via
`LayoutResult`. That duplication (the solver computing one answer, the
component re-deriving its own via CSS `auto-fill`) was a standing source
of solver/render disagreement. One subtlety survives, but ONLY for an
un-overridden legend (see the free-sizing rewrite immediately below for
the overridden case): `legendWidth` stays `undefined` for an
un-overridden SIDE legend, because `COLUMN_WIDTH`/`LEGEND_CHROME_WIDTH`
deliberately over-estimate the real CSS width by ~12-15px (real ≈
`37 + 75*columns` — the constants budget conservatively so the map is
never sized against an under-estimate), so forcing that inline width
would render visibly too wide; CSS `width: fit-content` is correct there
instead. A top/bottom legend's width stays always-explicit, as before.

**Manual resizing is now FREE (continuous) sizing, not grid-quantized —
`resolveLegendGrid` no longer rounds an override to whole columns/rows,
and `auto.columns` (not row/column quantization) is what enforces "never
overrun the map's edge."** The user's own ask: dragging a legend corner
should track the pointer continuously, in px, with no 78px
(`COLUMN_WIDTH`)/76px (`ITEM_ROW_HEIGHT`) jumps, while the legend stays
attached to the map's edge, never overruns past it, and has no size limit
growing AWAY from the map beyond the page's own printable margin (see
"Free legend resizing + map on top" below and `legend-layout-editor.md`'s
own stacking/resize sections for the rest of that same change). Before
this, `resolveLegendGrid` derived a manual override's rendered
width/height PURELY from the resolved column/row count
(`columns * COLUMN_WIDTH + chrome`) — so a drag could only ever land on
one of a handful of discrete steps, and a side legend's HEIGHT override
also silently forced MORE columns via a `colsH` term (fewer, but wider,
rows) whenever a requested height implied more columns than the width
alone would pick — reflowing the whole grid mid-drag purely because the
box got shorter.

Both of those are gone now. **Width and height are the raw requested px,
verbatim**, not derived from the column count at all:
`width: wantWidth ?? <auto formula>`, `height: Math.max(wantHeight ??
contentHeight, contentHeight)` (both orientations). Width needs no
separate floor — the caller (`solveMissionLayout`) already clamps
`overrides.legendWidth` against `legendMinWidth` before it ever reaches
`resolveLegendGrid`, and `legendMinWidth` is *always* `>=` the width the
resolved column count actually needs (both are derived from the exact
same `alongLimit`/`legendAlongCap` figure via the same column formula),
so a requested width can never be too narrow for the columns it produced
by the time it gets here. Height DOES need its own floor
(`Math.max(..., contentHeight)`) because there is no equivalent upstream
guarantee for it: a side legend's `legendMinHeight` is just one row's
worth (`Math.min(ITEM_ROW_HEIGHT, legendMaxHeightBound)`), entirely
independent of `entryCount`, so a small requested height would otherwise
clip a multi-row grid's content instead of merely rendering with less
blank space below.

**`colsH` — the mechanism that used to let a height override force MORE
columns — is dropped entirely, and this is the actual "no row or column
constraint" fix, not a side effect of the raw-px rewrite above.** Side
A height-only override now changes NOTHING about the column count — it
only changes how much blank space (or, floored, how tall the box is
forced) sits below whatever grid the WIDTH (or, absent a width override,
the along-limit-derived `auto.columns`) already decided.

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
columns.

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

One easy-to-miss consequence of dropping `colsH`, worth stating plainly:
**a height-only override on a SIDE legend can no longer shrink the box
below what the current (width-driven) column count's own content
needs.** Before, dragging
a legend shorter reflowed it into more, narrower columns to compensate
(`colsH`); now, with no width override in play, the column count is fixed
by the along-limit alone, and a height request below that fixed grid's
own content requirement (`rows * ITEM_ROW_HEIGHT`) just floors up to it,
never below. To genuinely make the box shorter, the user has to widen it
too (more columns → fewer rows → a lower content floor) — exactly
mirroring how the resize grip already behaves (see
`legend-layout-editor.md`'s own note on this).

**`LayoutResult.legendRenderHeight`** is the new sibling to `legendWidth`
for this same reason: `legendHeight` (already-existing) stays the
SIZING-side rendered height, always populated whether or not the legend
has ever been overridden (`blockHeight`, the `BlockElement` top-offset
table, etc. all read it unconditionally) — but `TokenLegendBox` must NOT
receive an explicit inline `height` for an un-overridden legend (CSS
should size it from content, exactly as before this feature existed).
`legendRenderHeight` is `undefined` unless the legend carries a height
override, in which case it's exactly `legendHeight`'s own value —
mirroring `legendWidth`'s existing "undefined for auto, explicit once
overridden" split, just as its own field rather than overloading
`legendHeight` itself (which other, non-rendering code already depends on
being unconditionally populated).

**A freely-resized box can be bigger than its content needs, so
`.token-legend.sized .token-legend-grid` (print.css) re-packs it to
`flex: 1; align-content: start; justify-content: start` and
`TokenLegendBox` swaps a horizontal legend's grid tracks from
`minmax(70px, 1fr)` to a fixed `70px`** — the leftover is plain white
space with the icons packed at the box's own start corner, which is what
the user asked for (explicitly not stretched, not centered).

**`sized` is its own boolean prop, fed `LayoutResult.legendPinned`, and
must NOT be re-derived inside `TokenLegendBox` as `width !== undefined ||
height !== undefined`.** That derivation looks equivalent and isn't — it
was written that way first and is a real regression, caught in review: a
TOP/BOTTOM legend's `legendWidth` is **always** passed explicitly,
override or not (see `legendWidth`'s own doc comment above), so every
auto-sized horizontal legend came out `sized` too, silently swapping its
`1fr` tracks for fixed 70px ones and re-packing its items on missions
that had never been resized at all. `legendPinned` (`hasLegend &&
(overrides.legendWidth != null || overrides.legendHeight != null)`) is
the only field that actually answers "has the user dragged this", which
is the real question — an auto legend always renders at exactly its
content size, so the `.sized` packing has nothing to do there anyway.

**The `pinnedLegendBox` the scale-SCAN reserves room for is simpler now,
but needs its own SCAN-only safety net — see
`legend-layout-editor.md`'s own section on this**: it's the raw override
value(s) rather than a `resolveLegendGrid` result, which is correct and
matches the RENDER path's own new philosophy, but a raw, un-self-limiting
value creates two SCAN-specific hazards resolveLegendGrid's own
quantization used to hide almost by accident (an absurd along-axis
override crushing `mapScale`, and an under-reserving mismatch between a
known axis and an unrelated auto-filled one) — both fixed at the
`pinnedLegendBox` construction site itself, never by reintroducing
`colsH` into `resolveLegendGrid`.

