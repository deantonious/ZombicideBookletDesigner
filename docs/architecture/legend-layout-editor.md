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
FIXED-size box for the purposes of the SCALE SCAN, resolved once from
`legendPageAlong` (the page's own along-axis budget - `H` for a side
legend, `W` for a top/bottom one) and the override values themselves,
entirely independent of `mapScale`.

**A pinned legend does NOT overhang the map any more - a previous version
of this codebase let it, and that was later reverted.** For a while, once
pinned, the edge-span rule (and the map's-own-extent fallback tier)
stopped applying entirely, and only the page's physical room bounded the
legend - the paragraph above used to say exactly that. The user overruled
it: **"legend movement and sizing should always be limited to the map
edges,"** pinned or not, full stop. So `legendAlongCap` (the post-solve
bound `legendMinWidth`/`legendMaxWidthBound`/`legendMinHeight`/
`legendMaxHeightBound` derive from - see `legend-sizing.md`'s "along-axis
cap" section) now runs `resolvedLegendAlongLimit`'s ordinary span → full →
page escalation chain UNCONDITIONALLY, exactly as if `legendPinned` didn't
exist - there is no longer a separate pinned branch there at all. One
notable consequence falls out of this for free: `legendPinned` forces
`usedPageEscalation` to `false` (see the SCAN vs RENDER split below for
why), and the page-escalation tier is the ONLY tier that can ever exceed
the map's own extent - so a pinned legend can now never reach it, and its
along-axis extent is capped at the map's own full extent (tier 2) at the
very most, same ceiling an un-pinned legend has. "Legend movement and
sizing should always be limited to the map edges" holds without any
further code needed for that specific consequence - it falls out of the
escalation chain being shared, not a special case bolted on.

**This does NOT mean `pinnedLegendBox`/`legendPinned` went away, or that
the scale-scan works like it did before pinning existed - reintroducing
that regresses the original "flashing/shrinking infinitely" bug.** The
fix is a SCAN vs RENDER split, and both halves matter:

- The **SCAN** (`evaluate()`, used by `bestScaleFor`/`fitsAt` to compute
  `mapScale`/`maxMapScale`) still uses the FIXED `pinnedLegendBox` -
  resolved once, up front, from `legendPageAlong` and the override values,
  entirely independent of `mapScale` - in place of the usual `fitLegend`
  call, exactly as before this revert. This is what keeps the scan
  loop-free: the original bug was the along cap being `span × mapScale`
  *inside* the scan itself, which closes a feedback loop (cap → legend
  size → block size → scan → mapScale → cap). Feeding the span-capped,
  mapScale-dependent bound back into the scan would reopen exactly that
  loop - so the scan must never do that, pinned or not.
- The **RENDER** (`legendAlongCap`, computed AFTER the scan, at the FINAL
  already-solved `mapScale`) is where the span cap is re-applied - once,
  as a plain function of the scan's own final output, never fed back into
  it. Evaluated only after `mapScale` is fixed, this closes no loop: the
  legend's rendered size can react to the map's final size, but the map's
  size can never react back to it.

Accepted, deliberate consequence of this split, worth stating plainly so
a future reader doesn't "fix" it: **the scan may reserve room for a
legend marginally LARGER than what finally renders** (the fixed,
un-capped `pinnedLegendBox` vs. the span-capped final render). That's
conservative and safe - it can only make the solved `mapScale` a little
smaller than strictly necessary, never larger than what actually fits.
The reverse (the scan assuming a SMALLER legend than what actually
renders) would not be safe, and is exactly the failure mode this split
avoids.

**Free (continuous) sizing (see `legend-sizing.md`'s `resolveLegendGrid`
rewrite) made `pinnedLegendBox` itself simpler - the raw override
value(s), one axis at a time, rather than a `resolveLegendGrid` result -
but that simplification reopened exactly the "scan assumes a SMALLER
legend than what actually renders" failure mode the paragraph above warns
against, for two SEPARATE reasons, both fixed at `pinnedLegendBox`'s own
construction site (`fillPinnedLegendBox` in `missionLayout.ts`), not by
reintroducing quantization into `resolveLegendGrid`:**

1. **An absurd/stale ALONG-axis override could crush `mapScale` for a
   value the RENDER was always going to clamp down anyway.** A lone
   `legendHeight: 100000` (hand-edited JSON, or a value left over from a
   mission whose edge span has since shrunk) fed raw into the scan's
   `evaluate()` reserved 100000px of height regardless of how small the
   RENDER-side clamp (`legendAlongCap`) was always going to cut it down
   to afterward - crushing `mapScale` to `MIN_MAP_RENDER_SIZE` (reproduced
   live: a 128px-native-span map collapsed to a 120×72 postage stamp for
   a height that was always going to render clamped to ~128px anyway).
   The fix: the ALONG axis (height for a side legend, width for a
   horizontal one - the axis the "must stay within the map's edges" rule
   actually governs) is capped at `legendPageAlong` before it enters
   `pinnedLegendBox` - still a plain, `mapScale`-INDEPENDENT constant (not
   span-derived, not scale-derived), so this adds no new dependency the
   scan didn't already have and closes no loop by removing one. The AWAY
   axis gets NO such cap, on purpose - "no size limitation growing away
   from the map" is the user's own explicit ask for that axis, and it was
   never self-limiting even in the pre-free-sizing code (a large
   requested side-legend WIDTH always reconstructed almost verbatim
   through the old column math too).
2. **The axis with NO override needs a FILL value for the scan, and it
   can't come from an override-BLIND auto grid whenever the OTHER axis
   DOES carry one.** `legendPageAlong` is a deliberately generous budget,
   so an override-blind fill always picks the FEWEST possible columns
   (often exactly 1) - correct for a fully un-pinned legend (which uses
   the much smaller, span-derived `legendAlongCap` everywhere else, never
   `legendPageAlong`), but wrong for a PARTIALLY pinned one: a lone
   `legendHeight` override (the side-legend half of
   `handleMapResizePointerDown`'s `pinLegend`, below - the only override
   combination this app's own UI actually reaches without also setting
   `legendWidth`) would otherwise get its missing WIDTH filled from a
   1-column box while the pinned HEIGHT is whatever was requested - two
   numbers that don't describe the same box (1 column of 8 entries needs
   8 rows/608px, not a requested 304px). `fillPinnedLegendBox` fixes this
   by having whichever axis IS known decide the column count FIRST -
   width already does this correctly via `resolveLegendGrid`'s own
   `colsW` (unaffected by the free-sizing rewrite), so only the
   height-known/width-missing case needs its own back-derivation, one
   that deliberately mirrors `resolveLegendGrid`'s now-dropped `colsH`
   formula - kept alive ONLY at this SCAN-only call site (a reservation
   heuristic that itself never renders), not a reintroduction of the
   render-time "height drag reflows columns" bug dropping `colsH` from
   `resolveLegendGrid` fixed (see `legend-sizing.md`).

