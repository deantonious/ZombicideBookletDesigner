import type { Campaign, Mission, RibbonSide } from '../../data/types';
import { missionExtraMaps } from '../../data/extraMaps';

/**
 * Side ribbon placement (`Campaign.ribbonSide`, see side-strip-ribbon.md).
 *
 * - 'right' (default): every sheet has its ribbon on the right.
 * - 'left': every sheet has it on the left (margins mirrored).
 * - 'alternate': pages are counted in print order across the whole booklet
 *   (cover first when enabled, then per mission: text page(s), own-page main
 *   map, the extra page(s) of the Mission layout, one per extra map). Page index 0 keeps the right side, the next page
 *   has it on the left, and so on - like a printed book's recto/verso.
 */

export const RIBBON_SIDES: readonly RibbonSide[] = ['alternate', 'right', 'left'];

/**
 * The effective ribbon side of a campaign. `ribbonSide` wins; otherwise the
 * legacy boolean `ribbonAlternate` (true -> 'alternate'); otherwise 'right'.
 * Tolerates any junk value in an imported/autosaved campaign.
 */
export function resolveRibbonSide(campaign: { ribbonSide?: unknown; ribbonAlternate?: unknown }): RibbonSide {
  const side = campaign.ribbonSide;
  if (side === 'alternate' || side === 'right' || side === 'left') return side;
  return campaign.ribbonAlternate === true ? 'alternate' : 'right';
}

/**
 * Load/import migration: returns the campaign with `ribbonSide` filled in from
 * the legacy `ribbonAlternate` boolean when it is missing (the old field is left
 * untouched so older app versions still read it). Returns the same object when
 * nothing needs to change.
 */
export function migrateRibbonSide<T extends { ribbonSide?: unknown; ribbonAlternate?: unknown }>(campaign: T): T {
  const side = resolveRibbonSide(campaign);
  return campaign.ribbonSide === side ? campaign : { ...campaign, ribbonSide: side };
}

/** True when the page at `pageIndex` (0-based, booklet order) carries its ribbon on the left. */
export function ribbonOnLeft(pageIndex: number, side: RibbonSide | undefined): boolean {
  if (side === 'left') return true;
  if (side === 'alternate') return pageIndex % 2 === 1;
  return false;
}

type Margins = { top: number; right: number; bottom: number; left: number };

/** The theme's margin box for a page: left/right swapped when the ribbon is on the left. */
export function ribbonPageMargins(margins: Margins, onLeft: boolean): Margins {
  return onLeft ? { ...margins, left: margins.right, right: margins.left } : margins;
}

/**
 * Number of booklet sheets one mission prints as: its text page(s) (more than
 * one when the text flows onto continuation pages, see textFlow.ts), the
 * own-page main map if any, the extra page(s) of the Mission layout
 * (`appendixPages`, printed before the extra maps) and one per extra map. Only the COUNT matters here.
 */
export function missionSheetCount(
  mission: Pick<Mission, 'extraMaps'>,
  mainMapOnOwnPage: boolean,
  textPages = 1,
  appendixPages = 0,
): number {
  return (
    Math.max(1, textPages) + (mainMapOnOwnPage ? 1 : 0) + missionExtraMaps(mission).length + Math.max(0, appendixPages)
  );
}

/**
 * First page index of every mission, given which missions put their main map on
 * its own page (unknown = false) and how many text pages each prints as (unknown
 * = 1). An enabled cover shifts everything by one.
 */
export function missionFirstPageIndexes(
  campaign: Pick<Campaign, 'missions'> & { coverPage?: { enabled?: boolean } },
  ownPageByMission: Record<string, boolean>,
  textPagesByMission: Record<string, number> = {},
  appendixPagesByMission: Record<string, number> = {},
): Record<string, number> {
  const result: Record<string, number> = {};
  let index = campaign.coverPage?.enabled ? 1 : 0;
  for (const mission of campaign.missions) {
    result[mission.id] = index;
    index += missionSheetCount(mission, !!ownPageByMission[mission.id], textPagesByMission[mission.id] ?? 1, appendixPagesByMission[mission.id] ?? 0);
  }
  return result;
}

/**
 * Printed page number (1-based, cover counts as page 1 when enabled) of
 * every sheet of every mission, in booklet order. Pure mirror of the index
 * math MissionPage uses for the ribbon side (firstPageIndex + k, ...).
 */
export function bookletPageNumbers(
  campaign: Pick<Campaign, 'missions'> & { coverPage?: { enabled?: boolean } },
  ownPageByMission: Record<string, boolean>,
  textPagesByMission: Record<string, number> = {},
  appendixPagesByMission: Record<string, number> = {},
): Record<string, number[]> {
  const first = missionFirstPageIndexes(campaign, ownPageByMission, textPagesByMission, appendixPagesByMission);
  const result: Record<string, number[]> = {};
  for (const mission of campaign.missions) {
    const count = missionSheetCount(mission, !!ownPageByMission[mission.id], textPagesByMission[mission.id] ?? 1, appendixPagesByMission[mission.id] ?? 0);
    result[mission.id] = Array.from({ length: count }, (_, i) => first[mission.id] + i + 1);
  }
  return result;
}
