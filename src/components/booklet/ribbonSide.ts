import type { Campaign, Mission } from '../../data/types';
import { missionExtraMaps } from '../../data/extraMaps';

/**
 * Alternating side ribbon (`Campaign.ribbonAlternate`, see side-strip-ribbon.md).
 *
 * Pages are counted in print order across the whole booklet (cover first when
 * enabled, then per mission: text page, own-page main map, one per extra map).
 * Page index 0 keeps the ribbon on its normal (right) side, the next page has it
 * on the left, and so on - like a printed book's recto/verso.
 */

/** True when the page at `pageIndex` (0-based, booklet order) carries its ribbon on the left. */
export function ribbonOnLeft(pageIndex: number, alternate: boolean | undefined): boolean {
  return !!alternate && pageIndex % 2 === 1;
}

type Margins = { top: number; right: number; bottom: number; left: number };

/** The theme's margin box for a page: left/right swapped when the ribbon is on the left. */
export function ribbonPageMargins(margins: Margins, onLeft: boolean): Margins {
  return onLeft ? { ...margins, left: margins.right, right: margins.left } : margins;
}

/** Number of booklet sheets one mission prints as. */
export function missionSheetCount(mission: Pick<Mission, 'extraMaps'>, mainMapOnOwnPage: boolean): number {
  return 1 + (mainMapOnOwnPage ? 1 : 0) + missionExtraMaps(mission).length;
}

/**
 * First page index of every mission, given which missions put their main map on
 * its own page (unknown = false). `coverEnabled` shifts everything by one.
 */
export function missionFirstPageIndexes(
  campaign: Pick<Campaign, 'missions'> & { coverPage?: { enabled?: boolean } },
  ownPageByMission: Record<string, boolean>,
): Record<string, number> {
  const result: Record<string, number> = {};
  let index = campaign.coverPage?.enabled ? 1 : 0;
  for (const mission of campaign.missions) {
    result[mission.id] = index;
    index += missionSheetCount(mission, !!ownPageByMission[mission.id]);
  }
  return result;
}
