# Empty-map placeholder (`MapDiagramView.tsx`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

A mission with no tiles/tokens yet (`getTileBounds` returns `null` and
`map.tokens.length === 0`) doesn't render nothing — `MapDiagramView` renders
a small click-to-open-map-editor button (`.map-diagram-placeholder`, styled
as a black-bordered, `#ffcb05` "Zombicide yellow" comic-sticker button, same
box-shadow/hover-lift language as the sidebar's `.btn`) instead of the usual
tile/token canvas. The outer `.map-diagram-scale` wrapper still reserves the
*full* solver-sized single-cell footprint `getMapPixelSize` returns for an
empty map (so `solveMissionLayout`'s layout budget — and the page — don't
jump when a real map is later added), but a `.map-diagram-scale-empty`
modifier centers a small fixed-size button inside that reserved area rather
than stretching the placeholder to fill it.

**The click handler, `cursor: pointer`, and the `pointer-events: auto`
opt-in all live on the button itself, not the large outer wrapper.** This
was a real bug during development: an earlier version put `onClick` and the
`clickable` class on the outer `.map-diagram` div (matching how a *real*
map's whole canvas is clickable), which made the pointer cursor - and the
click target - cover the entire reserved layout footprint, so hovering
empty space far from the visible button still showed a pointer and could
still open the map editor. Scoping both to `.map-diagram-placeholder`
fixed the cursor, but also surfaced the `<main>` `pointer-events: none`
gotcha (see `blood-stains.md`) from a new angle: unlike a real
map, this button no longer sits inside anything carrying the `.clickable`
class, so `.page main .map-diagram-placeholder` needs its own explicit
`pointer-events: auto` rule alongside `.map-diagram.clickable`'s — without
it the button doesn't just look unclickable, it silently *is* unclickable.

