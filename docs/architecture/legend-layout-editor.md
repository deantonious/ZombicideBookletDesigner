# Legend — interactive layout editor (`MissionLayoutEditor.tsx`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

**Legend pinning: moving OR resizing the map leaves an already-sized
legend completely alone, and the map's own resize/move is bounded by
whatever the legend's CURRENT fixed footprint actually is.** Previously
the legend's along-axis cap was `edge span × mapScale` at its core, so
resizing the map from a corner grip continuously re-columned/re-sized the
legend under the user's hand mid-drag - reported as "the legend tries to
automatically resize and starts flashing and resizing and shrinking
infinitely with the map." `legendPinned` (`missionLayout.ts`) is
`hasLegend && (overrides.legendWidth != null || overrides.legendHeight !=
null)` - the moment EITHER override exists, the legend becomes a
FIXED-size box, resolved once from `legendPageAlong` (the page's own
along-axis budget - `H` for a side legend, `W` for a top/bottom one) and
the override values themselves, entirely independent of `mapScale`. A
pinned legend may therefore legitimately overhang the map along its
attached edge - the edge-span rule (and the map's-own-extent fallback
tier) simply doesn't apply any more once pinned; only the page's physical
room bounds it.

Critically, this pinned footprint (`pinnedLegendBox`, computed once up
front from `legendPageAlong` + the overrides, before the scale-scan runs)
is threaded into `evaluate()` - the same function the scale-scan
(`bestScaleFor`) uses to compute BOTH the auto (no-override) `mapScale`
AND `maxMapScale` (the resize grip's own ceiling) - in place of the
usual `fitLegend` call. This is what makes resizing (or moving, via the
`mapOffsetXMax`/`mapOffsetYMax`/`mapOffsetYMin` bounds, which are built
from `blockWidth`/`blockHeight` and therefore already reflect whatever
the final legend size actually is) the map only possible as far as the
map AND the now-fixed-size legend can both actually fit - not as far as
an auto-shrinking legend would always make room for.

One deliberate, narrow exception to "the map always wins" survives this
change, and it's worth being precise about: an EXPLICITLY set
`overrides.mapScale`, once chosen, is not perturbed by a later, modest
legend resize that still comfortably fits within `maxMapScale` - `mapScale
= clamp(overrides.mapScale, sMin, maxMapScale)` only changes what gets
rendered when the override itself would no longer fit. But a map that has
NEVER been manually resized (no `mapScale` override at all) DOES shrink
its auto-computed scale as far as needed to keep a much-wider/taller
pinned legend from overflowing the page. This is NOT a re-introduction of
the "auto-resizes while dragging" bug: there is no feedback loop here (the
thing "the map always wins" was originally hardened against, see the
postage-stamp-map regression documented in `legend-sizing.md`) because a pinned legend's footprint no
longer depends on `mapScale` at all - it's a one-time budget check against
a fixed constant, the same kind of accounting any other fixed-size page
element would need, not a cycle.

`legendGridWidth` (`LayoutResult`) is the solved grid's own width in
SOLVER units, always populated when there's a legend - exists so
`MissionLayoutEditor`'s map-resize handler can pin a top/bottom legend's
width precisely (round-trips exactly through `resolveLegendGrid` on the
next read, where a DOM-measured width would instead mis-quantize the
column count - e.g. `floor((254−46)/78) = 2` would resolve a real
3-column legend down to 2).

`MissionLayoutEditor.tsx`'s `handleMapResizePointerDown` is what actually
sets the pin for a mission that has never had its legend individually
resized: at pointerdown, if there's a legend and it carries no size
override yet, it captures the CURRENT auto grid and merges it into every
throttled patch of that gesture (so the very first frame is already
pinned, preventing the flashing/re-columning bug even on the FIRST ever
map resize). The map-MOVE handle (`handleMapMovePointerDown`) deliberately
does NOT pin - moving never changes `mapScale`, so there's nothing for an
auto legend to react to in the first place. **Only the ALONG axis is
pinned**, and for a SIDE legend that means `legendHeight` ONLY, never
`legendWidth`: `legendWidth` is left `undefined` for an un-overridden side
legend precisely because `COLUMN_WIDTH`/`LEGEND_CHROME_WIDTH` over-estimate
the real CSS width (see `legend-sizing.md`'s "`TokenLegendBox` no longer derives ANY column math" note), so writing it as an override
forces that over-estimate on as an inline width and the legend visibly
jumps wider the instant a resize starts. A top/bottom legend gets both
`legendWidth` (via `legendGridWidth`) and `legendHeight`, since width is
already always-explicit there and IS that orientation's along axis.

`blockHeight` for a SIDE legend is `Math.max(mapH, legendHeight)`, not
just `mapH` - `.map-and-legend` uses `align-items: flex-start`
(print.css), so the flex row's real rendered height is whichever of the
map or the legend is taller, not the map's alone. This mattered little
before (an auto legend rarely outgrew the map, since it shrank right
alongside it), but a PINNED legend can now hold a fixed height that stays
put while the map shrinks around it, so `mapOffsetYMax` (the map move
handle's downward bound, built from `blockHeight`) has to account for
that or a move could be allowed to travel further than the page's real
leftover height actually permits.

`ResetLayoutButton` (mission modal / map editor) is still the only way
back to a fully auto, un-pinned legend - it clears `layout` entirely
(`legendWidth`/`legendHeight` included) and resets `legendPosition` to
`'auto'`.

**Dragging the whole map(+legend) block UP into empty text-column space**
(`mapOffsetY` in `layout`, now signed — the map's own move handle in
`MissionLayoutEditor.tsx`) is what replaced column-gap docking as the
mechanism for reclaiming unused text-column space. `mapOffsetY` may now be
NEGATIVE, applied as a negative `margin-top` on `.map-and-legend`;
`mapOffsetYMin` is the drag-range floor, derived from `useColumnGaps`
(`src/components/booklet/useColumnGaps.ts`), which supplies `{ left, right,
columnTextRightOfLeft, columnTextLeftOfRight }` — no docking decision lives
there any more (its own header comment explicitly warns against
reintroducing an in-column legend render without re-adding the
place/measure/un-place oscillation guard that mode used to need).

**The overlap test (`missionLayout.ts`'s `gapAbove`) is against each
column's real TEXT edge, not its box edge.** `columnTextRightOfLeft`/
`columnTextLeftOfRight` are each column's own box edge minus/plus its own
measured `padding` (read via `getComputedStyle`, not a hardcoded 10px, so
this stays correct if `.page .column`'s padding value ever changes) —
`.page .column` has 10px of padding, so the first 10px inside a column's
own box holds no text at all, and a dragged block that only overlaps that
padding overlaps no real content. **This was a real, live-caught
knife-edge bug**: a block landing 5px inside the left column's own box
(well within its 10px padding) was charged the left column's tiny gap
instead of the empty right column's, because an earlier version compared
against the raw box edge — killing the entire upward drag for that
mission. `gapAbove` now tests the block's horizontal span against both
columns' text edges independently: overlapping into the left column's text
returns `gapL`, overlapping into the right column's text returns `gapR`,
overlapping both returns `Math.min(gapL, gapR)` (can't rise past whichever
column's content is nearer), and clearing both text zones returns `0`. Null
`columnTextRightOfLeft`/`columnTextLeftOfRight` (before the first
measurement) conservatively count as overlapping both columns, same
fail-safe stance the old single-split-line version took. `COLUMN_GAP_SAFETY`
(8px) is held back from whatever's measured, so a stale (one-frame-behind)
gap measurement can never put the map on the last line of real text.
**`H`/`blockAvailableH` (the SIZING budget the scale scan runs against) are
deliberately NOT extended by this gap — this is load-bearing, and
unit-tested (`missionLayout.test.ts`)**: dragging the block up can only
reposition the already-solved map/legend sizes into otherwise-empty space,
it can never grow the map or the legend by pulling in the extra room.
Verified live: a 167px-wide block moved -402px up under an emptied right
column, the legend staying attached at its constant 10px gap the whole
time, map size unchanged throughout.

**Upward drag room is now a general PER-ELEMENT top-profile model**
(`upwardRoom` in `missionLayout.ts`), not the `legendPosition === 'top'`-only
special case this section used to describe. The block's own top edge is
made of up to two ELEMENTS — the map (always) and the legend (when present)
— each with its own horizontal span and its own TOP OFFSET within the block
(how far down from the block's own top edge that element's own top edge
sits): dragging the block up by `T` only pulls a given element into the
columns' genuinely-empty area once `T` exceeds that element's own offset, so
the combined room is `upwardRoom = min over elements of (gapAbove(element's
span) + element's topOffset)`. The per-position offsets: `'top'` — map
`legendHeight + MAP_LEGEND_GAP`, legend `0`; `'bottom'` — map `0`, legend
`mapHeight + MAP_LEGEND_GAP`; `'left'`/`'right'` — map `0`, legend
`legendAlongOffset` (a side legend's "along" axis IS vertical, so
`legendAlongOffset` already directly is its own top-within-block offset —
see `TokenLegendBox.tsx`'s `marginTop` vs. `marginLeft` use of the same
prop). `'top'`/`'bottom'` deliberately keep reusing the WHOLE block's span
for the map element rather than deriving an exact map-only one — a
conservative fallback, and exactly what the original `'top'`-only special
case already did, which is why the `'top'` numbers (and
`missionLayout.test.ts`'s existing "bug 2 regression" suite asserting
them) are provably unchanged by this generalization and needed no test
edits. `'left'`/`'right'` DO get exact per-element spans instead, since
`.map-and-legend.pos-left`/`pos-right`'s flex order pins down exactly where
the map and legend each start (row: map then legend; row-reverse: legend
then map) — the same composition `blockWidth` itself is already built from.
In the user's own words, the point of generalizing past the `'top'`-only
case: the empty moving area should be computed so *either* the map or the
legend can be fitted into empty space whenever its own size allows it — not
only the legend, and not only when `legendPosition === 'top'`.

**Known limitation, recorded honestly rather than silently worked around**:
the upward drag is bounded by the empty space directly above each element's
own span (the whole block's, for the map element under `'top'`/`'bottom'` —
see the per-element model above) — an element too wide to clear a text
column simply can't rise, by design (the physics of not being able to
overlap text, not a bug
to fix). In particular, when the required-tiles diagram is placed
`'beside'` the map (see "Map/legend/tile-diagram fitting" in `legend-sizing.md`), it widens
the block enough that on an A4 page the block may no longer be able to
clear the left column's text at all — moving the diagram (it's freely
draggable, see "Per-mission manual overrides" below) or turning it off
(`diagramEnabled`, see "Diagram visibility" below) frees that room back up.
Verified live on the same mission: with the diagram `'beside'` the map, the
upward drag stalled at -2px; with the diagram moved out of the way, the
identical block rose -406px, the legend landing fully inside the emptied
column with the map itself unchanged and still attached.

**Manually resizing the map can now claim room a drag-up already freed —
the resize CEILING is widened even though the auto-fit itself never
is.** Bug, reproduced live: legend on `top`, block dragged up into empty
column space (`mapOffsetY: -406`), map rendered 315×315 with its bottom at
y=648 on an 1123px page — 475px of unused space directly below it — and no
corner grip could grow it; forcing `overrides.mapScale: 99` still rendered
315×315. Cause: `H = availableHeight - SECTION_VERTICAL_CHROME` is
measured from the page height minus the text columns and is completely
independent of `mapOffsetY`, so the scale ceiling every resize grip clamps
against kept refusing to use space the drag had already freed. Fix (all in
`solveMissionLayout`): `evaluate`/`fitsAt`/`bestScaleFor` all took a new
`budget` parameter (defaulting to `H`, so every pre-existing call site is
unchanged) so the same fitting routine can be re-run against a widened
budget without a second, parallel routine that could drift from it. The
AUTO scan (`autoCeiling`) still always runs against the un-widened `H` —
an untouched or merely-repositioned mission renders identically, and the
load-bearing "dragging never resizes the map" behavior/tests are
unaffected. A SECOND ceiling, `maxMapScale` (`LayoutResult.maxMapScale`,
what the resize grips actually clamp against and what a manual
`overrides.mapScale` is clamped into), is solved against `H + upwardShift`
instead whenever `upwardShift > 0`. `upwardShift` is derived from the RAW
STORED `overrides.mapOffsetY` (never the solved `mapOffsetY`, which is
itself clamped by `mapOffsetYMin` — a value that depends on legend size,
which depends on the very scale this figure would be feeding, i.e. using
it would be circular), bounded by the larger of the two measured column
gaps so a wildly negative in-flight drag value can't inflate the ceiling
past what a column gap could plausibly free. The easy-to-miss detail: the
inline-placement-invalidated-by-a-manual-shrink fallback branch
(`chosen === 'inline' && !inlineValid(mapScale)`, further down the same
function) recomputes `maxMapScale` too, and has to reuse the same
widened-budget logic, not just re-derive `autoCeiling`'s un-widened one, or
a dragged-up mission would silently lose the extra ceiling the moment an
inline diagram got kicked out to `'beside'`/`'above'`. State this
precisely, because it's easy to over-correct back to the bug: **"moving
never changes the size" still holds. "Moving never changes the size
CEILING" is now deliberately false** — that's the fix, not a regression to
re-close. Verified after the fix, all four resize corners: bottom-right
315→565 with the block's offset unchanged, bottom-left 315→565 with
`mapOffsetX` compensated 308→57. Regression-tested in
`missionLayout.test.ts`'s `'maxMapScale extended ceiling (dragging the
block up frees vertical room a manual resize may claim)'` describe block —
covers the grow-when-dragged case, the larger-of-two-gaps bound on a
wildly negative override, and the no-op case (`mapOffsetY` absent/positive,
or both column gaps 0/null) all rendering `maxMapScale` byte-identical to
before this change.

**Diagram visibility** (`Mission.diagramEnabled`, `DiagramEnabledToggle`,
map editor footer): mirrors `legendEnabled`/`LegendEnabledToggle` exactly —
a manual on/off switch for the required-tiles diagram graphic, read as
`mission.diagramEnabled ?? true`. Off feeds `diagramCols: 0, diagramRows: 0`
into the solver (`MissionPage`'s `effectiveDiagramCols`/
`effectiveDiagramRows`), the same `hasDiagram = false` path a mission with
no tiles already takes, so the map reclaims the space instead of leaving a
diagram-sized gap. Only hides the graphic — the "Tiles needed: ..." text
line is independent mission text and stays either way.

**Per-mission manual overrides** (`Mission.layout: MissionLayoutOverrides`
— post-release field, read as `mission.layout ?? {}` everywhere):
`mapScale`, `legendWidth`, `legendHeight`, `diagramPlacement`,
`diagramPosition`, `mapOffsetX`, `mapOffsetY`, `legendAlongOffset`, all
optional; absent = auto. A `legendColumnGap?: 'off'` field used to live
here too, controlling the now-removed column-gap docking mode (see
above) — `schemaVersion` is deliberately never bumped and
`importExport.ts` does a loose cast (see `data-model.md`), so the
key still round-trips harmlessly in older autosaves/exported JSON, it's
simply never read any more; no migration was added, on purpose, and
`types.ts` carries a note warning not to reuse the name for anything with
different semantics. **Overrides are desired values, clamped on read by
the solver every render, never mutated in the store** — that's what keeps
stored layouts valid across page-size switches, map edits, and text
growth (the page can never break; the user's intent survives). Editing UI
is `useMissionLayoutEditor` (`MissionLayoutEditor.tsx`): hover-revealed
`.layout-handle` grips (map resize — all four corners, map move, legend
corner resize — both corners of whichever edge faces away from the map,
legend move, diagram move) following the `StainSelectionHandles` pointer
idiom — including the `onClick` stopPropagation on every handle. The
**legend** move grip combines two behaviors in one center-icon drag: as
long as the pointer stays near the side the legend is already attached
to, dragging live-writes `legendAlongOffset`, sliding the legend along
that edge; dropping near a *different* side's drop zone
(`.layout-drop-zone`, now sized to that side's real edge-flush span
rather than the map's full rect — see the edge-flush spans note in `legend-sizing.md`)
instead writes `legendPosition` via `updateMissionMeta` and resets
`legendAlongOffset`/`legendWidth`/`legendHeight` (a value measured on the
old axis is meaningless on the new one) — this drag is still the *only*
way to set legend position anywhere in the app (see `legend-sizing.md`).
The **diagram** move grip is unchanged: a free drag (no zones,
`BloodStainOverlay`-style delta drag) writing `layout.diagramPosition`
(page-relative top-left px, clamped on read via `PAGE_PX` so the block
stays on the page), which wins over `diagramPlacement` and switches the
solver to placement `'free'` — the diagram leaves the flow (rendered as
an absolutely-positioned `.tile-diagram-free` child of `<Page>`, real
printed content, NOT `.no-print`) and the map auto-grows into the freed
space.

**The map resizes from all four corners, not just one fixed corner.** Each
of `MAP_RESIZE_CORNERS`' four grips (`corner-tl`/`tr`/`bl`/`br`) anchors the
resize on the corner diagonally OPPOSITE the one grabbed (`OPPOSITE_CORNER`)
— a radial `startScale * (dist / startDist)` from that anchor point — and
compensates `mapOffsetX`/`mapOffsetY` so the anchor corner itself stays
visually fixed while the map grows away from it: `br` needs no
compensation (the map already grows down-and-right from its own top-left in
every `pos-*` layout — `pos-top` is column-reverse so the map's top edge is
pinned below the legend, `pos-left` is row-reverse so its left edge is
pinned right of the legend, see the row/column scheme note below), `tr`
subtracts the height delta from `mapOffsetY`, `bl` subtracts the width
delta from `mapOffsetX`, `tl` subtracts both — where `deltaW`/`deltaH =
mapNativeWidth`/`Height * (newScale − startScale)`. `mapScale` and both
offsets are written as ONE throttled patch, never as separate writes, so a
mid-drag frame's position and size can never be observed out of sync. Known,
accepted drift: offsets are re-clamped every solve, so at a bound the
anchored corner can visibly slide a few px (measured 0-4px normally, more
against a hard bound) instead of the drag hard-stopping; and the
compensation deliberately tracks the MAP's own size delta, not the whole
block's, because the legend may re-column mid-resize (its along limit is
`span × scale`) — the map's own corner is the only thing that actually
needs to stay put. The four corner position/cursor rules (6px outside the
corner, diagonal resize cursor) now live on one shared
`.layout-corner-handle.corner-*` class in `editor.css`, used by both
`.map-resize-handle` and `.legend-corner-resize-handle` below — one set of
four corner rules to maintain, not two near-identical ones.

**The legend resizes from BOTH corners of the edge facing away from the
map** (`legendResizeCorners`: `right` → `tr`/`br`, `left` → `tl`/`bl`,
`top` → `tl`/`tr`, `bottom` → `bl`/`br`) — dragging `legendWidth`+
`legendHeight` together exactly as before, just from either corner of the
pair now. The corner nearer the along-axis START (`legendCompensatingCorner`
— `tr` for `right`, `tl` for `left`/`top`, `bl` for `bottom`) also writes a
compensated `legendAlongOffset` in the same patch: growing the legend from
THAT corner is meant to grow it backward (up for a side legend, left for a
top/bottom one) with its far edge held fixed — without compensation the box
would instead slide forward, since `legendAlongOffset` anchors the box's
start edge, not whichever corner the user happens to be dragging. The other
corner of the pair needs no compensation; its own drag direction already
agrees with which way the start edge stays fixed. **Critically, the
compensation is computed from the legend's re-measured RENDERED size each
frame (a fresh `legendEl.getBoundingClientRect()`), not the requested
override size** — `resolveLegendGrid` quantizes any requested width/height
to whole columns/rows, so a requested size the grid can't actually honor
must shift the anchored far edge by zero, not by the requested delta. Bug
this fixes, reproduced live: a `right` legend, 5 entries in 1 column (real
rendered height 316px), `legendAlongOffset` 120, dragged up 120px from
`tr` — the drag requested `legendHeight` 436 (in bounds, since the along
cap had escalated), but the grid still resolved to the same 1-column/
5-row layout, so the REAL rendered height never left 316px. The old
requested-size compensation computed `120 − (436 − 316) = 0`, sliding the
legend's whole box up 120px for growth that never happened (top 674→554,
bottom 990→870). Now the compensation is computed against the measured
delta (`316 − 316 = 0`), so `legendAlongOffset` correctly stays at 120 and
the legend doesn't move. **Observed, not a defect**: a `top`/`bottom`
legend's corners often have almost no usable width range to drag through —
its width floor already sits at whatever keeps its rows within the
vertical room actually left beside the map, and its ceiling is the map's
own edge span (see the along-axis cap in `legend-sizing.md`), and that window can be
narrower than a single column (78px, `H_LEGEND_ITEM`) — so dragging its
corners legitimately changes nothing in that case; it isn't a bug in the
compensation logic above, just a legend with no width left to give.

**Every drag handler in this file reads its clamp bounds LIVE during the
gesture, not once at `pointerdown`.** `layoutRef` (`MissionLayoutEditor.tsx`)
is a ref kept in sync with the latest solved `layout` on every render; each
pointermove closure reads bounds (`mapOffsetXMax`, `mapOffsetYMin`/`Max`,
`minMapScale`/`maxMapScale`, `legendMinWidth`/`legendMaxWidthBound`,
`legendMinHeight`/`legendMaxHeightBound`, `legendAlongOffsetMin`/`Max`) off
`layoutRef.current` instead of a value closed over at pointerdown. Only the
BOUNDS are live this way — every `start*` anchor (`startScale`,
`startOffsetX`/`Y`, `startWidth`/`Height`, `startAlongOffset`) and the raw
pointer delta are still captured once at pointerdown, so the desired value
at any point in the gesture is always `start + fullAccumulatedDelta`; a
widening bound just lets more of that already-computed delta through, it
never feeds back into the anchor itself. That's what keeps this safe rather
than an oscillating feedback loop, even though it's reading the *previous*
frame's solver output back into the *current* frame's drag math: bounds
only ever widen as the dragged block clears a text column, they don't flip
direction mid-gesture. Bug this fixed: the solver recomputes the upward
bound (`mapOffsetYMin`) as the block's X position changes (more of a
column's gap opens up once the block actually clears that column's text),
but a bound captured once at pointerdown never saw that update — starting a
map drag from the left column, the newly-freed right-column space was
unreachable within the same gesture; the drag hit the stale bound and
stopped, and only a second, separate drag (started after the first one's
release let the layout re-solve) could reach it.

**Live-drag store writes are coalesced to one per animation frame**
(`createFrameThrottled` in `MissionLayoutEditor.tsx`), not written on
every raw `pointermove`. All five drag handler functions here (map resize
— any of 4 corners, map move, legend corner resize — either of 2 corners,
legend move, diagram move) write straight to
the store on every move — deliberate, matching the blood-stain/artwork
drag pattern rather than write-on-mouseup — but each write re-runs
`solveMissionLayout`'s 100-step scale scan and re-renders the mission
page, and a mouse/trackpad can fire `pointermove` far faster than the
display repaints (250-1000Hz is common on gaming mice). Running that on
every raw event visibly lagged the drag (reported specifically for the
diagram, the heaviest of the five — its first move flips
`diagramPlacement` to `'free'` and remounts into a new DOM position).
`call()` keeps only the latest pointer position and applies it on the
next `requestAnimationFrame`; `flush()` (used on `pointerup`) drops any
pending frame and applies the final position immediately, so a fast
release can never leave the visible state one frame stale. All editing
chrome carries `.no-print`; `.page main .token-legend`/`.tile-diagram`
opt back into `pointer-events: auto` (see `blood-stains.md` for
why `main` is `pointer-events: none`). `resetMissionLayout` (store)
clears `layout` and sets `legendPosition` back to `'auto'` — wired to
`ResetLayoutButton` in both the mission modal and map editor. Solver
behavior is unit-tested in `missionLayout.test.ts` (including the
edge-span-cap regression test documented in `legend-sizing.md`); the interactive parts were verified
with a throwaway Playwright script (drag/clamp behavior, map-size
invariance under legend resize, print chrome invisibility, PDF page
count).

**The row/column scheme is symmetric on purpose.** Both `.map-and-legend`
(map + legend) and `.token-legend` (strip + item grid, *inside* the legend)
use the exact same four `pos-*` rules:

```
pos-right:  flex-direction: row
pos-left:   flex-direction: row-reverse
pos-bottom: flex-direction: column
pos-top:    flex-direction: column-reverse
```

Applied to `.map-and-legend`, this puts the legend on the correct side of
the map without ever reordering the JSX (`<MapDiagramView>` then
`<TokenLegendBox>` always, in that order). Applied to `.token-legend`, the
exact same four rules put the black/yellow strip on whichever edge of the
legend box faces the map — because "faces the map" and "row vs.
row-reverse" happen to be the same question both times. If you ever add a
fifth position, work out its row/column + reverse value the same way rather
than special-casing it.

**`.map-and-legend` also carries `position: relative; z-index: 1`** — it
already painted on top of the mission-text columns by plain DOM order
(this element comes later in `.mission-map-section`, itself after
`.mission-columns` in `main`), but that has to be stated explicitly now
that the block can be dragged UP into genuinely-empty column space via a
negative `margin-top` (see "Dragging the whole map(+legend) block UP"
above) rather than relying on DOM-order painting surviving some future
stacking-context change — `.token-legend`'s own opaque white background is
what actually keeps the overlapped column text legible underneath it.

**Triangles are a tiled SVG `background-image`, not discrete DOM elements**,
so they repeat to fill however long the strip renders (more triangles on a
longer strip, never bigger ones) with no JS measuring anything. The SVG's
`viewBox` is sized in real pixels (1 unit = 1px), not an abstract 0-100
scale, so the gap/margin numbers baked into the polygon points are exact —
read the current values directly from `print.css` rather than assuming
they match anything written here, they've been retuned more than once.
Each of the four `pos-*` variants needs its own polygon (tip direction) and
`background-size`/`background-repeat` axis (`repeat-y` for the vertical
`pos-right`/`pos-left` strips, `repeat-x` for the horizontal
`pos-top`/`pos-bottom` ones).

