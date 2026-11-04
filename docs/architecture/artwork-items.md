# Artwork items (`ArtworkOverlay.tsx` / `ArtworkSelectionHandles.tsx` / `ArtworkPicker.tsx`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

Deliberately mirrors the blood-stain pattern in `blood-stains.md` rather than sharing a
generic component with it — same click-to-add / drag / rotate-handle /
resize-handle mechanics, same `translate(-50%, -50%) rotate(...)` centering
on `offsetX/offsetY`. The one structural difference: `PlacedArtwork`
renders an `<img>` with its own aspect ratio instead of a square glyph, so
`ArtworkSelectionHandles`'s bounding box can't just reuse `size` for both
dimensions like `StainSelectionHandles` does. `ArtworkOverlay` reports the
image's natural aspect ratio up to `MissionPage` via `onLoad` (into a
per-`MissionPage` local `artworkAspects` map keyed by artwork id, since
it's purely a rendering concern for whichever page owns that artwork) once
the browser has actually decoded it; the handles box's height is
`size / aspectRatio`, defaulting to `1` (square) for the one render before
that first `onLoad` fires.

The store has a single `addMode: 'stain' | 'artwork' | null` (not two
independent booleans) so turning one add mode on always turns the other
off. `selectStain`/`selectArtwork` each clear the other's selection, so
`DecorationSections.tsx`'s single shared Delete-key effect (`useDecorationKeys`) only ever has one
candidate to act on regardless of which page it came from.

**Custom-uploaded artwork is a campaign-wide library, not per-mission or
per-toolbar-instance.** `Campaign.customArtworks: CustomArtwork[]` (added
after the initial release - same undefined-at-runtime caveat as
`docType`/`coverPage`) holds `{ id, source }` entries, managed via the
store's `addCustomArtwork`/`removeCustomArtwork`. `ArtworkPicker` (now inside the sidebar's Artwork section, full-width auto-fill grid, capped to 300px then scrolls) renders
these alongside the built-in `public/images/items` thumbnails
(`ITEM_NAMES`/`itemImageUrl` in `assetManifest.ts`), each with its own
small remove ("×") button - removing one only deletes it from the library,
it doesn't touch any `PlacedArtwork` instance already placed on a page
using that image (those keep their own `source` data URL independently).
Uploading (`readFileAsDataUrl` in `src/utils/`, shared with `CoverPageForm` -
no backend) adds a new library entry and routes it through the same
`handleArtworkSourceChange` (in `ArtworkSection`) a picker click uses (arms `addMode`, or retypes
the selected artwork if one's selected - see the Add-mode note in `floating-toolbars.md`), so
an upload behaves exactly like clicking its own thumbnail immediately
after it appears.

**Per-page.** `PlacedArtwork.page` works exactly like `BloodStain.page`
(undefined = first page; `'text-<k>'`, `'map'`, `'extra-<id>'`; unknown pages
fall back to the first page via `resolveDecorationPage`) - see "Per-page
decorations" in `blood-stains.md`. `artworkAspects` now lives in
`PageDecorations` (one per rendered page) rather than `MissionPage`. `removeMap`
drops artwork placed on that extra map's page. Randomize does not touch artwork.
