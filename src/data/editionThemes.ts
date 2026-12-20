import type { CSSProperties } from 'react';
import { assetUrl } from './assetManifest';

// Abstracts the visual design of the printed booklet (page background, side
// ribbon, cover art, fonts, a few accent colors) away from any one specific
// Zombicide game line, so a future game line can be added as a new theme
// entry here without touching print.css/CoverPage.tsx/SideStrip.tsx at all -
// see the "Editions/themes" section this file introduces. Everything NOT
// listed here (app/editor chrome in editor.css, difficulty colors, the
// blood-stain glyph font, the legend's Overpass font) is deliberately left
// alone: those read as universal app UI or gameplay-meaning colors rather
// than "which box this campaign's rules come from," and are shared by every
// theme.
//
// `Campaign.edition` stores one of these themes' `id` (see types.ts) - it
// used to be a free-text string the user typed directly into a "Game
// Edition" field, which also doubled as the literal display text shown on
// the side ribbon and in the mission page's "Materials needed: ..." line.
// Both of those display sites now resolve their text from the matched
// theme's own `labelKey` instead (see BookletPreview, which is the only
// place `getEditionTheme` needs to be called) - this is a deliberate
// behavior change from free text to a fixed, known set of names, matching
// the Campaign Settings field becoming a `<select>`. A campaign
// autosaved/imported before this existed has a display string like
// "Zombicide: 2nd Edition" in this field, not a known theme id -
// `getEditionTheme`'s fallback to the default theme below handles that
// (today, "unknown id" and "the old free-text default" resolve to the exact
// same theme anyway, so nothing visibly changes for existing campaigns).
export interface EditionTheme {
  id: string;
  // i18n key for this edition's display name - reuses the same
  // `games.<id>.label` keys the map editor's TilePicker game tabs already
  // define (see TilePicker.tsx's GAME_TABS) rather than inventing a
  // parallel set of near-duplicate locale strings for the same real-world
  // game line.
  labelKey: string;
  fonts: {
    // Interstate - the page's own base body font (`.page main`) plus every
    // heading/tile-diagram-chip that re-specifies it at a different
    // weight/style.
    primary: string;
    // GorriSans - the mission description paragraph only.
    description: string;
    // Crackhouse - the cover page's big title only.
    title: string;
  };
  colors: {
    heading: string; // .page h1 (mission name)
    accent: string; // .page h2::before bullet dash + the ribbon's splat bullet
    descriptionBorder: string; // .mission-description's left border accent
  };
  images: {
    // public/-relative paths (see assetUrl) - CSS background-image layers,
    // in the same order as pageBackgroundPosition's matching layers.
    pageBackground: string[];
    pageBackgroundPosition: string;
    sideStrip: string;
    coverWarningStripe: string;
  };
  // Exact `fill:<value>` colour strings inside `images.sideStrip` and
  // `images.coverWarningStripe` replaced when `Campaign.ribbonColor` is set.
  // Each value must appear exactly once in its SVG (guarded by recolorSvg.test.ts).
  ribbonSourceFills: {
    sideStrip: string;
    coverWarningStripe: string;
  };
  // The page's own printable margin box, in CSS px - matches `.page main`'s
  // padding (top/right/bottom/left, in that order) exactly, and is the ONE
  // source of truth for it: `editionThemeCssVars` below emits these as
  // `--theme-page-margin-*` custom properties, which `.page main` consumes
  // (print.css) with today's literal values as the CSS fallback, and
  // `MissionPage.tsx` reads via `getEditionTheme(campaignGame).pageMargins`
  // to feed `missionLayout.ts`'s `LayoutInput.pageMargins` - the SAME
  // numbers the CSS renders with, not a second hand-copied constant that
  // could drift from it. `right` (90px today) is specifically the side
  // ribbon's own clearance - see side-strip-ribbon.md - so a future theme
  // with a differently-sized ribbon graphic can widen/narrow it here
  // without touching print.css or missionLayout.ts at all. This is also
  // the sole constraint on a freely-dragged map(+legend) block or
  // required-tiles diagram (see missionLayout.ts's `marginBox`,
  // `LayoutResult.mapPosition`/`diagramPosition`): a free block may overlap
  // the mission text/columns freely, but must never overlap the ribbon or
  // the page's own physical margins. Every existing theme is seeded with
  // the original 120/90/40/60 (top later reduced to 70) so introducing this field
  // changes nothing visually on its own.
  pageMargins: { top: number; right: number; bottom: number; left: number };
}

