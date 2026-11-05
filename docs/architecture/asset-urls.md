# Static asset URLs / subpath deployment

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

`vite.config.ts` sets `base: './'` specifically so the same `dist/` build
works whether deployed at a domain root or several directories deep (e.g.
`https://example.com/zombicide/`) without rebuilding - see README's
deploy section. This has a real, non-obvious split depending on *how* an
asset is referenced:

- **CSS `url(/images/...)` / `url(/fonts/...)`** (`fonts.css`, `print.css`'s
  page background/side-strip images) - these look like root-absolute paths
  but Vite's CSS pipeline actually resolves them against the `public/`
  directory and rewrites them to be relative to the final bundled CSS file
  (confirmed in a production build: source `url(/fonts/Crackhouse.ttf)`
  became `url(../fonts/Crackhouse.ttf)` in `dist/assets/*.css`) - these
  work correctly under any `base` with zero extra effort.
- **A literal path string in TS/TSX** (e.g. `'/images/foo.png'` used
  directly as a prop or object field) is **not** touched by Vite at all -
  it's just a string, indistinguishable at build time from any other
  string. This is a real bug that shipped once: the old `exampleCampaign.ts` set
  the sample cover's `illustrationDataUrl` to the literal
  `'/images/default_cover.png'`, which resolves in the browser as
  `https://<domain>/images/default_cover.png` - correct only when the app
  happens to be deployed at the domain root, and broken (404) under any
  subpath deployment (e.g. `.../zombicide/`), because a root-absolute
  path is by definition domain-root-relative, not deploy-path-relative.
  Fixed by routing it through `assetUrl()` (`data/assetManifest.ts`)
  instead, same as every other JS-referenced image
  (`tileImageUrl`/`tokenImageUrl`/`itemImageUrl` already did this
  correctly) - `assetUrl()` prepends `import.meta.env.BASE_URL` (Vite
  replaces this with the configured `base`, `'./'`), producing a
  `./images/...`-relative path the browser resolves against the current
  page URL correctly regardless of deployment depth.
- **Rule of thumb**: any new hardcoded `public/`-asset reference written
  directly in TS/TSX (not inside a `.css` file) must go through
  `assetUrl()` - grep for stray `'/images/` or `'/fonts/'` literals if
  something 404s only when deployed under a subpath but works in local dev
  (dev always serves from root, so this class of bug is invisible until an
  actual subpath deployment).
- **Exception: `assetUrl()` alone is NOT enough when the value is going
  into a CSS `url(...)`, e.g. a value handed to the browser via a CSS
  custom property or inline `style`, rather than an `<img src>`/JS fetch.**
  A relative `url()` delivered through a custom property is resolved by the
  browser against the *consuming stylesheet's* URL (`dist/assets/*.css`),
  not the document - so `assetUrl()`'s document-relative `./images/...`
  lands one directory too deep (`dist/assets/images/...`) and 404s, in
  *every* production build, root deploys included, not just subpath ones
  (unlike the plain-string bug above, which only breaks under a subpath).
  This was a real bug: `editionThemeCssVars()` (`data/editionThemes.ts`)
  built `--theme-page-background-image`/`--theme-side-strip-image`/
  `--theme-cover-warning-image` from bare `assetUrl()` results, so the
  theme's page background texture, side-strip ribbon, and cover warning
  stripe all silently 404'd in production. Fixed with a local
  `cssAssetUrl()` helper that further resolves `assetUrl()`'s result
  against `document.baseURI` (`new URL(assetUrl(path), document.baseURI)`),
  producing a full, stylesheet-independent URL. Contrast with
  `print.css`'s own `var(--theme-*, url(/images/...))` fallbacks, which
  Vite's CSS pipeline already rewrites stylesheet-relative at build time
  (see the bullet above) and are correct as-is - only the JS-built values
  needed this fix.

- `tileImageUrl(name, mode?)` now picks between `images/tiles/<n>.png`, `images/tiles-vivid/<n>.webp` and `images/tiles-faded/<n>.webp` by the
  "Tile colours" setting, still via `assetUrl()`; see `multi-game-tile-catalog.md` ("Tile colour variants").
