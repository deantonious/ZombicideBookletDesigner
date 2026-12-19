# Booklet page layout (`.mission-page-row` in `editor.css`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

Every page (cover or mission) is wrapped in its own `.mission-page-row`,
centered via `width: fit-content; margin: 0 auto`. `.page` is that row's
only child - the floating Blood Stains/Artwork toolbars (see `floating-toolbars.md`)
are rendered once elsewhere in the DOM entirely, not as a sibling of any
particular `.page`, so this centering is now simple: every row's
fit-content width is always just `.page`'s own width, and centering it
always centers the page identically for the cover page and every mission
page alike.


A mission whose map has its own page contributes TWO consecutive
`.mission-page-row`s (the second marked `data-map-page`, same
`data-mission-id`), each centered identically; page 2 has the same side strip
and a `.map-page-header` title row. See `legend-sizing.md`.

A mission with extra maps contributes one further `.mission-page-row` per extra map (`data-map-page`, `data-map-id`, same `data-mission-id`), after the main/map pages. See `extra-maps.md`.

A mission whose text does not fit one page contributes further `.mission-page-row`s right after the first one, one per
continuation text page (`data-text-page="k"`, same `data-mission-id`), before the own-page map and the extra maps; see "Text
flow across columns and pages" in `print.md`.

The ribbon side comes from `Campaign.ribbonSide` (`'right'` default, `'left'`, or `'alternate'`, counted across the whole booklet
in print order including continuation pages); see "Ribbon side" in `side-strip-ribbon.md`. Map-only sheets (`.map-page-header`)
carry no mission title: only a map-label caption when the mission has several maps. Continuation TEXT pages do carry a caption
row (`.map-page-header.text-cont-header`: "MISSION NAME (continued)", 28px, `CONT_HEADER_HEIGHT`).

On narrow viewports, `.booklet-pages` scales down with CSS `zoom: var(--preview-scale, 1)` (`usePreviewScale.ts`) so pages fit inside `.app-main` without horizontal scrolling, and resets to `zoom: 1 !important` in `@media print`; see `mobile-layout.md`.