**Every axis of `pinnedLegendBox` is `Math.max(raw override, what the
resolved grid's content actually needs)` — NEVER the raw override
alone.** This is the same "the scan must never reserve less than the
render draws" rule as the bullet above, in the one place it is easiest to
get wrong, because the raw override *looks* like the authoritative
number. It isn't: `resolveLegendGrid` floors the rendered height at
`rows * ITEM_ROW_HEIGHT (+ chrome)`, so a requested height smaller than
its own grid's content is silently raised on the RENDER side, and a
`pinnedLegendBox` built from the raw request alone hands the SCAN the
smaller figure. Measured on a 5-entry `bottom` legend dragged to one
column: the scan reserved a 110px legend, the render drew 410px, and
`mapScale` stayed at 0.998 for a block 1059px tall in a 760px budget —
straight off the bottom of the page. For the same reason
`fillPinnedLegendBox`'s width-known branch passes
`overrides.legendHeight` through to `resolveLegendGrid` rather than
`null`: that call is what applies the floor in the first place.
Over-reserving slightly is this file's deliberate, safe bias;
under-reserving never is.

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

**REVERSAL: the map may now never be resized SHORTER than a pinned
legend's own along-extent, closing the one gap the SCAN/RENDER split
above didn't cover.** Everything above this paragraph was already true
and still is - but it only ever stopped the SCAN from re-shrinking a
pinned legend. The RENDER-side clamp (`legendAlongCap`, "along-axis cap"
in `legend-sizing.md`) is a plain function of the SCALED edge span
(`attachedSpanNative × mapScale`), so shrinking `mapScale` - via a manual
resize-grip drag, or an `overrides.mapScale` override - shrank that scaled
span right along with it, and `legendAlongCap` re-clamped the "pinned"
legend down to fit, visibly reflowing it under the user's hand. This
codebase used to accept that trade deliberately (a previous version of
this section said so explicitly, and a dedicated regression test asserted
it - "resizing the map DRASTICALLY re-clamps an already-pinned legend").
The user asked for the OPPOSITE instead: **only a manual resize of a THING
changes THAT thing's size** - so the map itself now refuses to shrink
below the scale at which its own attached edge's span would start
re-clamping the pinned legend.

