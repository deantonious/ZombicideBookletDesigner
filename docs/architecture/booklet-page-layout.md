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

With `Campaign.ribbonAlternate` the ribbon (and the wide margin) alternates sides per sheet, counted across the whole booklet
in print order; see "Alternating ribbon" in `side-strip-ribbon.md`. Map-only sheets (`.map-page-header`) carry no mission
title any more: only a map-label caption when the mission has several maps.