export const EDITION_THEMES: Record<string, EditionTheme> = {
  zombicide2e: {
    id: 'zombicide2e',
    labelKey: 'games.zombicide2e.label',
    fonts: {
      primary: 'Interstate, Arial, Helvetica, sans-serif',
      description: 'GorriSans',
      title: 'Crackhouse',
    },
    colors: {
      heading: '#77787B',
      accent: '#CD3E20',
      descriptionBorder: '#be1e2d',
    },
    images: {
      pageBackground: ['images/bio.svg', 'images/dust_page.jpg'],
      pageBackgroundPosition: 'top -100px left -150px, center center',
      sideStrip: 'images/side_strip.svg',
      coverWarningStripe: 'images/cover_warning_strip.svg',
    },
    ribbonSourceFills: {
      sideStrip: 'rgb(255,194,13)',
      coverWarningStripe: 'rgb(255,205,1)',
    },
    // `.page main { padding: 70px 90px 40px 60px; }` (top was 120 until v1.20:
    // reduced so the mission title starts 80px from the page edge, 70 + the
    // 10px column padding)
    // (print.css) - see pageMargins' own doc comment above.
    pageMargins: { top: 70, right: 90, bottom: 40, left: 60 },
  },
};

export const DEFAULT_EDITION_THEME_ID = 'zombicide2e';

export function getEditionTheme(id: string | undefined): EditionTheme {
  return (id && EDITION_THEMES[id]) || EDITION_THEMES[DEFAULT_EDITION_THEME_ID];
}

// CSS custom properties consumed by print.css, each with a fallback to the
// exact same literal print.css hardcoded before this theme system existed -
// see print.css's own var(--theme-*, <literal>) call sites.
//
// The three `url(...)` values below can NOT just route through `assetUrl()`
// the way every other JS-referenced asset in the app does. `assetUrl()`
// returns a document-relative path (`./images/...`, since `vite.config.ts`
// sets `base: './'`), which is correct for an `<img src>` or a plain CSS
// `background-image: url(...)` written directly in a .css file (Vite's CSS
// pipeline rewrites those to be stylesheet-relative at build time - see
// CLAUDE.md's "Static asset URLs / subpath deployment" section). But these
// values are handed to React as inline `style` (CSS custom properties), and
// a relative `url()` delivered through a custom property is resolved by the
// browser against the *consuming stylesheet's* URL (`dist/assets/*.css`),
// not the document - so `./images/...` lands one directory too deep
// (`dist/assets/images/...`) and 404s, in every production build (root
// deploys too, not just subpath ones). `cssAssetUrl` fixes this by
// absolutizing the `assetUrl()` result against `document.baseURI`, so the
// value is a full URL independent of whichever stylesheet ends up resolving
// it.
export function cssAssetUrl(path: string): string {
  return new URL(assetUrl(path), document.baseURI).href;
}

export function editionThemeCssVars(theme: EditionTheme): CSSProperties {
  return {
    '--theme-font-primary': theme.fonts.primary,
    '--theme-font-description': theme.fonts.description,
    '--theme-font-title': theme.fonts.title,
    '--theme-color-heading': theme.colors.heading,
    '--theme-color-accent': theme.colors.accent,
    '--theme-color-description-border': theme.colors.descriptionBorder,
    '--theme-page-background-image': theme.images.pageBackground.map((p) => `url(${cssAssetUrl(p)})`).join(', '),
    '--theme-page-background-position': theme.images.pageBackgroundPosition,
    '--theme-side-strip-image': `url(${cssAssetUrl(theme.images.sideStrip)})`,
    '--theme-cover-warning-image': `url(${cssAssetUrl(theme.images.coverWarningStripe)})`,
    '--theme-page-margin-top': `${theme.pageMargins.top}px`,
    '--theme-page-margin-right': `${theme.pageMargins.right}px`,
    '--theme-page-margin-bottom': `${theme.pageMargins.bottom}px`,
    '--theme-page-margin-left': `${theme.pageMargins.left}px`,
  } as CSSProperties;
}