`missionLayout.ts` computes this as `legendFloorScale = pinnedAlong /
alongSpanNative` right next to `pinnedLegendBox` (`pinnedAlong` is that
same fixed box's own along-axis extent - height for a side legend, width
for a top/bottom one; `alongSpanNative` is the attached edge's NATIVE,
unscaled span) and folds it into the map's own scale bounds:
`sFloor = legendFloorScale <= maxMapScale ? Math.max(sMin, legendFloorScale)
: sMin`, `mapScale = clamp(overrides.mapScale ?? autoCeiling, sFloor,
maxMapScale)` - exported as `LayoutResult.minMapScale` (previously always
just `sMin`, the plain `MIN_MAP_RENDER_SIZE` floor; now `sFloor`, which
only ever differs from `sMin` once a legend is actually pinned AND the
page can actually accommodate it). The invariant this relies on:
`resolvedLegendAlongLimit` (the function `legendAlongCap` delegates to)
walks its candidates in ASCENDING order and always returns `>= spanAlong`
(its smallest candidate), so `mapScale >= legendFloorScale` is PROVABLY
sufficient to guarantee `legendAlongCap >= pinnedAlong` - the cap can
never again re-clamp the pinned box smaller than it was pinned to. No new
feedback loop: `pinnedAlong` is already fixed and `mapScale`-independent
by construction (that's the whole point of the SCAN/RENDER split above),
so the floor is a one-time derived constant, not something that changes
as `mapScale` changes.

**ALL-OR-NOTHING, NOT a clamp-to-`maxMapScale` safety valve - this is the
one subtlety here that's easy to get backwards, and an earlier version of
this very fix got it wrong.** `Math.min(legendFloorScale, maxMapScale)`
looks like a reasonable safety valve at a glance, but when
`legendFloorScale > maxMapScale` it makes `sFloor` EQUAL to `maxMapScale`
- and since `mapScale = clamp(requested, sFloor, maxMapScale)`, a floor
that equals the ceiling forces `mapScale` to exactly that value regardless
of what was requested, turning a LOWER bound into a forced MAXIMUM.
Reproduced live: a legend pinned to a size its own tiny attached span
could never satisfy even at the page's own ceiling took an
explicitly-requested `mapScale: 1` and inflated it all the way to 2.89 - a
huge, unrequested map-size change - and the squeezed-away-room side effect
of that inflation ALSO defeated the legend's own span cap via the
pre-existing tier-2 escalation in `resolvedLegendAlongLimit` (see
`legend-sizing.md`'s "along-axis cap" section), producing a legend that
overshot its span anyway. Strictly worse than both alternatives at once:
the map moved when nothing asked it to, and the legend still didn't stay
within its span.

The fix is ALL-OR-NOTHING: when `legendFloorScale` exceeds `maxMapScale`
(the page genuinely cannot hold a map big enough to satisfy the floor - a
page-size switch, mission text growing, or simply an unreasonable stored
override; see `missionLayout.test.ts`'s "legend span enforcement" tests
for a narrow-span fixture where this fires even on a generous page), the
floor is DROPPED entirely (`sFloor` falls back to plain `sMin`), not
clamped down to `maxMapScale`. `mapScale` then resolves exactly as it did
before this whole feature existed - the requested/auto scale, honored
verbatim - and `legendAlongCap` re-clamps the pinned legend post-solve
exactly as it always has. The page staying physically valid still
outranks the pin, same stance `handleLegendCornerResizePointerDown`'s own
doc comment already takes for the mirror-image (legend-resize) case,
below - it just means "leave the map alone" here, never "push it to the
ceiling." **Easy to miss**: the `chosen === 'inline' && !inlineValid(mapScale)`
fallback branch (further down the same function, for when a manual shrink
invalidates an inline diagram placement) re-solves `maxMapScale` against a
different placement and MUST recompute `sFloor` against that new
`maxMapScale`, with the same all-or-nothing rule, too - otherwise a pinned
legend would silently lose its floor the moment an inline diagram gets
kicked out to `'beside'`/`'above'` mid-resize.

One deliberate, narrow exception to "the map always wins" SURVIVES this
change, and it stays fully intact (no partial reversal, unlike an earlier
draft of this fix briefly implied): an EXPLICITLY set `overrides.mapScale`
is perturbed ONLY when doing so both (a) is actually satisfiable - the
floor is `<= maxMapScale` - and (b) the requested value would otherwise
fall short of that satisfiable floor. An override the page has no way to
honor is left completely alone, per the all-or-nothing rule above - it is
NEVER inflated toward `maxMapScale` in a doomed attempt to help. A map
that has NEVER been manually resized (no `mapScale` override at all)
still DOES shrink its auto-computed scale as far as needed to keep a
much-wider/taller pinned legend from overflowing the page, same as
before - that path goes through `evaluate()`/`pinnedLegendBox` directly,
not `sFloor`, and is unaffected by any of this. None of this is a
re-introduction of the "auto-resizes while dragging" bug: there is no
feedback loop here (the thing "the map always wins" was originally
hardened against, see the postage-stamp-map regression documented in
`legend-sizing.md`) because a pinned legend's footprint no longer depends
on `mapScale` at all - it's a one-time budget check against a fixed
constant, the same kind of accounting any other fixed-size page element
would need, not a cycle.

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

**`handleMapResizePointerDown` also derives a LOCAL floor at pointerdown,
separate from `layout.minMapScale`, to close a one-frame gap in the fix
above.** `valuesFor` (the per-`pointermove` value computation) already
clamps the requested scale against `bounds.minMapScale` read LIVE from
`layoutRef` every frame (see "Every drag handler in this file reads its
clamp bounds LIVE" below) - so it picks up `missionLayout.ts`'s new floor
for free on every frame AFTER the first. But on the very FIRST frame,
`layoutRef.current` is still the PRE-pin solve (the legend isn't pinned
yet - the pin only takes effect once the throttled patch has actually
reached the store and the page has re-solved), so `bounds.minMapScale`
there still reports the plain `sMin` floor, not the legend-driven one,
even though this very gesture is ABOUT to pin the legend. Without a local
floor, the map could undershoot on frame one and visibly snap back up on
frame two's re-solve - exactly the kind of flash pinning-on-frame-one
exists to prevent. The fix derives the floor from values already on
`layout` at pointerdown time (no new solver field needed):
`layout.edgeSpans[legendPosition].length / layout.mapScale` recovers the
NATIVE attached span from the SCALED one, and dividing the (about-to-be-
pinned) `legendHeight`/`legendGridWidth` by that native span reproduces
`missionLayout.ts`'s own `pinnedAlong / alongSpanNative` ratio one render
early. `valuesFor` then applies the SAME all-or-nothing rule the solver's
own `sFloor` uses (see above) - `const floor = pinnedFloor <=
bounds.maxMapScale ? Math.max(bounds.minMapScale, pinnedFloor) :
bounds.minMapScale` - rather than clamping `pinnedFloor` down to
`bounds.maxMapScale`. Two independent reasons this specific spot needs the
guard, not just consistency with the solver: this file's own local
`clamp()` returns `min` when `max < min`, so a `pinnedFloor` ABOVE
`bounds.maxMapScale` would otherwise pass the ceiling straight through as
the value WRITTEN to the store - handing the solver an already-invalid
mapScale it then has to silently correct, instead of a live drag never
producing an out-of-bounds value in the first place; and once the
solver's own floor is all-or-nothing, an unsatisfiable one is DROPPED
there, so the editor enforcing it anyway would make the live drag and the
very next re-solve disagree about the same gesture's scale.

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
NEGATIVE, applied as a negative `margin-top` on `.map-and-legend`. The
column-gap measurement itself is still `useColumnGaps`
(`src/components/booklet/useColumnGaps.ts`), which supplies `{ left, right,
columnTextRightOfLeft, columnTextLeftOfRight }` — no docking decision lives
there any more (its own header comment explicitly warns against
reintroducing an in-column legend render without re-adding the
place/measure/un-place oscillation guard that mode used to need).

**`mapOffsetX` and `mapOffsetY` are now resolved JOINTLY, as a single 2D
free-space model (`BlockObstacle`/`BlockElement`/`BlockFreeSpace`/
`blockYMinAt`/`resolveBlockOffset` in `missionLayout.ts`), not as two
independent scalar clamps.** This replaced an earlier version where
`mapOffsetX` was clamped only to `[0, leftoverW]` with NO dependence on
`mapOffsetY` at all, while `mapOffsetY` was separately clamped to
`[mapOffsetYMin, mapOffsetYMax]` using a bound (`gapAbove`, now deleted)
computed once and never revisited when X changed. **This was a real bug,
not a hypothetical one**: drag the block UP into an emptied right column
(legal, since `mapOffsetYMin` was roomy there), then slide it LEFT — the old
`mapOffsetX` clamp had no idea `mapOffsetY` was negative, so it happily let
the still-raised block slide straight over the left column's live text, with
nothing pulling it back down. The fix makes the two axes a single joint
resolution instead of two facts computed independently:

- `BlockObstacle { left, right, bottom }` — a rectangular no-go zone in the
  same coordinate space as `mapOffsetX` (`.mission-map-section`'s own
  content-box left edge)/`mapOffsetY` (0 = the block's natural top-of-flow
  position). Obstacles extend infinitely UPWARD (no `top` field) — nothing
  above the block in this model can ever stop it from rising, only an
  obstacle's own underside can. One obstacle per measured text column
  (`left: -Infinity, right: columnTextRightOfLeft` for the left column;
  `left: columnTextLeftOfRight, right: Infinity` for the right one — a null
  `columnTextRightOfLeft`/`columnTextLeftOfRight`, before the first
  measurement, conservatively widens the OTHER edge to ±Infinity too, so the
  obstacle spans the whole number line and guarantees an overlap, the same
  fail-safe stance the old single-split-line version took), plus — new — one
  more obstacle for the required-tiles diagram when it's placed `'above'`
  (see below).
- `BlockElement { relLeft, relRight, topOffset }` — one of the block's own
  top-profile elements (the map, and the legend when present), with its span
  RELATIVE to the block's own left edge (so the same element description is
  valid at any candidate `mapOffsetX` — a caller adds the candidate x itself)
  and its own TOP OFFSET within the block (how far down from the block's own
  top edge that element's own top edge sits).
- `blockYMinAt(free, x)` — how high the block may rise while sitting at
  horizontal offset `x`: start at `free.yFloor` (see below), then for every
  (obstacle, element) pair whose horizontal ranges GENUINELY overlap at this
  x (touching edges do NOT count — an exact-flush case must not flicker
  between overlapping and not), raise the result to `obstacle.bottom -
  element.topOffset`. `Math.min(0, ...)` caps the result so an obstacle can
  never require the block to start already lifted (y=0, resting in its
  natural flow position, is always legal — see below for why).
- `resolveBlockOffset(free, x, y)` — the joint 2D resolution:
  `cx = clamp(x, xMin, xMax)`, then `cy = clamp(y, blockYMinAt(free, cx),
  yMax)`. Horizontal intent is honored first and in full (never yields to an
  obstacle), and only THEN is the vertical position resolved against
  whatever room actually exists AT that specific x. This is the "slide"
  collision response that fixes the bug above: a block dragged up under an
  empty column and then slid sideways rides back DOWN along the newly
  relevant column's text edge, instead of coasting at its old,
  no-longer-valid height.
- **Why this can never deadlock** (leave no legal y for some x): every
  obstacle extends only upward, so moving the block DOWN is always legal,
  and critically `y = 0` is PROVABLY always legal too — every obstacle's
  `bottom` is `<= 0` (an obstacle only ever describes room ABOVE the block's
  natural rest position, never below it) and every element's `topOffset` is
  `>= 0`, so `obstacle.bottom - element.topOffset` can never exceed 0. That
  guarantee is exactly what keeps every untouched/never-dragged mission
  (`mapOffsetY` absent, resolved as 0) rendering identically to before this
  whole model existed.

`solveMissionLayout` builds one `BlockFreeSpace` (exported on `LayoutResult`
as `blockFreeSpace`, specifically so `MissionLayoutEditor`'s map-move handler
can re-run the same joint resolution live, every frame, against a candidate
(x, y) instead of reading two independently-stale scalar bounds) and then
does `resolveBlockOffset(blockFreeSpace, overrides.mapOffsetX ?? leftoverW /
2, overrides.mapOffsetY ?? 0)` to get the final `mapOffsetX`/`mapOffsetY`.
The exported `mapOffsetYMin` is just `blockYMinAt(blockFreeSpace,
mapOffsetX)` — a SNAPSHOT at the block's own final resolved X, kept around
for the existing handle-visibility check and any other code that only needs
the bound at the mission's own current position; a live drag re-resolving
against a DIFFERENT candidate X must call `blockYMinAt`/`resolveBlockOffset`
itself (see `MissionLayoutEditor.tsx`'s `handleMapMovePointerDown`), not
treat this field as an X-independent constant any more.

**Two more, narrower fixes ride along with the 2D model:**

1. **Overlapping NEITHER column's text zone is no longer treated as zero
   room.** The old `gapAbove` returned a bare `0` (no upward room at all) for
   a block clearing both columns' text entirely — backwards, since clearing
   both should mean at least as much room as the roomier column's own gap,
   not less than either. But letting it mean "unlimited" would send the
   block flying up over the page's own header/margin, which no obstacle in
   this model represents. `BlockFreeSpace.yFloor` (`= min(0, -(max(gapLeft,
   gapRight) - COLUMN_GAP_SAFETY))`) is the deliberate conservative cap that
   replaces that accidental `0` — even in the open gutter between two
   columns, the block still may not rise past whichever column's own gap is
   roomiest, minus the same `COLUMN_GAP_SAFETY` (8px) inset every
   obstacle-driven bound already uses.
2. **The required-tiles diagram is now an obstacle too, when placed
   `'above'`.** `.tile-diagram` (print.css) is a SIBLING of `.map-and-legend`
   inside `.mission-map-section`, centered via `margin: 10px auto` within the
   SAME content-box width (`W`) the whole solver sizes against — it does
   NOT move when the block is dragged up (`mapOffsetY` is a `margin-top` on
   `.map-and-legend` alone), so before this fix, dragging the block up far
   enough could visually slide it under the diagram with nothing in the
   model aware the diagram was even there. Its span is EXACT and independent
   of `mapOffsetX`/`blockWidth`: `(W - diagW) / 2 .. + diagW`, where `diagW`
   is the diagram's fixed NATIVE width (never scaled by `mapScale` — see
   `evaluate()`'s own use of it), matching the same `margin: auto` centering
   `CONTENT_WIDTH`'s own doc comment already describes for the row itself.
   `bottom: -MAP_LEGEND_GAP` (no `COLUMN_GAP_SAFETY` inset — this is a fixed
   page element, not a stale-frame-behind DOM measurement) matches the
   block's own 10px `margin-top` meeting the diagram's own 10px
   `margin-bottom`.

**Every element's horizontal span is now EXACT, including for `'top'`/
`'bottom'`.** The old model charged the map element the WHOLE block's
horizontal span for `'top'`/`'bottom'` — a documented conservative
fallback, since `.map-and-legend` uses `align-items: flex-start` for every
`pos-*` variant so the map's true footprint is always a subset of the
block's, making the block span a safe (if occasionally pessimistic)
stand-in. **That conservatism is exactly what let the mapOffsetX/Y
independence bug above bite**: a block whose own upward room was computed
against the WIDER (legend-driven) block span, rather than the map's own
narrower real footprint, could report LESS room than the map's own edges
actually allow. The map element's span is now `{ 0, mapW + besideExtra }`
(relative to the block's own left edge) for `'top'`/`'bottom'`, exactly what
`blockWidth` itself is already built from when the map is the wider of the
two — the two spans only ever differed when the legend renders wider than
the map, which is precisely the case the old whole-block fallback got
wrong. `'left'`/`'right'` already had exact per-element spans (since
`.map-and-legend.pos-left`/`pos-right`'s flex order pins down exactly where
the map and legend each start) and are unchanged. The full per-position
table, relative to the block's own left edge:

```
'right':  map { 0, mapW }                          legend { mapW+GAP, mapW+GAP+legendW }
'left':   legend { 0, legendW }                     map { legendW+GAP, legendW+GAP+mapW }
'top':    legend { alongOffset, alongOffset+along }  map { 0, mapW+besideExtra }
'bottom': map { 0, mapW+besideExtra }                legend { alongOffset, alongOffset+along }
```

(`GAP` = `MAP_LEGEND_GAP`; the per-position TOP OFFSETS are unchanged from
before — `'top'`: map `legendHeight + GAP`, legend `0`; `'bottom'`: map `0`,
legend `mapH + GAP`; `'left'`/`'right'`: map `0`, legend
`legendAlongOffset`, since a side legend's "along" axis IS vertical — see
`TokenLegendBox.tsx`'s `marginTop` vs. `marginLeft` use of the same prop.)
Because the map is the wider element in the overwhelming majority of real
missions, this exactness fix is rarely OBSERVABLE in `mapOffsetYMin` itself
(when the map is wider, `blockWidth` already equals the map's own exact
span, so the old and new spans coincide) — see
`missionLayout.test.ts`'s "exact per-element spans" describe block for a
constructed legend-wider-than-map case where it does diverge, and its own
comment on why the pre-existing "bug 2 regression"/"generalized per-element
upward-room model" describe blocks needed NO numeric edits despite this
change (their fixtures all happen to have the wider map).

**Known limitation, recorded honestly rather than silently worked around**:
the upward drag is bounded by the empty space directly above each element's
own EXACT span (see the per-position table above) — an element too wide to
clear a text column simply can't rise, by design (the physics of not being
able to overlap text, not a bug to fix). In particular, when the
required-tiles diagram is placed `'beside'` the map (see "Map/legend/
tile-diagram fitting" in `legend-sizing.md`), it widens the map ELEMENT's
own span enough that on an A4 page the block may no longer be able to clear
the left column's text at all — moving the diagram (it's freely draggable,
see "Per-mission manual overrides" below) or turning it off
(`diagramEnabled`, see "Diagram visibility" below) frees that room back up.
Verified live on the same mission: with the diagram `'beside'` the map, the
upward drag stalled at -2px; with the diagram moved out of the way, the
identical block rose -406px, the legend landing fully inside the emptied
column with the map itself unchanged and still attached.

**The `'above'` diagram placement now costs the upward drag almost
everything, and that is the correct physics rather than a regression to
undo.** `.tile-diagram` is centered (`margin: 10px auto`, print.css) within
the same content width `W` the solver sizes against, and `mapOffsetY` is a
`margin-top` on `.map-and-legend` ALONE — so the diagram does not travel
with the block. Before the obstacle model existed the block simply had no
way to know the diagram was there and would slide up UNDER it (a real,
previously-unmodeled overlap, not a feature). Now the diagram contributes
its own `BlockObstacle` at `bottom: -MAP_LEGEND_GAP`, so any block whose
span overlaps the centered diagram — which is most of them, both being
centered — can rise only ~10px, however empty the text columns above it
happen to be. The room is not gone, just gated behind moving the diagram
out of the way: dragging it frees it (`overrides.diagramPosition` switches
the placement to `'free'`, which drops the obstacle entirely), and so does
turning it off (`diagramEnabled`). Do NOT "fix" this by dropping the
obstacle — that restores the overlap.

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
`diagramPosition`, `mapPosition`, `mapOffsetX`, `mapOffsetY`,
`legendAlongOffset`, all optional; absent = auto. A `legendColumnGap?: 'off'` field used to live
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
`legendZones` (`MissionLayoutEditor.tsx`) only ever emits a drop zone for a
side in `tileDiagram.ts`'s `legalLegendSides(tiles)` — a side whose
edge-flush span is shorter than one tile (the Western "train car" case, see
`multi-game-tile-catalog.md`) offers no drop zone at all, so `pickZone`/
`nearestZone` can never snap the legend onto a side `resolveLegendPosition`
itself would never choose. `MissionPage` computes the legal set with a
`useMemo` right next to its existing `edgeSpansNative` one (both are pure
functions of `mission.map.tiles` alone) and threads it into
`useMissionLayoutEditor` as a new `legalSides` prop. If only one side ends
up legal, the along-slide still works exactly as always — the drop just
never has anywhere else to go.
The **diagram** move grip is unchanged: a free drag (no zones,
`BloodStainOverlay`-style delta drag) writing `layout.diagramPosition`
(page-relative top-left px, clamped on read against the page's own
printable MARGIN BOX — see "Map free placement" below — NOT raw
`PAGE_PX` any more), which wins over `diagramPlacement` and switches the
solver to placement `'free'` — the diagram leaves the flow (rendered as
an absolutely-positioned `.tile-diagram-free` child of `<Page>`, real
printed content, NOT `.no-print`) and the map auto-grows into the freed
space. The **map** move grip now works identically — see "Map free
placement" below.

## Map free placement

**The whole map(+legend) block can now be dragged fully free of
`.mission-map-section`'s flow, mirroring the required-tiles diagram's own
`diagramPosition` model exactly** — the user's own words: "when drag and
dropping the map and legend allow full free placement as with the tile
diagram." `overrides.mapPosition` (`types.ts`) is a page-relative
top-left px pair, same convention as `diagramPosition`; once set,
`LayoutResult.mapPlacement` becomes `'free'` (was always `'flow'`
before this existed) and `LayoutResult.mapPosition` holds the clamped
value. `MissionPage.tsx` branches on `mapPlacement`: `'flow'` renders
`.map-and-legend` inside `.mission-map-section` exactly as before
(`marginLeft`/`marginTop` from `mapOffsetX`/`mapOffsetY`); `'free'`
renders it inside a new `.map-and-legend-free` wrapper — a sibling of
`<main>`, absolutely positioned at `mapPosition`, real printed content
like `.tile-diagram-free` (NOT `.no-print`) — with `.map-and-legend`
itself carrying no extra margin there (`.map-and-legend-free
.map-and-legend { margin: 0; }`, print.css).

**A freely-placed block may overlap the mission text/columns freely — the
user's own explicit ask — but must stay inside the page's own printable
MARGIN BOX, which also keeps it clear of the side ribbon.** This is a
narrower constraint than "somewhere on the page": the user's clarifying
note was "it should only be constrained by the page margins and the
ribbon." `solveMissionLayout`'s `marginBox` (`{ left, top, right, bottom
}`, built from `LayoutInput.pageMargins` and `pageWidth`/`pageHeight`) is
what both `mapPosition` and `diagramPosition` clamp into now — `x ∈
[marginBox.left, marginBox.right − blockWidth]`, `y` likewise — NOT raw
`PAGE_PX`/`pageWidth`/`pageHeight`, and NOT `CONTENT_WIDTH`/the measured
`availableHeight` either (those are the auto/flow TEXT-COLUMN budget, a
different and unrelated concept — see the "auto-mode-only geometry"
paragraph below). `pageMargins` itself is per-campaign-edition data now,
not a hardcoded constant — see `side-strip-ribbon.md`'s own `pageMargins`
section for the full theme/CSS-variable wiring. Clamping happens on READ
(the same "overrides are desired values, clamped on read" philosophy
already stated above), so a position stored before this change (when
`diagramPosition` still clamped to raw `PAGE_PX`) is pulled inward
harmlessly on the very next render — no migration needed. `clamp()`'s own
`max < min` fallback (returns `min`) is what keeps a block genuinely
BIGGER than the margin box pinned to the box's own top-left rather than
producing an inverted range — see `missionLayout.test.ts`'s dedicated
test for that degenerate case.

**AUTO-MODE-ONLY GEOMETRY: `CONTENT_WIDTH`/the measured `availableHeight`,
and the entire `BlockFreeSpace`/`mapOffsetX`/`mapOffsetY`/`blockYMinAt`/
`resolveBlockOffset` model, govern ONLY the in-flow (auto) case.** Once
`overrides.mapPosition` is set, none of that machinery is consulted for
the block's POSITION any more — the margin box is the sole constraint.
Concretely: `mapOffsetX`/`mapOffsetY`/`mapOffsetXMax`/`mapOffsetYMax`/
`mapOffsetYMin`/`blockFreeSpace` are still computed, byte-identically,
whether or not the block is free (see `solveMissionLayout`'s own
`isFreeMap` comment) — this is deliberate, not an oversight: it's what
keeps the flow case rendering byte-identically when `mapPosition` is
absent (nothing above `isFreeMap` in the function ever reads it), and
it's what lets a mission fall straight back into a valid flow layout the
instant `mapPosition` is cleared (`ResetLayoutButton`, or a hand-edited
export) with no separate re-derivation step. `MissionPage` is the one
place that actually *acts* on `mapPlacement`, by choosing which of the
flow value (`mapOffsetX`/`Y`) or the free value (`mapPosition`) to
render from. The one thing free-ness DOES still affect is
`maxMapScale` (next paragraph).

**`maxMapScale` (the resize grip's ceiling) is solved against the margin
box's own width/height once free, instead of `.mission-map-section`'s
`W`/`H` budget** — so a freely-placed map can be grown to use the whole
page, not just the tiny section budget it detached from. This reuses the
exact same widened-budget machinery `upwardShift` already established
(see the "Manually resizing the map can now claim room a drag-up already
freed" section below): `evaluate`/`fitsAt`/`bestScaleFor` already took a
`budget` parameter for `upwardShift`'s sake; free placement adds a
`widthBudget` parameter alongside it (both default to `H`/`W`, so every
pre-existing call site — the ordinary auto-fit scan, the two-pass
escalation search — is unchanged) so the SAME fitting routine can also be
re-run against the margin box's own width/height. `isFreeMap` and
`upwardShift > 0` are mutually exclusive in practice (only one governs
`maxMapScale` at a time — `isFreeMap` takes priority, since a stale
`mapOffsetY` left over from before the block went free is not a
column-gap concept the free path should honor at all). **The AUTO
(no-override) `mapScale` is UNCHANGED by any of this** — `autoCeiling`
still always solves against the un-widened `H`/`W`, exactly like
`upwardShift`'s own existing "moving never changes the size, only the
ceiling" guarantee. This is why `handleMapMovePointerDown`
(`MissionLayoutEditor.tsx`) PINS `mapScale` the instant a drag begins,
when `overrides.mapScale` is not already set (same idiom as
`pinLegend`/`pinMap`) — without it, an un-overridden map's rendered size
could otherwise appear to jump the moment the block detaches into free
placement, since the size BUDGET a manual resize could subsequently claim
changes even though the auto value itself doesn't.

**`handleMapMovePointerDown` is now a free delta drag, not a bounded
in-flow one — mirroring `handleDiagramMovePointerDown` almost exactly,
including its hard-won gotcha.** The old version resolved `mapOffsetX`/
`mapOffsetY` jointly via `resolveBlockOffset` every frame, staying inside
`.mission-map-section`'s own leftover space (see "Dragging the whole
map(+legend) block UP" below, which still describes that FLOW-only
mechanism exactly as it always has — nothing about it changed). The new
version instead writes `overrides.mapPosition` directly, unclamped
locally (unlike the diagram's own redundant local clamp — the block's
`blockWidth`/`blockHeight` aren't trivially computable client-side the way
`diagramCols * TILE_DIAGRAM_CHIP_PX` is, so this handler leans entirely on
the solver's own read-time margin-box clamp instead, consistent with
"overrides are desired values, clamped on read"). Exactly like the
diagram, this handler does **NOT** call `target.setPointerCapture` and
attaches its `pointermove`/`pointerup` listeners to `window`, not the
drag target — the very first move flips `mapPlacement` to `'free'`, which
remounts `.map-and-legend` into the new `.map-and-legend-free` wrapper (a
different spot in the React tree), silently releasing any pointer capture
on the old, now-detached handle node and killing target-scoped listeners
on it. `window` listeners survive the remount because they were never
tied to the specific node. The move handle itself is now unconditional
(`mapMoveHandle` always renders, no longer gated on "is there leftover
flow space to move into") — since a free drag can always go somewhere new
on the page, unlike the old bounded drag, which had nothing useful to do
once the block already filled its in-flow budget.

**Known, accepted limitation: resizing a FREELY-placed map's corner-anchor
compensation is not implemented.** `handleMapResizePointerDown`'s anchor
logic (see "The map resizes from all four corners" below) still only ever
writes `mapOffsetX`/`mapOffsetY` — flow-only fields that `MissionPage`
doesn't apply once `mapPlacement === 'free'` (`.map-and-legend-free`'s own
`left`/`top` fully own the position instead). Resizing a freely-placed map
from a corner therefore still resizes correctly (`mapScale`/`maxMapScale`
are unaffected by placement), it just doesn't keep the OPPOSITE corner
visually anchored the way an in-flow resize does — every corner
effectively behaves like `br` (grows down-right from the block's own
fixed top-left) while free. Fixing this would mean teaching the resize
handler to write `mapPosition` deltas instead of `mapOffsetX`/`mapOffsetY`
once free, including re-deriving the same live-clamped-legend-along-offset
compensation that gesture already does — left undone here as out of this
change's scope; flagged honestly rather than silently shipping a
half-working anchor.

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

**Resizing the map holds the legend's ABSOLUTE position, compensating
`legendAlongOffset` for whichever grip moves the block's along-axis START
edge.** `legendAlongOffset` is applied by `TokenLegendBox` as a raw
`marginTop` (side legend) / `marginLeft` (top/bottom legend) — i.e. the
legend's rendered position is `blockStart + legendAlongOffset` on the along
axis. Without this fix, resizing the map from a grip that moves the block's
own along-axis start (`mapOffsetY` for a side legend, via the `tl`/`tr`
grips that grow up; `mapOffsetX` for a top/bottom legend, via the `tl`/`bl`
grips that grow left) drags the legend along with it, purely as a side
effect of which corner happened to be grabbed — the user's own report:
"the legend should stay stuck to where it is on the map" even when the map
is resized from a corner that moves the block's start edge. `handleMapResizePointerDown`
captures `startAlongOffset` (`layout.legendAlongOffset`) and `isSideLegend`
once at pointerdown, then — after computing the clamped `mapOffsetX`/
`mapOffsetY` each frame — derives `shift = isSideLegend ? startOffsetY -
mapOffsetY : startOffsetX - mapOffsetX` and, when `hasLegend && shift !==
0`, adds `legendAlongOffset: clamp(startAlongOffset + shift, ...)` to the
SAME throttled patch (never a separate write). Deriving `shift` from the
ACTUALLY APPLIED (already-clamped) offset, not the raw uncompensated
`deltaW`/`deltaH`, is what keeps the compensation correct even once the
resize hits `mapOffsetXMax`/`mapOffsetYMin`/`Max` mid-gesture, where the raw
delta and the applied delta diverge. `shift === 0` OMITS the key from the
patch entirely (not `undefined` — see the same idiom already used by
`handleLegendCornerResizePointerDown`'s non-compensating corner, below).
Worked examples, matching the user's own: a `right` legend resized from
`bl` anchors the map's TOP-RIGHT corner, so `mapOffsetY` never changes
(`growsUp` is false for `bl`) — `shift` is 0, and the legend correctly needs
no compensation. The same legend resized from `tr` instead anchors the
BOTTOM-LEFT corner, so `mapOffsetY` DECREASES by `deltaH` (`growsUp` is true
for `tr`) — the legend needs `+deltaH` added to `legendAlongOffset` to hold
its absolute position, exactly what `shift = startOffsetY - mapOffsetY`
(positive here) produces. The mirror-image logic holds for a top/bottom
legend's `mapOffsetX` via the `tl`/`bl` (grow left) vs. `tr`/`br` (don't)
grips.

**Resizing the LEGEND holds the map's scale AND position — the pin is now
two-directional.** The map-resize pin (`pinLegend`, above) only ever solved
half the "auto-resize while dragging" bug: resizing the legend still (a)
shrank an un-overridden auto `mapScale` to make room for the now-pinned
legend (since `evaluate()` sizes the map around whatever legend footprint
is currently in force), and (b) re-centred the map, since an unset
`overrides.mapOffsetX` defaults to `leftoverW / 2` and `leftoverW` changes
the instant the legend's width changes. `handleLegendCornerResizePointerDown`
now mirrors the `pinLegend` idiom in the other direction: `pinMap`, captured
once at pointerdown, spreads whichever of `mapScale`/`mapOffsetX`/
`mapOffsetY` DON'T already carry an override (a user who already
hand-positioned/sized the map keeps whatever they set — the same
never-override-an-existing-override rule `pinLegend` follows) into EVERY
throttled patch of the gesture, so the very first frame is already pinned.
Deliberately NOT added to `handleLegendMovePointerDown` (the along-slide) —
`legendAlongOffset` feeds no sizing decision at all, and a side-change drop
on release already deliberately resets `legendWidth`/`legendHeight`/
`legendAlongOffset`. The existing post-solve safety clamps (`mapScale =
clamp(overrides.mapScale, sMin, maxMapScale)`, `mapOffsetX` clamped to `[0,
leftoverW]` — see `solveMissionLayout`) are left exactly as they are: they
are the never-produce-an-overflowing-page net, and "don't resize the map
while dragging the legend" does not override the page having to stay
physically valid — a legend grown enormous enough to violate that will
still, as a last resort, perturb the pinned map rather than render off the
page.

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
override size** — this predates free (continuous) sizing (see
`legend-sizing.md`'s own rewrite of `resolveLegendGrid`) and is STILL
correct after it, for a narrower reason now: `resolveLegendGrid` used to
quantize any requested width/height to whole columns/rows, so a requested
size the grid couldn't honor at all had to shift the anchored far edge by
zero, not by the requested delta; now that width/height are the raw
requested px verbatim, the render and the request usually agree exactly,
but can still diverge whenever the request gets CLAMPED
(`legendMinWidth`/`legendMaxWidthBound`, `legendMinHeight`/
`legendMaxHeightBound` — most commonly the along axis pinned against the
map's own edge span). Re-measuring stays correct in both the (now rare)
clamped case and the (now common) exact one, and is cheaper than trying
to detect mid-drag which case a given frame is. Bug this fixes,
reproduced live BEFORE free sizing existed, back when every override was
grid-quantized: a `right` legend, 5 entries in 1 column (real rendered
height 316px), `legendAlongOffset` 120, dragged up 120px from `tr` — the
drag requested `legendHeight` 436 (in bounds, since the along cap had
escalated), but the grid still resolved to the same 1-column/5-row
layout, so the REAL rendered height never left 316px. The old
requested-size compensation computed `120 − (436 − 316) = 0`, sliding the
legend's whole box up 120px for growth that never happened (top 674→554,
bottom 990→870). The measured-delta compensation (`316 − 316 = 0`) fixed
that then and still covers the free-sizing-era clamped case the same way
now — `legendAlongOffset` correctly stays put either way. **Observed, not
a defect**: a `top`/`bottom` legend's corners often have almost no usable
width range to drag through — its width floor already sits at whatever
keeps its rows within the vertical room actually left beside the map, and
its ceiling is the map's own edge span (see the along-axis cap in
`legend-sizing.md`), and that window can be narrower than a single column
(78px, `H_LEGEND_ITEM`) — so dragging its corners legitimately changes
nothing in that case; it isn't a bug in the compensation logic above,
just a legend with no width left to give.

**A height drag no longer re-columns a side legend — the actual "no row
or column constraint" fix, see `legend-sizing.md`'s `resolveLegendGrid`
rewrite for the full mechanism (`colsH` dropped entirely).** Before, a
side legend's HEIGHT override could silently force MORE (narrower)
columns whenever the requested height implied more columns than the
width alone would pick — so dragging a legend shorter visibly reflowed
its icons into a different grid shape mid-drag, not just a smaller box.
Now a height-only drag changes ONLY how much blank space sits below the
already-decided grid (or, once the request drops below what that grid's
own content needs, floors up to exactly that content height — never
below it, and never by reflowing into more columns to get there). To
genuinely make a side legend render with fewer rows, the user now has to
widen it too (dragging a WIDTH change, which is the only thing that still
moves the column count) — dragging height alone can shrink the box no
further than its current column count's own content floor allows.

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

**The map now paints in front of EVERYTHING on the page — mission text,
the required-tiles diagram, blood stains/artwork, and its own legend —
the user's own explicit ask.** Two separate fixes, both in `print.css`,
because there were two separate places the map used to lose:

- INSIDE `.map-and-legend` itself, `.token-legend` is the LATER DOM
  sibling (`MapDiagramView` then `TokenLegendBox`, always, in
  `MissionPage.tsx`'s `mapAndLegendChildren`), so wherever the two
  actually overlap, the legend used to win by plain DOM order. `.map-diagram`
  (already `position: relative` for unrelated reasons - see its own
  comment in `print.css`) now also carries `z-index: 1`, explicitly beating
  `.token-legend`'s own `position: relative` + implicit `z-index: auto`.
- AT THE `.page` LEVEL, a freely-dragged map+legend block
  (`.map-and-legend-free`, "Map free placement" above) used to paint at
  `z-index: 1` — BELOW `.page main` (`z-index: 2`) — so a map dragged on
  top of the mission text actually printed BEHIND it, the concrete bug
  report this fix addresses. The full ladder, back to front:

  | selector | z-index |
  |---|---|
  | `.background-stain`, `.placed-artwork` | 1 |
  | `.tile-diagram-free` | 2 |
  | `.page main` | 3 (was 2) |
  | `.map-and-legend-free` | 4 (was 1) |

  `.map-and-legend-free` going to 4 is the actual fix — nothing on the
  page can out-rank it now. `.page main` going from 2 to 3 is what lets
  the IN-FLOW map (nested inside `main`, so it can never out-stack a
  sibling of `main` like `.tile-diagram-free` on its own, no matter what
  z-index `.map-diagram` itself carries) beat a freely-dragged tile
  diagram too.

  **Accepted, deliberate trade, recorded here rather than silently
  worked around: raising `.page main` above `.tile-diagram-free` also
  puts a freely-dragged required-tiles diagram BEHIND the mission text
  columns, where it used to paint in front of them.** The map winning
  is what was actually asked for, and the two outcomes can't both hold
  without portalling the in-flow map block out of `main` entirely (out of
  scope for this change - `.map-and-legend`'s own in-flow `z-index: 1`
  above is a much lower bar than this: it only has to beat the
  mission-text columns it's a DOM-order sibling of within `main`, not
  out-rank `main`'s own stacking context, which only the FREE wrapper
  needs to do). The single knob to revert just this one trade, if it ever
  turns out to matter more than the map-wins case: `.tile-diagram-free`'s
  own z-index, `2 → 4`, which restores the diagram-in-front-of-text
  behavior at the cost of the diagram covering the in-flow map again.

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

