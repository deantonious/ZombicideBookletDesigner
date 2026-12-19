import { describe, expect, it } from 'vitest';
import {
  bookletPageNumbers,
  migrateRibbonSide,
  missionFirstPageIndexes,
  missionSheetCount,
  resolveRibbonSide,
  ribbonOnLeft,
  ribbonPageMargins,
} from './ribbonSide';
import { parseCampaignJson } from '../../store/importExport';
import { OWN_PAGE_HEADER_HEIGHT, PAGE_PX, decideMapOwnPage, ownPageHeaderHeight, solveMissionLayout, contentWidthFor, type LayoutInput } from './missionLayout';
import { getEditionTheme } from '../../data/editionThemes';
import { getMapEdgeSpans } from '../map/tileDiagram';
import { createMission } from '../../data/factories';
import type { ExtraMap } from '../../data/types';

const tiles = [{ id: 'a', tileName: 'T1', gridX: 0, gridY: 0, rotation: 0 as const }];
const margins = getEditionTheme('zombicide2e').pageMargins;
const extra = (id: string): ExtraMap => ({ id, label: '', map: { tiles: [], tokens: [] } });

describe('ribbonOnLeft', () => {
  it("'right' and undefined always keep the ribbon on the right", () => {
    for (let i = 0; i < 6; i++) expect(ribbonOnLeft(i, 'right')).toBe(false);
    expect(ribbonOnLeft(1, undefined)).toBe(false);
  });
  it("'left' puts every page's ribbon on the left", () => {
    for (let i = 0; i < 6; i++) expect(ribbonOnLeft(i, 'left')).toBe(true);
  });
  it("'alternate' keeps page 1 on the right and alternates", () => {
    expect([0, 1, 2, 3, 4].map((i) => ribbonOnLeft(i, 'alternate'))).toEqual([false, true, false, true, false]);
  });
});

describe('resolveRibbonSide / migrateRibbonSide', () => {
  it('prefers ribbonSide, then the legacy boolean, then right', () => {
    expect(resolveRibbonSide({ ribbonSide: 'left', ribbonAlternate: true })).toBe('left');
    expect(resolveRibbonSide({ ribbonAlternate: true })).toBe('alternate');
    expect(resolveRibbonSide({ ribbonAlternate: false })).toBe('right');
    expect(resolveRibbonSide({})).toBe('right');
    expect(resolveRibbonSide({ ribbonSide: 'bogus' })).toBe('right');
    expect(resolveRibbonSide({ ribbonSide: 'bogus', ribbonAlternate: true })).toBe('alternate');
  });
  it('migrates the old boolean on load, keeping the old field', () => {
    expect(migrateRibbonSide({ ribbonAlternate: true })).toEqual({ ribbonAlternate: true, ribbonSide: 'alternate' });
    expect(migrateRibbonSide({ ribbonAlternate: false })).toEqual({ ribbonAlternate: false, ribbonSide: 'right' });
    expect(migrateRibbonSide({})).toEqual({ ribbonSide: 'right' });
  });
  it('leaves an already migrated campaign untouched (same object)', () => {
    const c = { ribbonSide: 'left' as const, ribbonAlternate: true };
    expect(migrateRibbonSide(c)).toBe(c);
  });
  it('is applied by campaign import', () => {
    const base = { schemaVersion: 1, missions: [] };
    expect(parseCampaignJson({ ...base, ribbonAlternate: true }).ribbonSide).toBe('alternate');
    expect(parseCampaignJson({ ...base, ribbonAlternate: false }).ribbonSide).toBe('right');
    expect(parseCampaignJson(base).ribbonSide).toBe('right');
    expect(parseCampaignJson({ ...base, ribbonSide: 'left' }).ribbonSide).toBe('left');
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
  it('counts continuation text pages', () => {
    const idx = missionFirstPageIndexes({ missions: [a, b, c] }, { [a.id]: true }, { [a.id]: 3, [b.id]: 2 });
    expect(idx[a.id]).toBe(0);
    expect(idx[b.id]).toBe(4); // a: 3 text pages + map page
    expect(idx[c.id]).toBe(8); // b: 2 text pages + 2 extra maps
    expect(missionSheetCount(b, false, 3)).toBe(5);
  });
  it('counts trailing cards/notes pages', () => {
    const idx = missionFirstPageIndexes({ missions: [a, b, c] }, { [a.id]: true }, { [a.id]: 2 }, { [a.id]: 2, [b.id]: 1 });
    expect(idx[b.id]).toBe(5); // a: 2 text + map page + 2 cards pages
    expect(idx[c.id]).toBe(9); // b: 1 text + 2 extras + 1 cards page
    expect(missionSheetCount(b, false, 1, 2)).toBe(5);
    expect(missionSheetCount(b, false, 1, -1)).toBe(3);
  });
  it('shifts everything by one when the cover is enabled', () => {
    const idx = missionFirstPageIndexes({ missions: [a, c], coverPage: { enabled: true } }, {});
    expect(idx[a.id]).toBe(1);
    expect(idx[c.id]).toBe(2);
    expect(missionSheetCount(b, true)).toBe(4);
  });
});

describe('bookletPageNumbers', () => {
  it('numbers every sheet consecutively, cover counting as page 1', () => {
    const a = createMission();
    const b = { ...createMission(), extraMaps: [extra('x')] };
    const c = createMission();
    const n = bookletPageNumbers({ missions: [a, b, c], coverPage: { enabled: true } }, { [a.id]: true }, { [a.id]: 2, [b.id]: 2 });
    expect(n[a.id]).toEqual([2, 3, 4]); // 2 text + own-page map
    expect(n[b.id]).toEqual([5, 6, 7]); // 2 text + extra map
    expect(n[c.id]).toEqual([8]);
    expect(Object.values(n).flat()).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });
  it('numbers trailing cards pages after the map pages', () => {
    const a = createMission();
    const b = createMission();
    const n = bookletPageNumbers({ missions: [a, b] }, { [a.id]: true }, {}, { [a.id]: 2 });
    expect(n[a.id]).toEqual([1, 2, 3, 4]); // text, map, 2 cards pages
    expect(n[b.id]).toEqual([5]);
  });
  it('starts at 1 without a cover', () => {
    const a = createMission();
    expect(bookletPageNumbers({ missions: [a] }, {})[a.id]).toEqual([1]);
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
