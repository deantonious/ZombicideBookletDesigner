import { describe, expect, it } from 'vitest';
import { missionFirstPageIndexes, missionSheetCount, ribbonOnLeft, ribbonPageMargins } from './ribbonSide';
import { OWN_PAGE_HEADER_HEIGHT, PAGE_PX, decideMapOwnPage, ownPageHeaderHeight, solveMissionLayout, contentWidthFor, type LayoutInput } from './missionLayout';
import { getEditionTheme } from '../../data/editionThemes';
import { getMapEdgeSpans } from '../map/tileDiagram';
import { createMission } from '../../data/factories';
import type { ExtraMap } from '../../data/types';

const tiles = [{ id: 'a', tileName: 'T1', gridX: 0, gridY: 0, rotation: 0 as const }];
const margins = getEditionTheme('zombicide2e').pageMargins;
const extra = (id: string): ExtraMap => ({ id, label: '', map: { tiles: [], tokens: [] } });

describe('ribbonOnLeft', () => {
  it('is always right when the setting is off', () => {
    for (let i = 0; i < 6; i++) expect(ribbonOnLeft(i, false)).toBe(false);
    expect(ribbonOnLeft(1, undefined)).toBe(false);
  });
  it('keeps page 1 on the right and alternates', () => {
    expect([0, 1, 2, 3, 4].map((i) => ribbonOnLeft(i, true))).toEqual([false, true, false, true, false]);
  });
});

describe('missionFirstPageIndexes', () => {
  const a = createMission();
  const b = { ...createMission(), extraMaps: [extra('x'), extra('y')] };
  const c = createMission();
  it('counts own-page maps and extra maps in booklet order', () => {
    const idx = missionFirstPageIndexes({ missions: [a, b, c] }, { [a.id]: true, [b.id]: false });
    expect(idx[a.id]).toBe(0);
    expect(idx[b.id]).toBe(2); // a: text + map page
    expect(idx[c.id]).toBe(5); // b: text + 2 extras
  });
  it('shifts everything by one when the cover is enabled', () => {
    const idx = missionFirstPageIndexes({ missions: [a, c], coverPage: { enabled: true } }, {});
    expect(idx[a.id]).toBe(1);
    expect(idx[c.id]).toBe(2);
    expect(missionSheetCount(b, true)).toBe(4);
  });
});

describe('mirrored margins', () => {
  it('swaps left/right only when the ribbon is on the left', () => {
    expect(ribbonPageMargins(margins, false)).toBe(margins);
    const m = ribbonPageMargins(margins, true);
    expect(m).toEqual({ top: margins.top, bottom: margins.bottom, left: margins.right, right: margins.left });
  });
  it('keeps the content width and mirrors the free-placement clamp box', () => {
    const m = ribbonPageMargins(margins, true);
    expect(contentWidthFor('A4', m)).toBe(contentWidthFor('A4', margins));
    const input: LayoutInput = {
      contentWidth: contentWidthFor('A4', m),
      availableHeight: 600,
      pageWidth: PAGE_PX.A4.width,
      pageHeight: PAGE_PX.A4.height,
      pageMargins: m,
      mapNativeWidth: 256,
      mapNativeHeight: 256,
      legendEntryCount: 0,
      legendPosition: 'right',
      diagramCols: 0,
      diagramRows: 0,
      inlineRectNative: null,
      columnGapLeft: null,
      columnGapRight: null,
      edgeSpansNative: getMapEdgeSpans(tiles),
      columnTextRightOfLeft: null,
      columnTextLeftOfRight: null,
      measuredLegendAlong: null,
      overrides: { mapScale: 1, mapPosition: { x: -9999, y: 200 } },
    };
    const left = solveMissionLayout(input);
    expect(left.mapPosition!.x).toBe(m.left); // wide margin on the left now
    const right = solveMissionLayout({ ...input, pageMargins: margins });
    expect(right.mapPosition!.x).toBe(margins.left);
    expect(m.left).toBeGreaterThan(margins.left);
  });
});

describe('own-page header budget', () => {
  it('is 0 without a caption and OWN_PAGE_HEADER_HEIGHT with one', () => {
    expect(ownPageHeaderHeight(false)).toBe(0);
    expect(ownPageHeaderHeight(true)).toBe(OWN_PAGE_HEADER_HEIGHT);
  });
  it('decideMapOwnPage reclaims the header height when no caption is shown', () => {
    const input = { ...({} as LayoutInput), pageHeight: 1000, pageMargins: margins } as LayoutInput;
    const base = (c: boolean) => {
      try {
        return decideMapOwnPage(input, 'off', true, false, false, c).ownAvailableHeight;
      } catch {
        return NaN;
      }
    };
    expect(base(false) - base(true)).toBe(OWN_PAGE_HEADER_HEIGHT);
  });
});
