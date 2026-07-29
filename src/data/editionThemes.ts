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
  },
};

export const DEFAULT_EDITION_THEME_ID = 'zombicide2e';

export function getEditionTheme(id: string | undefined): EditionTheme {
  return (id && EDITION_THEMES[id]) || EDITION_THEMES[DEFAULT_EDITION_THEME_ID];
}

// CSS custom properties consumed by print.css, each with a fallback to the
// exact same literal print.css hardcoded before this theme system existed -
// see print.css's own var(--theme-*, <literal>) call sites. Building the
// background-image values here (rather than leaving them to CSS) is what
// lets a theme reference plain public/-relative paths like every other
// asset in the app instead of hand-writing `url(...)` around a root-
// absolute path directly in this TS file, which would 404 under a subpath
// deployment - see CLAUDE.md's "Static asset URLs / subpath deployment"
// section.
export function editionThemeCssVars(theme: EditionTheme): CSSProperties {
  return {
    '--theme-font-primary': theme.fonts.primary,
    '--theme-font-description': theme.fonts.description,
    '--theme-font-title': theme.fonts.title,
    '--theme-color-heading': theme.colors.heading,
    '--theme-color-accent': theme.colors.accent,
    '--theme-color-description-border': theme.colors.descriptionBorder,
    '--theme-page-background-image': theme.images.pageBackground.map((p) => `url(${assetUrl(p)})`).join(', '),
    '--theme-page-background-position': theme.images.pageBackgroundPosition,
    '--theme-side-strip-image': `url(${assetUrl(theme.images.sideStrip)})`,
    '--theme-cover-warning-image': `url(${assetUrl(theme.images.coverWarningStripe)})`,
  } as CSSProperties;
}
