import { describe, expect, it } from 'vitest';
import { OWN_PAGE_HEADER_HEIGHT, PAGE_PX, contentWidthFor, decideMapOwnPage, solveMissionLayout, type LayoutInput } from './missionLayout';
import { getEditionTheme } from '../../data/editionThemes';
import { getMapEdgeSpans, getMapPixelSize } from '../map/tileDiagram';
import { createMission } from '../../data/factories';
import { missionPageCount } from '../../data/extraMaps';
import type { MapState } from '../../data/types';

// The input ExtraMapPage builds for an extra map.
function extraMapInput(map: MapState, legendEntryCount: number, diagram = false): LayoutInput {
  const margins = getEditionTheme('zombicide2e').pageMargins;
  const size = getMapPixelSize(map.tiles);
  return {
    contentWidth: contentWidthFor('A4', margins),
    availableHeight: PAGE_PX.A4.height - margins.top - margins.bottom - OWN_PAGE_HEADER_HEIGHT,
    pageWidth: PAGE_PX.A4.width,
    pageHeight: PAGE_PX.A4.height,
    pageMargins: margins,
    mapNativeWidth: size.width,
    mapNativeHeight: size.height,
    legendEntryCount,
    legendPosition: 'right',
    diagramCols: diagram ? 2 : 0,
    diagramRows: diagram ? 1 : 0,
    inlineRectNative: null,
    columnGapLeft: null,
    columnGapRight: null,
    edgeSpansNative: getMapEdgeSpans(map.tiles),
    columnTextRightOfLeft: null,
    columnTextLeftOfRight: null,
    measuredLegendAlong: null,
    overrides: {},
  };
}

const twoTiles: MapState = {
  tiles: [
    { id: 'a', tileName: 'T1', gridX: 0, gridY: 0, rotation: 0 },
    { id: 'b', tileName: 'T2', gridX: 1, gridY: 0, rotation: 0 },
  ],
  tokens: [{ id: 'k', tokenName: 'Trapdoor', x: 60, y: 60, rotation: 0, scale: 1, order: 0 }],
};

describe('extra map pages', () => {
  it('solves an extra map alone on a page with a legend, at a readable scale', () => {
    const layout = solveMissionLayout(extraMapInput(twoTiles, 1));
    expect(layout.mapScale).toBeGreaterThan(0.75);
    expect(layout.diagramPlacement).toBe('none');
    expect(layout.mapPlacement).toBe('flow');
  });

  it('gives an extra map with tiles a diagram, none when disabled, and clamps a free position', () => {
    const on = solveMissionLayout(extraMapInput(twoTiles, 1, true));
    expect(on.diagramPlacement).not.toBe('none');
    const off = solveMissionLayout(extraMapInput(twoTiles, 1, false));
    expect(off.diagramPlacement).toBe('none');
    const free = solveMissionLayout({
      ...extraMapInput(twoTiles, 1, true),
      overrides: { diagramPosition: { x: -500, y: 99999 } },
    });
    expect(free.diagramPlacement).toBe('free');
    expect(free.diagramPosition!.x).toBeGreaterThanOrEqual(0);
    expect(free.diagramPosition!.y).toBeLessThan(PAGE_PX.A4.height);
  });

  it('page count is text page + optional main map page + one per extra map', () => {
    const plain = createMission();
    expect(missionPageCount(plain, false)).toBe(1);
    expect(missionPageCount(plain, true)).toBe(2);
    const two = createMission({
      extraMaps: [
        { id: 'f1', label: 'Upper', map: twoTiles },
        { id: 'f2', label: 'Roof', map: { tiles: [], tokens: [] } },
      ],
    });
    expect(missionPageCount(two, false)).toBe(3);
    expect(missionPageCount(two, true)).toBe(4);
  });

  it('does not change the main-map own-page decision (it ignores extra maps)', () => {
    const margins = getEditionTheme('zombicide2e').pageMargins;
    const input = extraMapInput(twoTiles, 1);
    const a = decideMapOwnPage({ ...input, availableHeight: 300 }, 'auto', true, false);
    const b = decideMapOwnPage({ ...input, availableHeight: 300, pageMargins: margins }, 'auto', true, false);
    expect(a.ownPage).toBe(b.ownPage);
  });
});
