---
name: add-item-artwork
description: "Use when the user wants to add new item/weapon/equipment illustrations as placeable artwork in this Zombicide Campaign Builder webapp — e.g. dropping new PNGs into the project and wiring them into the Artwork picker. Covers where files go, how they're registered, and the asset-url gotcha."
---

# Add item artwork

Registers new built-in illustrations (as opposed to a user's own uploaded
custom artwork, which is a separate runtime-only path — see
`docs/architecture/artwork-items.md`) so they show up in `ArtworkPicker`
alongside the existing items.

## 1. Place the image files

Copy each PNG into `public/images/items/`. Use `snake_case` filenames
matching how they'll be referenced in code (no spaces, no extension in the
registered name — the `.png` is appended by `itemImageUrl()`).

If a name collides with an existing item that already has different art
(this has happened before — e.g. `chainsaw`/`crowbar`), suffix the new one
(`_2`, `_3`, ...) rather than overwriting; leave a one-line comment in
`assetManifest.ts` explaining the collision, matching the existing
`chainsaw_2`/`crowbar_2` precedent.

## 2. Register in `assetManifest.ts`

Add each new filename (without `.png`) as a string to the `ITEM_NAMES`
array in `src/data/assetManifest.ts`. Do **not** add a new per-item helper —
`itemImageUrl(itemName)` already derives the path for every entry via
`assetUrl(\`images/items/${itemName}.png\`)`.

Do not hardcode a literal `/images/items/...` path anywhere else in
TS/TSX — see `docs/architecture/asset-urls.md`: a literal root-absolute
string bypasses `assetUrl()` and 404s under a subpath deployment even
though it works fine in local dev. `itemImageUrl()` is the only sanctioned
way to reference these.

## 3. Verify pickup

`ArtworkPicker` renders `ITEM_NAMES` automatically — no separate wiring
needed. Confirm with `browser-verify`: load the app, open the Artwork
picker, and check the new thumbnails render (broken image = filename typo
or wrong extension case — Windows filesystems are case-insensitive but the
built `dist/` deploy target may not be).

## 4. Close out

New art is a user-visible feature — follow `ship-feature` for the version
bump / changelog entry (name the additions plainly, e.g. "Added N new
placeable item illustrations to the Artwork picker") / doc update
(`docs/architecture/artwork-items.md` only needs updating if the
*mechanism* changed, not for each batch of new images) / build / commit.
