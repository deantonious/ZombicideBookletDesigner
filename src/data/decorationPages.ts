/**
 * Page keys for blood stains / placed artwork (`BloodStain.page` /
 * `PlacedArtwork.page`). `undefined` = the mission's first page (so every save
 * made before per-page decorations existed is unchanged). See blood-stains.md.
 */
export const MAP_PAGE_KEY = 'map';

/** Continuation text page k (1-based, as MissionPage's `data-text-page`). */
export function textPageKey(k: number): string {
  return `text-${k}`;
}

/** An extra map's own page. */
export function extraPageKey(mapId: string): string {
  return `extra-${mapId}`;
}

/** Extra page k (0-based) of a mission (`Mission.arrangement.extra`; the key keeps its old "cards" name so saved decorations stay put). */
export function cardsPageKey(k: number): string {
  return `cards-${k}`;
}

/** The first page is the `undefined` key; this is its display name for lookups. */
export const FIRST_PAGE = '__first__';

/** Normalise an item's `page` into a comparable key (undefined -> FIRST_PAGE). */
export function pageKeyOf(page: string | undefined): string {
  return page ?? FIRST_PAGE;
}

/** The set of page keys that currently exist for a mission. */
export function existingDecorationPages(opts: {
  textPages: number;
  ownPage: boolean;
  extraMapIds: string[];
  /** Number of extra pages of the Mission layout (0 when none). */
  cardsPages?: number;
}): Set<string> {
  const keys = new Set<string>([FIRST_PAGE]);
  for (let k = 1; k < opts.textPages; k++) keys.add(textPageKey(k));
  if (opts.ownPage) keys.add(MAP_PAGE_KEY);
  for (const id of opts.extraMapIds) keys.add(extraPageKey(id));
  for (let k = 0; k < (opts.cardsPages ?? 0); k++) keys.add(cardsPageKey(k));
  return keys;
}

/**
 * Maps an item's stored page to the page it is actually drawn on: itself if
 * that page exists, else the first page (so items are never lost/invisible
 * when the layout changes). Returns FIRST_PAGE for the first page.
 */
export function resolveDecorationPage(page: string | undefined, existing: ReadonlySet<string>): string {
  const key = pageKeyOf(page);
  return existing.has(key) ? key : FIRST_PAGE;
}
