import { describe, expect, it } from 'vitest';
import {
  besideColumnInput,
  blockYMinAt,
  chooseBesideLegendPosition,
  decideMapOwnPage,
  hasManualMapLayout,
  OWN_PAGE_MIN_SCALE,
  COLUMN_WIDTH,
  ITEM_ROW_HEIGHT,
  LEGEND_CHROME_WIDTH,
  MAP_LEGEND_GAP,
  resolveBlockOffset,
  SECTION_VERTICAL_CHROME,
  solveLegendBox,
  solveMissionLayout,
  type BlockFreeSpace,
  type LayoutInput,
} from './missionLayout';
import { TILE_DIAGRAM_CHIP_PX, type EdgeSpan, type MapSide } from '../map/tileDiagram';

/** All four sides fully edge-flush, matching a solid rectangular map -
 * width/height here are NATIVE px (same axis convention as
 * mapNativeWidth/mapNativeHeight). */
function fullSpans(width: number, height: number): Record<MapSide, EdgeSpan> {
  return {
    top: { start: 0, length: width },
    bottom: { start: 0, length: width },
    left: { start: 0, length: height },
    right: { start: 0, length: height },
  };
}

// Matches today's real .page main padding (print.css / editionThemes.ts's
// zombicide2e theme) - used as the default so any test that doesn't care
// about margins gets realistic numbers; tests that specifically exercise
// the margin-box clamp override this with a deliberately different set of
// values to prove the clamp is data-driven, not hardcoded.
const DEFAULT_PAGE_MARGINS = { top: 120, right: 90, bottom: 40, left: 60 };

function baseInput(overrides: Partial<LayoutInput> = {}): LayoutInput {
  return {
    contentWidth: 644,
    availableHeight: 800,
    pageWidth: 794,
    pageHeight: 1123,
    pageMargins: DEFAULT_PAGE_MARGINS,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendEntryCount: 0,
    legendPosition: 'right',
    diagramCols: 0,
    diagramRows: 0,
    inlineRectNative: null,
    columnGapLeft: null,
    columnGapRight: null,
    columnTextRightOfLeft: null,
    columnTextLeftOfRight: null,
    measuredLegendAlong: null,
    edgeSpansNative: fullSpans(640, 640),
    overrides: {},
    ...overrides,
  };
}

describe('solveLegendBox', () => {
  it('defaults to a single column when that column already fits within the along-axis span', () => {
    // maxRows = floor(900/90) = 10 >= 6 entries, so one column is enough.
    // width = 1*COLUMN_WIDTH(75) + LEGEND_CHROME_WIDTH(37) = 112.
    expect(solveLegendBox(6, 900, true)).toEqual({ columns: 1, rows: 6, width: 112, height: 540 });
  });

  it('grows columns (never capped) when a short span forces it, allowing width past any reference map width', () => {
    // maxRows = floor(180/90) = 2; 16 entries need ceil(16/2) = 8 columns to
    // fit within just 2 rows - there is no ceiling on this any more (the
    // old MAX_AUTO_COLUMNS), so it always reaches exactly what's needed.
    // (180, not the pre-ITEM_ROW_HEIGHT-retune 160, so this still lands on a
    // clean 2-row shape instead of ITEM_ROW_HEIGHT's growth collapsing it to
    // a degenerate 1-row/16-column case - see ITEM_ROW_HEIGHT's own comment
    // for why it grew from 76 to 90.)
    const result = solveLegendBox(16, 180, true);
    expect(result.columns).toBe(8);
    expect(result.rows).toBe(2);
    expect(result.height).toBeLessThanOrEqual(180);
    // Pin the deliberate reversal: a legend is now explicitly ALLOWED to
    // render wider than the map it sits beside (only the along-axis span
    // is a hard cap, not the map's own width) - width (8*75+37=637) here
    // comfortably exceeds a representative 300px "map width".
    expect(result.width).toBeGreaterThan(300);
  });

  it('sizes a wide horizontal span to exactly its content in a single row', () => {
    // (600 - 7) / 75 = 7.91 -> 7 columns fit, but only 7 entries are needed,
    // so the box is sized to those 7 columns, not the full 600px budget.
    expect(solveLegendBox(7, 600, false)).toEqual({ columns: 7, rows: 1, width: 7 * 75 + 7, height: 1 * 90 + 30 });
  });

  it('wraps a narrow horizontal span into more rows, never exceeding the span width', () => {
    // (300 - 7) / 75 = 3.91 -> 3 columns; 7 entries -> 3 rows.
    const result = solveLegendBox(7, 300, false);
    expect(result).toEqual({ columns: 3, rows: 3, width: 3 * 75 + 7, height: 3 * 90 + 30 });
    expect(result.width).toBeLessThanOrEqual(300);
  });

  it('returns a zero-size legend for no entries, in either orientation', () => {
    expect(solveLegendBox(0, 400, true)).toEqual({ columns: 0, rows: 0, width: 0, height: 0 });
    expect(solveLegendBox(0, 400, false)).toEqual({ columns: 0, rows: 0, width: 0, height: 0 });
  });

  it('still returns a single item for a span too small to hold even one row/column', () => {
    const side = solveLegendBox(1, 5, true);
    expect(side.columns).toBe(1);
    expect(side.rows).toBe(1);
    const horizontal = solveLegendBox(1, 5, false);
    expect(horizontal.columns).toBe(1);
    expect(horizontal.rows).toBe(1);
  });
});

describe('solveMissionLayout', () => {
  it('auto scale respects both the width and height budgets', () => {
    // contentWidth matches the map's own native width exactly here, so the
    // budget is tight without also exercising the (separately tested)
    // upscale-beyond-native-resolution behavior.
    const generous = solveMissionLayout(baseInput({ contentWidth: 640, availableHeight: 800 }));
    expect(generous.mapWidth).toBeLessThanOrEqual(640);
    expect(generous.mapHeight).toBeLessThanOrEqual(800 - 40);
    expect(generous.mapScale).toBe(1); // 640px map fits within a 640 content width untouched

    const cramped = solveMissionLayout(baseInput({ contentWidth: 640, availableHeight: 300 }));
    expect(cramped.mapWidth).toBeLessThanOrEqual(640);
    expect(cramped.mapHeight).toBeLessThanOrEqual(300 - 40);
    expect(cramped.mapScale).toBeLessThan(generous.mapScale);
  });

  it('upscales a small map beyond native resolution when the page has generous room (no more 1.0 cap)', () => {
    // A 2x2 map (256px native) on a page with a much bigger budget - the
    // solved scale should exceed 1, filling the available space instead of
    // capping at native resolution.
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 644,
        availableHeight: 2000,
        mapNativeWidth: 256,
        mapNativeHeight: 256,
        edgeSpansNative: fullSpans(256, 256),
      }),
    );
    expect(result.mapScale).toBeGreaterThan(1);
    expect(result.mapWidth).toBeLessThanOrEqual(644);
  });

  it('flips beside-vs-above diagram placement as contentWidth changes, for the same tight height budget', () => {
    const shared: Partial<LayoutInput> = {
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 0,
      legendPosition: 'bottom', // non-side - 'beside' is a valid candidate
      diagramCols: 3,
      diagramRows: 3,
      inlineRectNative: null,
      availableHeight: 340, // H = 300 after chrome - the tight constraint
    };

    const wide = solveMissionLayout(baseInput({ ...shared, contentWidth: 1000 }));
    expect(wide.diagramPlacement).toBe('beside');

    const narrow = solveMissionLayout(baseInput({ ...shared, contentWidth: 200 }));
    expect(narrow.diagramPlacement).toBe('above');
  });

  it('chooses inline when the empty-space rect fits the diagram at the solved scale, falls back to above otherwise', () => {
    const shared: Partial<LayoutInput> = {
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 0,
      legendPosition: 'right',
      diagramCols: 2,
      diagramRows: 2,
      inlineRectNative: { left: 0, top: 0, width: 400, height: 400 },
    };

    const roomy = solveMissionLayout(baseInput({ ...shared, availableHeight: 1000 }));
    expect(roomy.diagramPlacement).toBe('inline');
    expect(roomy.inlineRect).toEqual(shared.inlineRectNative);

    // Shrinking availableHeight forces a smaller map scale, which shrinks
    // the native inline rect proportionally until it can no longer hold the
    // (fixed-size) required-tiles diagram.
    const shrunk = solveMissionLayout(baseInput({ ...shared, availableHeight: 140 }));
    expect(shrunk.diagramPlacement).toBe('above');
    expect(shrunk.inlineRect).toBeNull();
  });

  it('clamps a mapScale override in both directions, and uses it verbatim when already in range', () => {
    const input = baseInput({ availableHeight: 1000 });

    const inRange = solveMissionLayout({ ...input, overrides: { mapScale: 0.5 } });
    expect(inRange.mapScale).toBe(0.5);

    const tooBig = solveMissionLayout({ ...input, overrides: { mapScale: 5 } });
    expect(tooBig.mapScale).toBe(tooBig.maxMapScale);

    const tooSmall = solveMissionLayout({ ...input, overrides: { mapScale: 0.01 } });
    expect(tooSmall.mapScale).toBe(tooSmall.minMapScale);
  });

  // KEPT VERBATIM (field names only): the map-first-sizing invariant is
  // unchanged by this rewrite - overrides.legendWidth must still never be
  // able to move mapScale.
  it('never lets a legendWidth override move the map scale - map sizing is map-first', () => {
    const input = baseInput({
      contentWidth: 644,
      availableHeight: 2000,
      legendEntryCount: 6,
      legendPosition: 'bottom',
    });

    const auto = solveMissionLayout(input);

    // However extreme the desired width, the solved mapScale is identical -
    // the override can only ever be clamped to fit around the map the
    // solver already picked, never the other way around.
    const narrow = solveMissionLayout({ ...input, overrides: { legendWidth: 1 } });
    const wide = solveMissionLayout({ ...input, overrides: { legendWidth: 2000 } });
    expect(narrow.mapScale).toBe(auto.mapScale);
    expect(wide.mapScale).toBe(auto.mapScale);

    // The value actually handed to TokenLegendBox is still clamped to a
    // renderable range - a 1px request clamps up to a usable minimum.
    expect(narrow.legendWidth).toBeGreaterThan(1);
  });

  it("frees the required-tiles diagram from the flow once diagramPosition is set, clamping it inside the page", () => {
    const shared: Partial<LayoutInput> = {
      contentWidth: 644,
      availableHeight: 340, // tight - 'above' costs real vertical budget
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 0,
      legendPosition: 'right',
      diagramCols: 3,
      diagramRows: 3,
      inlineRectNative: null,
      pageWidth: 794,
      pageHeight: 1123,
    };

    const above = solveMissionLayout(baseInput(shared));
    expect(above.diagramPlacement).toBe('above');

    // A dragged-free position wins over diagramPlacement entirely and no
    // longer costs the map/legend block any width or height, so the solved
    // scale can only be as good as or better than the flowed 'above' case.
    const free = solveMissionLayout(baseInput({ ...shared, overrides: { diagramPosition: { x: 2000, y: 2000 } } }));
    expect(free.diagramPlacement).toBe('free');
    expect(free.mapScale).toBeGreaterThanOrEqual(above.mapScale);
    expect(free.inlineRect).toBeNull();
    // The requested position (2000, 2000) is well off the page - clamped so
    // the whole diagCols x diagRows block stays inside pageWidth/pageHeight.
    expect(free.diagramPosition).not.toBeNull();
    expect(free.diagramPosition!.x).toBeLessThanOrEqual(794 - 3 * 40);
    expect(free.diagramPosition!.y).toBeLessThanOrEqual(1123 - 3 * 40);
  });

  it('ignores an out-of-candidates diagramPlacement override and falls back to the auto choice', () => {
    const input = baseInput({
      contentWidth: 1000,
      availableHeight: 340,
      legendEntryCount: 0,
      legendPosition: 'bottom',
      diagramCols: 3,
      diagramRows: 3,
      inlineRectNative: null, // 'inline' is therefore not a valid candidate
    });

    const auto = solveMissionLayout(input);
    const withInvalidOverride = solveMissionLayout({ ...input, overrides: { diagramPlacement: 'inline' } });
    expect(withInvalidOverride.diagramPlacement).toBe(auto.diagramPlacement);
    expect(withInvalidOverride.diagramPlacement).not.toBe('inline');
  });

  it('produces finite, non-NaN results for degenerate inputs (no tiles, no legend, no height)', () => {
    const result = solveMissionLayout(
      baseInput({
        mapNativeWidth: 0,
        mapNativeHeight: 0,
        legendEntryCount: 0,
        diagramCols: 0,
        diagramRows: 0,
        availableHeight: 0,
        inlineRectNative: null,
      }),
    );
    for (const value of [result.mapScale, result.mapWidth, result.mapHeight, result.minMapScale, result.maxMapScale]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(result.diagramPlacement).toBe('none');
    expect(result.inlineRect).toBeNull();
  });

  // KEPT VERBATIM (field names only): each page size's own content-width
  // budget must still be respected given identical overrides.
  it("respects each page size's own content width budget given identical overrides", () => {
    const shared: Partial<LayoutInput> = {
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 4,
      legendPosition: 'right',
      availableHeight: 900,
      overrides: { legendWidth: 200 },
    };

    const a4 = solveMissionLayout(baseInput({ ...shared, contentWidth: 644 }));
    const zombicide = solveMissionLayout(baseInput({ ...shared, contentWidth: 723 }));

    expect(a4.mapWidth + 10 + (a4.legendWidth ?? 0)).toBeLessThanOrEqual(644 + 1);
    expect(zombicide.mapWidth + 10 + (zombicide.legendWidth ?? 0)).toBeLessThanOrEqual(723 + 1);
  });

  it('produces finite, non-NaN, internally-consistent results for a pathological input (many entries, a 1x1 map, a tiny page)', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 200,
        availableHeight: 200,
        mapNativeWidth: 128,
        mapNativeHeight: 128,
        legendEntryCount: 16,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(128, 128),
      }),
    );
    const numericFields = [
      result.mapScale,
      result.mapWidth,
      result.mapHeight,
      result.minMapScale,
      result.maxMapScale,
      result.legendColumns,
      result.legendHeight,
      result.legendMinWidth,
      result.legendMaxWidthBound,
      result.legendMinHeight,
      result.legendMaxHeightBound,
      result.legendAlongOffset,
      result.legendAlongOffsetMin,
      result.legendAlongOffsetMax,
      result.mapOffsetX,
      result.mapOffsetXMax,
      result.mapOffsetY,
      result.mapOffsetYMax,
      result.mapOffsetYMin,
    ];
    for (const value of numericFields) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(result.legendColumns).toBeGreaterThanOrEqual(1);
    expect(result.legendMinWidth).toBeLessThanOrEqual(result.legendMaxWidthBound);
    expect(result.legendMinHeight).toBeLessThanOrEqual(result.legendMaxHeightBound);
  });
});

describe('legend span enforcement (edgeSpans cap the along-axis extent, not the map)', () => {
  // A 640x384 map (3 cells tall) whose right edge is only edge-flush for
  // one cell (128px native) - e.g. an L-shaped map where only the top
  // third of the map reaches the right edge. contentWidth is deliberately
  // generous and mapScale pinned to 1 (native resolution) so the scaled
  // span works out to exactly the 128px native length - isolating the
  // span-cap behavior under test from the (separately tested) scale scan's
  // own dynamics, which would otherwise fight this scenario: with the
  // legend's away-axis growth uncapped, a merely-moderate contentWidth
  // forces mapScale down far enough that the span itself drops below one
  // row height (76px) and trips the documented rare-overflow exception
  // instead of the general case this block means to pin.
  const shared: Partial<LayoutInput> = {
    contentWidth: 2000,
    availableHeight: 2000,
    mapNativeWidth: 640,
    mapNativeHeight: 384,
    legendPosition: 'right',
    legendEntryCount: 6,
    edgeSpansNative: { ...fullSpans(640, 384), right: { start: 0, length: 128 } },
  };

  it('caps legendHeight at the attached span, and legendAlongOffsetMin at the span start', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    expect(result.legendHeight).toBeLessThanOrEqual(result.edgeSpans.right.length + 1);
    expect(result.legendAlongOffsetMin).toBe(result.edgeSpans.right.start);
  });

  it('a lone legendHeight override no longer pins the legend, or changes anything at all - the field is not read', () => {
    // "Always hug" dropped legendHeight as an input entirely - legendPinned
    // (missionLayout.ts) now comes from legendWidth alone. A stale/absurd
    // legendHeight (100000, hand-edited JSON or left over from before this
    // rewrite) is simply inert: the result is byte-identical to not setting
    // it at all, not clamped-but-pinned the way it used to be.
    const auto = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendHeight: 100000 } }));
    expect(result.legendPinned).toBe(false);
    expect(result).toEqual(auto);
  });

  it('a squeezed-width override shrinks all the way to ONE item column, overhanging the span when the map is pinned and cannot grow to cover it', () => {
    // BEHAVIOR CHANGE, and a deliberate reversal of what this test used to
    // assert. It previously clamped a squeezed `legendWidth` UP to whatever
    // column count kept the legend's rows within the attached span, on the
    // "legend movement and sizing should always be limited to the map edges"
    // rule. That floor turned out to be unusable in practice and the user
    // overruled it directly: "once the legend is resized it clips to the
    // corner and does not allow to shrink it to 1 item column or row." The
    // floor was derived from the map's CURRENT scaled span, and the map
    // shrinks precisely BECAUSE the legend was widened - so it rose as a
    // consequence of the user's own drag and never came back down.
    //
    // The span rule is NOT abandoned; its enforcement moved. Instead of
    // refusing the shrink, the MAP grows to cover the now-taller legend -
    // `legendFloorScale`/`sFloor` floor mapScale at exactly the scale whose
    // scaled span equals the legend's along-extent. THIS fixture is the
    // narrow corner where that cannot work: `mapScale: 1` is explicitly
    // pinned AND the attached span is a deliberately tiny 128px of a 640px
    // map, so covering a 1-column/6-entry (540px, 6 * ITEM_ROW_HEIGHT 90)
    // legend would need mapScale 4.22, far past what the page can hold - the
    // all-or-nothing rule drops the floor entirely and the legend honestly
    // overhangs.
    // Refusing the user's drag outright is the one option that is NOT on the
    // table any more.
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 1 } }));
    expect(result.legendPinned).toBe(true);
    // Exactly one item column - the floor is a fact about the legend's own
    // content, never about how much room the map is currently occupying.
    expect(result.legendColumns).toBe(1);
    expect(result.legendMinWidth).toBe(LEGEND_CHROME_WIDTH + COLUMN_WIDTH);
    // ...and the height is that one column's honest content height, which
    // here genuinely exceeds the span (see above for why that is correct).
    expect(result.legendHeight).toBe(6 * ITEM_ROW_HEIGHT);
    expect(result.legendHeight).toBeGreaterThan(result.edgeSpans.right.length);
  });

  it('the map GROWS to keep a shrunk-to-one-column legend within the span whenever the page can afford it', () => {
    // The other side of the test above - the ordinary case, and the reason
    // "never overrun the map" still holds in real use. Same squeezed
    // legendWidth: 1 request, but with no mapScale override pinning the map
    // and a full-length attached span, so sFloor is satisfiable and the map
    // simply grows until its own edge covers the legend.
    const result = solveMissionLayout(
      baseInput({ legendEntryCount: 5, legendPosition: 'right', overrides: { legendWidth: 1 } }),
    );
    expect(result.legendColumns).toBe(1);
    expect(result.legendHeight).toBe(5 * ITEM_ROW_HEIGHT);
    expect(result.legendHeight).toBeLessThanOrEqual(result.edgeSpans.right.length + 1);
  });

  it('defaults legendAlongOffset to the span start, not the map bounding-box origin', () => {
    const withOffsetSpan = solveMissionLayout(
      baseInput({
        ...shared,
        edgeSpansNative: { ...fullSpans(640, 384), right: { start: 100, length: 128 } },
        overrides: { mapScale: 1 },
      }),
    );
    expect(withOffsetSpan.legendAlongOffset).toBe(withOffsetSpan.edgeSpans.right.start);
  });

  it('keeps an extreme legendAlongOffset override within the span, even at the along-axis extreme', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendAlongOffset: 100000 } }));
    const span = result.edgeSpans.right;
    expect(result.legendAlongOffset + result.legendHeight).toBeLessThanOrEqual(span.start + span.length + 1);
  });
});

describe('legend span cap yields rather than crushing the map (regression: postage-stamp map bug)', () => {
  // An "XXX / XX. / X.." map: a 3x3-cell bounding box where only column 0
  // reaches the bottom edge, so the bottom edge-flush span is a single cell
  // (128px native) even though the map itself is 384px wide/tall. Combined
  // with realistically tight vertical room and enough legend entries to
  // overflow a 1-cell-tall single row, honoring the span cap unconditionally
  // used to force the legend thicker (more rows), which shrank the fitting
  // scale, which shrank the (scaled) span further, feeding back on itself
  // until the scan bottomed out at minMapScale - reproduced live as a
  // 120x120 postage-stamp map. The fix (fitLegend yielding to the map's full
  // along-axis extent once the away axis has no more room) must keep the
  // map at a real, usable size instead.
  //
  // availableHeight is 450, not the original 504: under the later two-pass
  // page-escalation gate (see missionLayout.ts's `allowPageEscalation`),
  // 504 of vertical room turned out to be enough for the map+legend to
  // settle at a real, non-crushed scale (~0.71) using ONLY the map's own
  // along-axis extent (the second tier) - the third (page-budget) tier
  // never needed to fire there, so it's no longer the right fixture for
  // proving the third tier rescues a genuine crush. 450 is tight enough
  // that the map+legend genuinely bottoms out at minMapScale without the
  // page tier (verified directly), which is what this block is actually
  // meant to exercise.
  const shared: Partial<LayoutInput> = {
    contentWidth: 644,
    availableHeight: 450,
    mapNativeWidth: 384,
    mapNativeHeight: 384,
    legendPosition: 'bottom',
    legendEntryCount: 5,
    edgeSpansNative: { ...fullSpans(384, 384), bottom: { start: 0, length: 128 } },
  };

  it('does not collapse the map to minMapScale - the span cap yields instead of shrinking the map', () => {
    const result = solveMissionLayout(baseInput(shared));
    expect(result.mapScale).toBeGreaterThan(result.minMapScale);
    // Not just "greater than the floor by a hair" - a real, usable map size.
    expect(result.mapHeight).toBeGreaterThan(200);
  });

  it("bounds legendHeight by the away room rather than exploding trying to honor the 1-cell span", () => {
    const result = solveMissionLayout(baseInput(shared));
    const H = shared.availableHeight! - SECTION_VERTICAL_CHROME;
    const awayRoom = H - result.mapHeight - MAP_LEGEND_GAP;
    expect(result.legendHeight).toBeLessThanOrEqual(awayRoom + 1);
    // UPDATED for the 3-tier escalation chain (bug 3 fix; and again for the
    // later two-pass allowPageEscalation gate - see the block's own comment
    // above for why availableHeight is 450 here). With only the
    // second tier (yield to the map's own full along-axis extent), this
    // scenario used to still need >1 row (legendHeight > 128px). Now that
    // fitLegend has a third, page-content-budget tier to escalate to when
    // even the map's own extent isn't enough, this exact scenario resolves
    // ALL THE WAY to a single row (5 entries fit across contentWidth in one
    // row) - legendHeight is therefore now *smaller* than the raw span, not
    // bigger, and the meaningful proof that the cap yielded is the along
    // axis (legendWidth), which now runs well past the map's own width.
    expect(result.legendWidth).toBeGreaterThan(result.mapWidth);
    expect(result.legendAlongExtent).toBe(644); // escalated all the way to contentWidth (W)
  });

  it('a side legend with generous horizontal room and a short span still honors the cap (yield is conditional, not a blanket disable)', () => {
    const result = solveMissionLayout(
      baseInput({
        ...shared,
        contentWidth: 2000,
        availableHeight: 2000,
        legendPosition: 'right',
        edgeSpansNative: { ...fullSpans(384, 384), right: { start: 0, length: 128 } },
      }),
    );
    // Plenty of horizontal leftover page space here, so the span cap is
    // honorable without starving the away axis - the legend must still stay
    // within the 1-cell right span, same as the pre-existing "legend span
    // enforcement" tests above.
    expect(result.legendHeight).toBeLessThanOrEqual(result.edgeSpans.right.length + 1);
    // Proves the escalation chain is ordered, not a blanket disable of the
    // span cap: with generous room the FIRST (smallest) candidate - the raw
    // edge span - is still what's actually honored, not something larger.
    expect(result.legendAlongExtent).toBe(result.edgeSpans.right.length);
  });
});

describe('bug 3 regression: a narrow map with a bottom legend escalates past the map extent instead of running off the page', () => {
  // A narrow (384px native, 3 cells) map with a 6-entry bottom legend and a
  // tight vertical budget: even yielding the span cap to the map's own full
  // width (384px-ish) isn't enough room for 6 entries within the available
  // away (vertical) room, which used to feed back into the scale scan and
  // crush the map to MIN_MAP_RENDER_SIZE while the legend ran off the page
  // as a single narrow column (the user-reported bug - see missionLayout.ts's
  // fitLegend doc comment). The fix's third tier lets the legend escalate
  // past the map's own width, all the way to the page's own content budget,
  // trading "legend narrower than the map" for "map not crushed."
  //
  // availableHeight is 400, not the original 504 (nor the once-retuned 470):
  // under the later two-pass page-escalation gate, both larger values leave
  // enough vertical room for 6 entries to fit using only the map's own
  // along-axis extent (the second tier) at a real, non-crushed scale - the
  // escalation gate correctly does NOT reach for the third tier there any
  // more, since the map was never actually crushed without it. That's the
  // point of the gate (see the top-level "page-escalation gate" describe
  // block below for the paired counter-case proving a
  // merely-tight-but-not-crushed scenario stays unescalated). 470 itself
  // stopped being tight enough the moment COLUMN_WIDTH/LEGEND_CHROME_WIDTH/
  // H_LEGEND_ITEM/H_LEGEND_CHROME_WIDTH shrank from estimates (78/46/78/20)
  // to exact CSS-derived values (75/37/75/7, see missionLayout.ts's own
  // comments) - a legend needs measurably less room per column now, so the
  // SAME 470px budget that used to genuinely crush the map without page
  // escalation (verified directly, before this retune) no longer does.
  // 400 is re-verified (directly, by sweeping availableHeight against the
  // NEW constants) to still genuinely bottom the map out at minMapScale
  // without the page tier, which is what this block is actually meant to
  // exercise: that the gate still rescues a REAL crush.
  const shared: Partial<LayoutInput> = {
    contentWidth: 644,
    availableHeight: 400,
    mapNativeWidth: 384,
    mapNativeHeight: 384,
    legendPosition: 'bottom',
    legendEntryCount: 6,
    edgeSpansNative: { ...fullSpans(384, 384), bottom: { start: 0, length: 128 } },
  };

  it('does not crush the map to minMapScale', () => {
    const result = solveMissionLayout(baseInput(shared));
    expect(result.mapScale).toBeGreaterThan(result.minMapScale);
    expect(result.mapHeight).toBeGreaterThan(200);
  });

  it('bounds legendHeight by the actual away room', () => {
    const result = solveMissionLayout(baseInput(shared));
    const H = shared.availableHeight! - SECTION_VERTICAL_CHROME;
    const awayRoom = H - result.mapHeight - MAP_LEGEND_GAP;
    expect(result.legendHeight).toBeLessThanOrEqual(awayRoom + 1);
  });

  it('permits (does not forbid) a legend wider than the map - the escalation actually happened', () => {
    const result = solveMissionLayout(baseInput(shared));
    expect(result.legendWidth).toBeGreaterThan(result.mapWidth);
    expect(result.legendAlongExtent).toBeGreaterThan(result.mapWidth);
  });
});

describe('two-pass page-escalation gate: escalating past the map extent is opt-in, only when the map would otherwise be crushed', () => {
  // Real bug observed in the browser: a mission with 5 token types and a
  // `top` legend rendered the legend at a full 410px against a much
  // narrower 392px map, purely because vertical room was a bit tight - NOT
  // because the map was anywhere near MIN_MAP_RENDER_SIZE. The unconditional
  // 3-tier chain treated "the away axis is cramped" and "the map is crushed"
  // as the same trigger; they aren't. The fix threads `allowPageEscalation`
  // through the whole scale search and only turns the third (page-budget)
  // tier on for a second pass when the first (non-escalated) pass already
  // bottomed the map out at minMapScale - see solveMissionLayout's two-pass
  // block and fitLegend's doc comment.
  it('does NOT escalate past the map extent merely because vertical room is tight - only a genuinely crushed map may', () => {
    // Same map/entry-count/availableHeight shape the "postage-stamp" and
    // "bug 3" blocks above used to use (384px map, 5 entries, 504px of
    // available height) - under the two-pass gate this settles at a real,
    // comfortable scale (~0.71, well above minMapScale) using only the
    // map's own along-axis extent (the second tier), so the third
    // (page-budget) tier must NOT fire, and the legend must stay within the
    // map's own width - the same invariant a side legend already had to
    // honor, now verified for `top` too, the position from the reported bug.
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 644,
        availableHeight: 504,
        mapNativeWidth: 384,
        mapNativeHeight: 384,
        legendPosition: 'top',
        legendEntryCount: 5,
        edgeSpansNative: fullSpans(384, 384),
      }),
    );
    expect(result.mapScale).toBeGreaterThan(result.minMapScale);
    expect(result.legendWidth ?? 0).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(result.legendAlongExtent).toBeLessThanOrEqual(result.mapWidth + 1);
  });

  it('still honors the raw edge span first when room is generous - the span -> full -> page ordering is intact, not disabled', () => {
    // Plenty of both horizontal and vertical room: the very first (smallest)
    // candidate in the chain - the raw edge-flush span - must still be what
    // gets used, proving this is a priority order (span, then full, then
    // page) rather than the page tier becoming unconditionally available.
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 2000,
        availableHeight: 2000,
        mapNativeWidth: 384,
        mapNativeHeight: 384,
        legendPosition: 'top',
        legendEntryCount: 5,
        edgeSpansNative: fullSpans(384, 384),
        overrides: { mapScale: 1 },
      }),
    );
    expect(result.legendAlongExtent).toBe(result.edgeSpans.top.length);
  });
});

describe('bug 2 regression: pos-top upward drag room is two-tiered (legend footprint vs. whole-block footprint)', () => {
  // A 600x300 map with a narrow (254px) legend on top, defaulted flush to
  // the left edge (legendAlongOffset default = span start = 0), so the
  // legend occupies only the left slice of the row while the wider map
  // beneath straddles the whole row. The column text edges sit at 300 (both
  // columns' box edge and text edge coincide here - no padding-overlap
  // nuance being tested in this block), so the legend's own footprint
  // [0, 254] falls entirely under the LEFT column (deliberately given the
  // bigger gap, 300px - representing a short/mostly empty column), while the
  // whole block's footprint [0, 600] straddles into the RIGHT column too
  // (deliberately given a tiny gap, 20px - representing a column still full
  // of text). The single-tier ("whole block") calculation would use
  // min(300, 20) = 20px of gap regardless of position; the two-tier pos-top
  // calculation should recognize that only the legend (not yet the map)
  // intrudes into the columns' area for the first
  // legendHeight+MAP_LEGEND_GAP px of upward travel, and grant close to the
  // full 300px left-column gap for that stretch instead.
  const shared: Partial<LayoutInput> = {
    contentWidth: 700,
    availableHeight: 900,
    mapNativeWidth: 600,
    mapNativeHeight: 300,
    legendEntryCount: 3,
    edgeSpansNative: fullSpans(600, 300),
    columnTextRightOfLeft: 300,
    columnTextLeftOfRight: 300,
    columnGapLeft: 300,
    columnGapRight: 20,
    overrides: { mapScale: 1, mapOffsetX: 0 },
  };

  it('grants pos-top far more upward room than the whole-block calculation alone would give', () => {
    const top = solveMissionLayout(baseInput({ ...shared, legendPosition: 'top' }));
    const wholeBlockOnly = -Math.max(0, Math.min(300, 20) - 8) || 0; // what single-tier would give: -12
    expect(top.mapOffsetYMin).toBeLessThan(wholeBlockOnly); // more negative = more room
  });

  it('does not apply the two-tier calculation to a non-top position (bottom uses the whole-block gap alone)', () => {
    const bottom = solveMissionLayout(baseInput({ ...shared, legendPosition: 'bottom' }));
    // 'bottom' stacks the legend BELOW the map, so the map itself is always
    // the topmost element - the whole-block footprint is the correct (and
    // only) one to use, matching the pre-existing single-tier behavior.
    expect(bottom.mapOffsetYMin).toBe(-Math.max(0, Math.min(300, 20) - 8));
  });
});

describe('generalized per-element upward-room model (extends the old pos-top-only two-tier logic to every legend position)', () => {
  it('hasLegend === false: the map is the block\'s only element, so the result equals the plain whole-block gapAbove figure', () => {
    // legendPosition is 'left' here specifically (not the 'right' every
    // other no-legend test in this file uses) to prove the legendIsSide
    // branch of the element-building logic is still skipped when there's
    // no legend to place beside the map, and collapses to the same
    // single-element (map-only) result as every other position does.
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 300,
        mapNativeHeight: 300,
        legendPosition: 'left',
        legendEntryCount: 0,
        edgeSpansNative: fullSpans(300, 300),
        columnTextRightOfLeft: 450,
        columnTextLeftOfRight: 450,
        columnGapLeft: 200,
        columnGapRight: 100,
        overrides: { mapScale: 1, mapOffsetX: 300 },
      }),
    );
    // Block is [300, 600] with mapOffsetX 300 - straddles the 450 split, so
    // gapAbove picks the smaller of the two gaps (100).
    expect(result.mapOffsetYMin).toBe(-(100 - 8));
  });

  it("bottom legend: the legend's own topOffset (mapH + gap) is large enough that the map's span alone governs", () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 400,
        mapNativeHeight: 200,
        legendPosition: 'bottom',
        legendEntryCount: 3,
        edgeSpansNative: fullSpans(400, 200),
        // Null column-text edges make gapAbove return the same constant
        // (min of the two gaps) no matter which element's span it's asked
        // about - this isolates the topOffset effect from any span/overlap
        // nuance, so the only thing that can make the map tier win here is
        // the legend's own topOffset being large.
        columnTextRightOfLeft: null,
        columnTextLeftOfRight: null,
        columnGapLeft: 50,
        columnGapRight: 50,
        overrides: { mapScale: 1, mapOffsetX: 0 },
      }),
    );
    // map tier: gapAbove(...) + 0 = 50. legend tier: gapAbove(...) +
    // mapH(200) + MAP_LEGEND_GAP(10) = 260. The map tier is the (correct)
    // minimum - matches exactly what the plain whole-block figure would
    // give, since the map's span for 'bottom' IS the whole block's span.
    expect(result.mapOffsetYMin).toBe(-(50 - 8));
  });

  it('right-side legend: sliding it down the map edge (legendAlongOffset) claims more upward room, up to the map\'s own tier', () => {
    const shared: Partial<LayoutInput> = {
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 300,
      mapNativeHeight: 600,
      legendPosition: 'right',
      legendEntryCount: 3,
      edgeSpansNative: fullSpans(300, 600),
      // Split at 305: the map's span [0, 300] falls entirely left of it
      // (big gap, 300), the legend's span (starts at mapOffsetX + mapW +
      // MAP_LEGEND_GAP = 310, regardless of its own width) falls entirely
      // right of it (small gap, 20) - so at legendAlongOffset 0 the legend
      // tier (20) is the binding minimum, not the map tier (300).
      columnTextRightOfLeft: 305,
      columnTextLeftOfRight: 305,
      columnGapLeft: 300,
      columnGapRight: 20,
    };

    const atOrigin = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, mapOffsetX: 0 } }));
    // legend tier = 20 + 0 = 20 (< map tier 300) -> upwardRoom = 20.
    expect(atOrigin.mapOffsetYMin).toBe(-(20 - 8));

    const slid = solveMissionLayout(
      baseInput({ ...shared, overrides: { mapScale: 1, mapOffsetX: 0, legendAlongOffset: 50 } }),
    );
    // legend tier = 20 + 50 = 70 (still < map tier 300) -> upwardRoom = 70,
    // strictly more than the origin case's 20 - the slid-down legend can
    // claim more upward room than it could flush at the top of the map's
    // edge, exactly because its own topOffset grew with the slide.
    expect(slid.mapOffsetYMin).toBe(-(70 - 8));
    expect(slid.mapOffsetYMin).toBeLessThan(atOrigin.mapOffsetYMin);
  });

  it('never goes positive and still honors COLUMN_GAP_SAFETY with a legend present', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 300,
        mapNativeHeight: 300,
        legendPosition: 'right',
        legendEntryCount: 3,
        edgeSpansNative: fullSpans(300, 300),
        columnTextRightOfLeft: null,
        columnTextLeftOfRight: null,
        columnGapLeft: 5,
        columnGapRight: 5,
        overrides: { mapScale: 1, mapOffsetX: 0 },
      }),
    );
    // Both elements' gapAbove is a constant 5, below COLUMN_GAP_SAFETY (8)
    // even before adding either topOffset, so both tiers clamp to 0.
    expect(result.mapOffsetYMin).toBe(0);
  });
});

describe('bug 1 regression: legendAlongExtent exposes the along limit actually in force', () => {
  it('equals the raw edge span when the span cap is honored (no yield)', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(640, 640),
        overrides: { mapScale: 1 },
      }),
    );
    expect(result.legendAlongExtent).toBe(result.edgeSpans.right.length);
  });

  it('equals the escalated value when the span cap has yielded', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 644,
        availableHeight: 504,
        mapNativeWidth: 384,
        mapNativeHeight: 384,
        legendPosition: 'bottom',
        legendEntryCount: 6,
        edgeSpansNative: { ...fullSpans(384, 384), bottom: { start: 0, length: 128 } },
      }),
    );
    expect(result.legendAlongExtent).toBeGreaterThan(result.edgeSpans.bottom.length);
    // And it's the value the rendered grid was actually solved against -
    // resolveLegendGrid never picks more columns than legendAlongCap allows,
    // so the rendered legendWidth must fit within it (for a horizontal
    // legend, width is the along axis).
    expect(result.legendWidth).toBeLessThanOrEqual(result.legendAlongExtent + 1);
  });
});

describe('mapOffsetX (dragging the map+legend block within its own leftover width)', () => {
  it('defaults to centered (half the leftover width) when unset', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 640,
        mapNativeWidth: 300,
        mapNativeHeight: 600,
        legendPosition: 'right',
        legendEntryCount: 0,
        edgeSpansNative: fullSpans(300, 600),
        overrides: { mapScale: 1 },
      }),
    );
    // No legend, no diagram - blockWidth is just mapW (300); leftoverW =
    // 700 - 300 = 400, centered = 200. Meaningful for any legend position,
    // not just 'top' (the old column-gap-docking-only behavior).
    expect(result.mapOffsetX).toBe(200);
    expect(result.mapOffsetXMax).toBe(400);
  });

  it('clamps an explicit override to the actual leftover width', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 640,
        mapNativeWidth: 300,
        mapNativeHeight: 600,
        legendPosition: 'right',
        legendEntryCount: 0,
        edgeSpansNative: fullSpans(300, 600),
        overrides: { mapScale: 1, mapOffsetX: 100000 },
      }),
    );
    expect(result.mapOffsetX).toBe(result.mapOffsetXMax);
  });
});

describe('mapOffsetYMin (upward drag room borrowed from empty column-gap space)', () => {
  // A 300x300 map dragged (via mapOffsetX) to sit at [300, 600] within a
  // 700px-wide row, so which side of a given column text edge it falls on
  // is fully controlled by the test. columnTextRightOfLeft/
  // columnTextLeftOfRight are set to the SAME value in each case here (no
  // padding-overlap knife-edge under test in this block - that's covered
  // separately below) to reproduce the old single-split-line behavior
  // exactly.
  const shared: Partial<LayoutInput> = {
    contentWidth: 700,
    availableHeight: 900,
    mapNativeWidth: 300,
    mapNativeHeight: 300,
    legendPosition: 'right',
    legendEntryCount: 0,
    edgeSpansNative: fullSpans(300, 300),
    overrides: { mapScale: 1, mapOffsetX: 300 },
  };

  it('uses the smaller of the two gaps when the block straddles the column split', () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: 450, columnTextLeftOfRight: 450, columnGapLeft: 200, columnGapRight: 100 }),
    );
    expect(result.mapOffsetYMin).toBe(-(100 - 8));
  });

  it("uses the left column's gap alone when the block sits entirely left of the split", () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: 700, columnTextLeftOfRight: 700, columnGapLeft: 200, columnGapRight: 100 }),
    );
    expect(result.mapOffsetYMin).toBe(-(200 - 8));
  });

  it("uses the right column's gap alone when the block sits entirely right of the split", () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: 100, columnTextLeftOfRight: 100, columnGapLeft: 200, columnGapRight: 100 }),
    );
    expect(result.mapOffsetYMin).toBe(-(100 - 8));
  });

  it('conservatively uses the smaller gap when the column text edges are null (not yet measured)', () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: null, columnTextLeftOfRight: null, columnGapLeft: 200, columnGapRight: 100 }),
    );
    expect(result.mapOffsetYMin).toBe(-(100 - 8));
  });

  it('is 0 when both column gaps are 0', () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: 450, columnTextLeftOfRight: 450, columnGapLeft: 0, columnGapRight: 0 }),
    );
    expect(result.mapOffsetYMin).toBe(0);
  });

  it('never goes positive - a gap smaller than COLUMN_GAP_SAFETY still clamps to exactly 0', () => {
    const result = solveMissionLayout(
      baseInput({ ...shared, columnTextRightOfLeft: 450, columnTextLeftOfRight: 450, columnGapLeft: 5, columnGapRight: 5 }),
    );
    expect(result.mapOffsetYMin).toBe(0);
  });

  // Bug B regression: a block whose left edge sits inside a column's own
  // padding (a few px left of the raw column BOX split) but still right of
  // that column's real TEXT edge - i.e. only overlapping blank padding, not
  // any actual content - must be charged only the OTHER column's gap, not
  // be treated as straddling both. Mirrors the real reported case: a
  // top-legend block that overlapped a column's box by 5px, comfortably
  // inside that column's 10px padding, yet was wrongly charged that
  // column's (tiny) gap instead of the empty other column's (big) one.
  //
  // Column box split at 350 (unused directly by gapAbove, just narrative);
  // left column's own 10px padding puts its real text edge at 340, right
  // column's own 10px padding puts its real text edge at 360. Block is
  // [345, 645] (mapOffsetX 345, native map width 300 at scale 1).
  it("a block overlapping only a column's padding (not its text) is charged the other column's gap alone", () => {
    // blockL (345) is inside the left column's padding-only zone [340, 350]
    // - right of its real text edge (340), so no left-text overlap.
    // blockR (645) is well past the right column's real text edge (360),
    // a genuine overlap - only the right column's (big) gap should apply.
    const result = solveMissionLayout(
      baseInput({
        ...shared,
        overrides: { mapScale: 1, mapOffsetX: 345 },
        columnTextRightOfLeft: 340,
        columnTextLeftOfRight: 360,
        columnGapLeft: 20, // left column still full of text - tiny gap
        columnGapRight: 300, // right column mostly empty - big gap
      }),
    );
    expect(result.mapOffsetYMin).toBe(-(300 - 8));
  });

  it("a block that genuinely overlaps the left column's text is still charged the smaller (left) gap", () => {
    // blockL (335) is now left of the left column's real text edge (340) -
    // a genuine text overlap, so the straddle case applies and the smaller
    // (left) gap must still be charged, not the big right gap.
    const result = solveMissionLayout(
      baseInput({
        ...shared,
        overrides: { mapScale: 1, mapOffsetX: 335 },
        columnTextRightOfLeft: 340,
        columnTextLeftOfRight: 360,
        columnGapLeft: 20,
        columnGapRight: 300,
      }),
    );
    expect(result.mapOffsetYMin).toBe(-(20 - 8));
  });
});

describe('mapOffsetY has no effect on sizing (position is fully separated from size)', () => {
  it('produces identical mapScale/legendWidth/legendHeight/legendColumns whether mapOffsetY is 0 or dragged far negative', () => {
    const shared: Partial<LayoutInput> = {
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendPosition: 'right',
      legendEntryCount: 6,
      edgeSpansNative: fullSpans(640, 640),
      columnTextRightOfLeft: 350,
      columnTextLeftOfRight: 350,
      columnGapLeft: 500,
      columnGapRight: 500,
    };
    const atZero = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: 0 } }));
    const draggedUp = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: -10000 } }));
    expect(draggedUp.mapScale).toBe(atZero.mapScale);
    expect(draggedUp.legendWidth).toBe(atZero.legendWidth);
    expect(draggedUp.legendHeight).toBe(atZero.legendHeight);
    expect(draggedUp.legendColumns).toBe(atZero.legendColumns);
  });

  it('clamps an explicit mapOffsetY override to [mapOffsetYMin, mapOffsetYMax]', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 300,
        mapNativeHeight: 300,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(300, 300),
        overrides: { mapOffsetY: 100000 },
      }),
    );
    expect(result.mapOffsetY).toBe(result.mapOffsetYMax);
  });

  it('defaults to flush-at-the-top (0) rather than centered, matching the pre-existing plain top-down flow', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 300,
        mapNativeHeight: 300,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(300, 300),
      }),
    );
    expect(result.mapOffsetY).toBe(0);
    expect(result.mapOffsetYMax).toBeGreaterThan(0);
  });
});

describe('maxMapScale extended ceiling (dragging the block up frees vertical room a manual resize may claim)', () => {
  // A 640x640 map with a tight 300px availableHeight (H = 260) so the scale
  // ceiling is height-bound, not width-bound (contentWidth 640 exactly
  // matches the map's native width) - isolating this block's assertions from
  // the (separately tested) width-budget dynamics. No legend/diagram, so
  // `evaluate`'s height is exactly mapH - the simplest case that still
  // exercises the H-vs-(H+upwardShift) budget swap end to end.
  const shared: Partial<LayoutInput> = {
    contentWidth: 640,
    availableHeight: 300,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendEntryCount: 0,
    edgeSpansNative: fullSpans(640, 640),
    columnGapLeft: 200,
    columnGapRight: 200,
  };

  it('grows maxMapScale when the block is dragged up with real column-gap room, while the auto mapScale stays identical', () => {
    const atZero = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: 0 } }));
    const draggedUp = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: -100 } }));
    expect(draggedUp.maxMapScale).toBeGreaterThan(atZero.maxMapScale);
    // The load-bearing invariant this fix must not break: no mapScale
    // override present, so the AUTO scale must stay pinned to the
    // un-widened ceiling regardless of upwardShift.
    expect(draggedUp.mapScale).toBe(atZero.mapScale);
  });

  it('lets a mapScale override above the un-shifted ceiling actually take effect once the block is dragged up', () => {
    // 0.5 sits between the un-shifted ceiling (~0.406 = 260/640) and the
    // shifted one (~0.5625 = (260+100)/640) - too big to fit before the
    // drag, comfortably in range after it.
    const unshifted = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: 0, mapScale: 0.5 } }));
    const shifted = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: -100, mapScale: 0.5 } }));
    expect(shifted.mapScale).toBeGreaterThan(unshifted.mapScale);
    expect(shifted.mapScale).toBeCloseTo(0.5, 2);
  });

  it('bounds upwardShift by the LARGER of the two column gaps - a wildly negative mapOffsetY does not inflate the ceiling past H + max(gapL, gapR)', () => {
    const smallGaps: Partial<LayoutInput> = { ...shared, columnGapLeft: 20, columnGapRight: 15 };
    const unshifted = solveMissionLayout(baseInput({ ...smallGaps, overrides: { mapOffsetY: 0 } }));
    const wildlyDragged = solveMissionLayout(baseInput({ ...smallGaps, overrides: { mapOffsetY: -10000 } }));

    expect(wildlyDragged.maxMapScale).toBeGreaterThan(unshifted.maxMapScale);

    const H = smallGaps.availableHeight! - SECTION_VERTICAL_CHROME;
    const maxGap = Math.max(20, 15);
    const theoreticalCeiling = Math.min(smallGaps.contentWidth! / smallGaps.mapNativeWidth!, (H + maxGap) / smallGaps.mapNativeHeight!);
    // The 100-step scan can undershoot the true continuous max slightly but
    // must never OVERshoot it - a small positive slack covers scan
    // resolution, not a loophole for the ceiling to exceed the bound.
    expect(wildlyDragged.maxMapScale).toBeLessThanOrEqual(theoreticalCeiling + 0.01);
  });

  it('leaves maxMapScale unchanged from today when mapOffsetY is absent/positive, or both column gaps are 0/null', () => {
    const baseline = solveMissionLayout(baseInput(shared)); // no overrides at all

    const explicitZero = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: 0 } }));
    expect(explicitZero.maxMapScale).toBe(baseline.maxMapScale);

    const positive = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetY: 50 } }));
    expect(positive.maxMapScale).toBe(baseline.maxMapScale);

    const noGapsShared: Partial<LayoutInput> = { ...shared, columnGapLeft: 0, columnGapRight: 0 };
    const noGapsBaseline = solveMissionLayout(baseInput(noGapsShared));
    const noGapsDragged = solveMissionLayout(baseInput({ ...noGapsShared, overrides: { mapOffsetY: -500 } }));
    expect(noGapsDragged.maxMapScale).toBe(noGapsBaseline.maxMapScale);

    const nullGapsShared: Partial<LayoutInput> = { ...shared, columnGapLeft: null, columnGapRight: null };
    const nullGapsDragged = solveMissionLayout(baseInput({ ...nullGapsShared, overrides: { mapOffsetY: -500 } }));
    // null gaps behave the same as explicit 0 gaps (columnGapLeft/Right ?? 0).
    expect(nullGapsDragged.maxMapScale).toBe(noGapsBaseline.maxMapScale);
  });
});

describe('legendAlongOffset (sliding the legend along the map edge it is attached to)', () => {
  it('defaults to the attached span start when undragged', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(640, 640),
      }),
    );
    expect(result.legendAlongOffset).toBe(result.edgeSpans.right.start);
    expect(result.legendAlongOffsetMin).toBe(result.edgeSpans.right.start);
  });

  it("gives a side legend room to slide vertically when it's shorter than the span, none when there is no legend at all", () => {
    const shortLegend = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(640, 640),
        overrides: { mapScale: 1 },
      }),
    );
    expect(shortLegend.legendAlongOffsetMax).toBeGreaterThan(shortLegend.legendAlongOffsetMin);

    const noEntries = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 0,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(640, 640),
      }),
    );
    expect(noEntries.legendAlongOffsetMax).toBe(0);
    expect(noEntries.legendAlongOffsetMin).toBe(0);
  });

  it('clamps an explicit override to legendAlongOffsetMax', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(640, 640),
        overrides: { mapScale: 1, legendAlongOffset: 100000 },
      }),
    );
    expect(result.legendAlongOffset).toBe(result.legendAlongOffsetMax);
  });

  it('gives a top/bottom legend room to slide horizontally when narrower than the span', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'bottom',
        edgeSpansNative: fullSpans(640, 640),
        overrides: { mapScale: 1 },
      }),
    );
    expect(result.legendAlongOffsetMax).toBeGreaterThan(result.legendAlongOffsetMin);
    expect(result.legendAlongOffsetMax).toBe(result.mapWidth - (result.legendWidth ?? 0));
  });
});

describe('Bug A regression: measuredLegendAlong clamps legendAlongOffsetMax against the REAL legend size, not the estimate', () => {
  // A 640x640 map (fullSpans) with a 6-entry right legend: solveLegendBox
  // picks 1 column x 6 rows at this along-limit, estimating legendHeight =
  // 6 * ITEM_ROW_HEIGHT (90) = 540px. The estimate is deliberately
  // conservative (see LEGEND_CHROME_HEIGHT's own comment) - a real legend
  // routinely renders shorter, e.g. 300px here.
  const shared: Partial<LayoutInput> = {
    contentWidth: 700,
    availableHeight: 900,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendEntryCount: 6,
    legendPosition: 'right',
    edgeSpansNative: fullSpans(640, 640),
    overrides: { mapScale: 1 },
  };

  it('bases legendAlongOffsetMax on the measurement when it is SMALLER than the estimate', () => {
    const result = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: 300 }));
    // The along-offset drag must be able to reach flush with the span's own
    // end using the REAL rendered size, not stop short against the
    // (larger) estimate.
    expect(result.legendAlongOffsetMax + 300).toBe(result.legendAlongOffsetMin + result.legendAlongExtent);
  });

  it('falls back to the old estimate-based value when measuredLegendAlong is null (not yet measured)', () => {
    const withMeasurement = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: 300 }));
    const withoutMeasurement = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: null }));
    // The measured (300px) legend is smaller than the estimate
    // (legendHeight, 540px), so clamping against the real size grants MORE
    // travel (a larger offsetMax) than the estimate-based fallback did.
    expect(withMeasurement.legendAlongOffsetMax).toBeGreaterThan(withoutMeasurement.legendAlongOffsetMax);
    expect(withoutMeasurement.legendAlongOffsetMax).toBe(
      withoutMeasurement.legendAlongOffsetMin + withoutMeasurement.legendAlongExtent - withoutMeasurement.legendHeight,
    );
  });

  it('never changes mapScale, legendWidth, legendHeight, or legendColumns - loop-safety guarantee', () => {
    const withoutMeasurement = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: null }));
    const withMeasurement = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: 300 }));
    const withLargeMeasurement = solveMissionLayout(baseInput({ ...shared, measuredLegendAlong: 100000 }));
    for (const result of [withMeasurement, withLargeMeasurement]) {
      expect(result.mapScale).toBe(withoutMeasurement.mapScale);
      expect(result.legendWidth).toBe(withoutMeasurement.legendWidth);
      expect(result.legendHeight).toBe(withoutMeasurement.legendHeight);
      expect(result.legendColumns).toBe(withoutMeasurement.legendColumns);
    }
  });
});

describe('legend pinning (moving/resizing the map leaves an already-sized legend alone)', () => {
  const entryCount = 8;
  const shared: Partial<LayoutInput> = {
    contentWidth: 2000,
    availableHeight: 2000,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendPosition: 'right',
    legendEntryCount: entryCount,
    edgeSpansNative: fullSpans(640, 640),
  };

  it('an un-pinned (auto) legend still recolumns as mapScale changes - pre-existing behavior, unaffected', () => {
    const big = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    const small = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 0.3 } }));
    expect(big.legendPinned).toBe(false);
    expect(small.legendPinned).toBe(false);
    expect(small.legendColumns).not.toBe(big.legendColumns);
    expect(small.legendHeight).not.toBe(big.legendHeight);
  });

  it('resizing the map (mapScale override) leaves an already-pinned legend untouched, AS LONG AS the new edge span still fits it', () => {
    // Capture the auto grid at scale 1 (as MissionLayoutEditor's map-resize
    // handler does at pointerdown) and pin the legend to it, then shrink the
    // map only MODESTLY via a further mapScale override - the pinned height
    // (2 columns x 4 rows x ITEM_ROW_HEIGHT 90 = 360px: maxRows =
    // floor(640/90) = 7, so 8 entries need ceil(8/7) = 2 columns) still
    // comfortably fits within the new (slightly shorter) edge span, so it
    // renders byte-identical to how it looked the instant it was pinned.
    // This is the part of "pinning" that survives the
    // legend-always-within-the-map-edges revert (see the next test for the
    // part that doesn't).
    //
    // Pins via `legendWidth` now, not `legendHeight` - see missionLayout.ts's
    // `legendPinned`/MissionLayoutEditor's `pinLegend`: a SIDE legend's along
    // axis (height) is no longer an independent input at all, it always
    // falls out of the (width-driven) column count, so "pin the legend"
    // means "pin its width" for BOTH orientations now.
    const autoAtScale1 = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    const pinnedThenModestlyShrunk = solveMissionLayout(
      baseInput({ ...shared, overrides: { mapScale: 0.98, legendWidth: autoAtScale1.legendWidth } }),
    );
    expect(pinnedThenModestlyShrunk.legendPinned).toBe(true);
    expect(pinnedThenModestlyShrunk.legendHeight).toBe(autoAtScale1.legendHeight);
    expect(pinnedThenModestlyShrunk.legendColumns).toBe(autoAtScale1.legendColumns);
  });

  it('resizing the map DRASTICALLY no longer re-clamps an already-pinned legend - the MAP is clamped up to the legend\'s own floor instead (REVERSED)', () => {
    // REVERSAL, recorded plainly per this codebase's own convention of
    // documenting reversals rather than silently rewriting history: this
    // test used to assert that drastically shrinking the map (via a
    // mapScale override) pulled an already-pinned legend's rendered height
    // back DOWN to fit the new, shorter edge span - "legend movement and
    // sizing should always be limited to the map edges," pinned or not (see
    // legend-layout-editor.md's pinning section, and legend-sizing.md's
    // along-axis-cap section). That was deliberate and correct at the time,
    // but it meant a manual MAP resize could still visibly shrink/re-column
    // an already-pinned legend under the user's hand - a narrower
    // reincarnation of the exact "legend flashes/reflows while you resize
    // the map" bug the pinning machinery was originally built to stop (see
    // legend-layout-editor.md's header section). The user asked for the
    // OPPOSITE trade instead: only a manual resize of a THING changes THAT
    // thing's size - so now the MAP refuses to shrink below the scale at
    // which the attached edge's own span would re-clamp the pinned legend
    // smaller than it was pinned to (missionLayout.ts's
    // `legendFloorScale`/`sFloor` - see that file's own comments for the
    // proof this can't reopen the original scan-time feedback-loop bug).
    //
    // So: requesting mapScale 0.3 on a legend pinned (via `legendWidth` now,
    // see the previous test's own note on that) to the auto-at-scale-1
    // height (360px, see that test's own note on the 2-column/4-row shape)
    // no longer renders at 0.3 at all - it's clamped UP to minMapScale (the
    // exported sFloor, here 360/640 = 0.5625), and the legend's
    // height/columns/width stay BYTE-IDENTICAL to what they were pinned to,
    // never re-clamped down. `legendPinned` still does its other, unchanged
    // job too: the pinned legend's grid is untouched throughout, exactly as
    // before this test's own rewrite.
    const autoAtScale1 = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    const pinnedThenDrasticallyShrunk = solveMissionLayout(
      baseInput({ ...shared, overrides: { mapScale: 0.3, legendWidth: autoAtScale1.legendWidth } }),
    );
    expect(pinnedThenDrasticallyShrunk.legendPinned).toBe(true);
    // Clamped UP to the floor, not honored at the requested (smaller) 0.3.
    expect(pinnedThenDrasticallyShrunk.mapScale).toBeGreaterThan(0.3);
    expect(pinnedThenDrasticallyShrunk.mapScale).toBe(pinnedThenDrasticallyShrunk.minMapScale);
    expect(pinnedThenDrasticallyShrunk.minMapScale).toBeCloseTo(autoAtScale1.legendHeight / shared.mapNativeHeight!, 5);
    // The legend itself never moved - byte-identical to what it was pinned to.
    expect(pinnedThenDrasticallyShrunk.legendHeight).toBe(autoAtScale1.legendHeight);
    expect(pinnedThenDrasticallyShrunk.legendColumns).toBe(autoAtScale1.legendColumns);
    expect(pinnedThenDrasticallyShrunk.legendWidth).toBe(autoAtScale1.legendWidth);
  });

  it('moving the map (offset only, no scale change) never touches a pinned legend\'s size either', () => {
    // Pins via legendWidth (the away axis for a side legend) now - see the
    // earlier tests' own note on why legendHeight no longer pins anything.
    const pinned = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 0.5, legendWidth: 300 } }));
    const movedToo = solveMissionLayout(
      baseInput({ ...shared, overrides: { mapScale: 0.5, legendWidth: 300, mapOffsetX: 40, mapOffsetY: 40 } }),
    );
    expect(movedToo.legendColumns).toBe(pinned.legendColumns);
    expect(movedToo.legendHeight).toBe(pinned.legendHeight);
    expect(movedToo.legendWidth).toBe(pinned.legendWidth);
  });

  it('an EXPLICITLY set map scale is not perturbed by modestly resizing an already-pinned legend', () => {
    // Once the user has manually resized the map (overrides.mapScale set),
    // that chosen size is honored exactly as long as it still fits - a
    // later, modest legend resize (still comfortably within maxMapScale)
    // must not silently perturb it. Pins via legendWidth (200, then 400) -
    // both comfortably keep legendFloorScale well under the pinned mapScale
    // of 1, so mapScale never moves.
    const a = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 200 } }));
    const b = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 400 } }));
    expect(a.mapScale).toBe(1);
    expect(b.mapScale).toBe(1);
    expect(a.mapWidth).toBe(b.mapWidth);
  });

  it('a still-AUTO map (never manually resized) shrinks only as much as needed to keep a much-wider pinned legend from overflowing the page', () => {
    // This is NOT "the map auto-resizes when the legend is dragged" (the
    // behavior being removed) - it's the pre-existing "never produce an
    // impossible/overflowing layout" guarantee (see solveMissionLayout's
    // own header comment on overrides being "clamped on read") now also
    // applying to a legend that has become a fixed size: since the pinned
    // footprint no longer depends on mapScale at all, there is no feedback
    // loop (the thing "the map always wins" was invented to prevent, see
    // the postage-stamp-map regression above) - just a one-time budget
    // check, the same as accounting for any other fixed-size neighbor.
    const tight = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 2000,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendPosition: 'right',
        legendEntryCount: 4,
        edgeSpansNative: fullSpans(640, 640),
        overrides: { legendWidth: 500 },
      }),
    );
    expect(tight.legendPinned).toBe(true);
    expect(tight.mapWidth + MAP_LEGEND_GAP + (tight.legendWidth ?? 0)).toBeLessThanOrEqual(701);
  });

  it('maxMapScale (the resize grip ceiling) reserves room for a pinned legend\'s FIXED width - a wider pinned legend lowers the ceiling', () => {
    const withWideLegend = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 2000,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendPosition: 'right',
        legendEntryCount: 4,
        edgeSpansNative: fullSpans(640, 640),
        overrides: { legendWidth: 500 },
      }),
    );
    const withNarrowLegend = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 2000,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendPosition: 'right',
        legendEntryCount: 4,
        edgeSpansNative: fullSpans(640, 640),
        overrides: { legendWidth: 130 },
      }),
    );
    expect(withWideLegend.legendPinned).toBe(true);
    expect(withNarrowLegend.legendPinned).toBe(true);
    expect(withWideLegend.maxMapScale).toBeLessThan(withNarrowLegend.maxMapScale);
  });

  it('moving the map is bounded by how much room a pinned legend leaves - a wider pinned legend shrinks mapOffsetXMax', () => {
    const withWideLegend = solveMissionLayout(
      baseInput({
        contentWidth: 900,
        availableHeight: 2000,
        mapNativeWidth: 400,
        mapNativeHeight: 400,
        legendPosition: 'right',
        legendEntryCount: 4,
        edgeSpansNative: fullSpans(400, 400),
        overrides: { mapScale: 1, legendWidth: 500 },
      }),
    );
    const withNarrowLegend = solveMissionLayout(
      baseInput({
        contentWidth: 900,
        availableHeight: 2000,
        mapNativeWidth: 400,
        mapNativeHeight: 400,
        legendPosition: 'right',
        legendEntryCount: 4,
        edgeSpansNative: fullSpans(400, 400),
        overrides: { mapScale: 1, legendWidth: 130 },
      }),
    );
    expect(withWideLegend.mapOffsetXMax).toBeLessThan(withNarrowLegend.mapOffsetXMax);
  });

  it('mapOffsetYMax accounts for a side legend taller than the map itself (blockHeight = max(mapH, legendHeight))', () => {
    // NOTE: this no longer uses a PINNED legend (no legendWidth/legendHeight
    // override) - see legend-layout-editor.md's pinning section: pinning
    // forces usedPageEscalation to false (a pinned legend's fixed footprint
    // makes the two-pass search's "with escalation" and "without" passes
    // identical, so escalation past the map's own extent can never win for a
    // PINNED legend any more - the span cap is always in force, at most tier
    // 2 (the map's own full along-axis extent), which for a side legend is
    // literally mapH, never taller). A legend taller than the map is instead
    // constructed here the same way "bug 3 regression"/"two-pass
    // page-escalation gate" do it above: a narrow map + enough entries that
    // even the map's own full extent can't hold them within the away
    // (width) room, so the genuinely-crushed-without-it two-pass gate
    // escalates to the page's own vertical budget. blockHeight's own formula
    // (Math.max(mapH, legendHeight)) is unaffected by pinning either way -
    // this just needs a scenario where it's actually exercised.
    const result = solveMissionLayout(
      baseInput({
        // contentWidth (W) is the AWAY-axis budget for a side legend, with
        // NO SECTION_VERTICAL_CHROME term subtracted (unlike H) - so to
        // mirror "bug 3 regression"'s away budget of availableHeight(400) -
        // SECTION_VERTICAL_CHROME(40) = 360 exactly, contentWidth is set
        // directly to 360, not 400 (was 430/470 before the width-constant
        // retune - see "bug 3 regression"'s own fixture comment for why
        // those values stopped genuinely crushing the map).
        contentWidth: 360,
        availableHeight: 684,
        mapNativeWidth: 384,
        mapNativeHeight: 384,
        legendPosition: 'right',
        legendEntryCount: 6,
        edgeSpansNative: { ...fullSpans(384, 384), right: { start: 0, length: 128 } },
      }),
    );
    expect(result.mapScale).toBeGreaterThan(result.minMapScale);
    expect(result.legendHeight).toBeGreaterThan(result.mapHeight);
    const blockAvailableH = 684 - SECTION_VERTICAL_CHROME;
    expect(result.mapOffsetYMax).toBeCloseTo(blockAvailableH - result.legendHeight, 0);
  });

  // --- Always hug (both axes) - resolveLegendGrid's rewrite ---------------
  // The tests below are new: they exercise resolveLegendGrid's own rewrite
  // directly (via solveMissionLayout, its only real caller) rather than the
  // pinning/floor-scale machinery the rest of this describe block is about.
  // This REPLACES a since-removed "free (continuous) sizing" trio that
  // tested the OPPOSITE contract (raw dragged px, verbatim, on both axes) -
  // that feature is reversed now: the box always hugs whatever grid the
  // requested WIDTH resolves to, on BOTH axes, never the raw px request
  // itself - see resolveLegendGrid's own doc comment and legend-sizing.md.
  // `shared` (entryCount 8, a 640x640 native map, full spans) is reused
  // unchanged - contentWidth/availableHeight (2000 each) are generous
  // enough that neither axis ever gets crushed, so every test below is
  // purely about resolveLegendGrid's own column/content-size math, not the
  // scale scan.

  it('an overridden width resolves to a column count, and legendWidth/legendHeight report EXACTLY that grid\'s content size - never the raw request', () => {
    // 250 is not a multiple of COLUMN_WIDTH (75) plus LEGEND_CHROME_WIDTH
    // (37) for any column count - colsW = round((250-37)/75) = round(2.84)
    // = 3 columns, 3 rows (ceil(8/3)) - so the reported width/height must be
    // the EXACT content size of a 3-column/3-row grid, not 250 verbatim (the
    // old "free (continuous) sizing" behavior this reverses) and not some
    // other column count's content size either.
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 250 } }));
    expect(result.legendPinned).toBe(true);
    expect(result.legendColumns).toBe(3);
    expect(result.legendWidth).toBe(3 * COLUMN_WIDTH + LEGEND_CHROME_WIDTH); // 262, not 250
    expect(result.legendHeight).toBe(3 * ITEM_ROW_HEIGHT); // 228
  });

  it('a legend never reports a size larger than its own resolved grid - the box structurally always hugs its content', () => {
    // 290 rounds DOWN to 3 columns (colsW = round((290-37)/75) = round(3.37)
    // = 3) - under the old "free (continuous)" behavior this would have
    // rendered a 290px-wide box with a visible ~28px blank band between the
    // 3rd column and the box's own right edge (exactly the reported bug:
    // "huge blank space... not adjusting to the inner elements tightly").
    // Now there is no such band: the reported width IS the 3-column content
    // size, strictly less than the 290px that was actually requested.
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 290 } }));
    const expectedColumns = Math.round((290 - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH);
    expect(expectedColumns).toBe(3);
    expect(result.legendColumns).toBe(expectedColumns);
    expect(result.legendWidth).toBe(expectedColumns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH);
    expect(result.legendWidth).toBeLessThan(290);
    const rows = Math.ceil(8 / expectedColumns);
    expect(result.legendHeight).toBe(rows * ITEM_ROW_HEIGHT);
  });

  it('overrides.legendHeight changes nothing at all any more - the field is no longer read', () => {
    const withoutHeight = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 250 } }));
    const withHeight = solveMissionLayout(
      baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 250, legendHeight: 9999 } }),
    );
    expect(withHeight).toEqual(withoutHeight);
  });

  it('colsW round-trips: feeding a resolved legendWidth back in reproduces the same legendColumns', () => {
    // MissionLayoutEditor's corner-resize handle re-anchors its next drag
    // gesture from `layout.legendWidth` (handleLegendCornerResizePointerDown's
    // `startWidth` fallback) - if a resolved legendWidth didn't round-trip
    // back to the same column count, the legend would visibly re-column the
    // instant a second, unrelated drag gesture began. Sweep a range of RAW
    // requested widths, resolving each once, then feeding the RESULT's own
    // legendWidth back in as a second request - including one that resolves
    // to 10+ columns, exactly where the OLD over-estimating COLUMN_WIDTH/
    // LEGEND_CHROME_WIDTH constants (78/46, before this file's retune to the
    // exact 75/37) could accumulate enough error across many columns to
    // flip the round-tripped count. A generous legendEntryCount (40) keeps
    // every requested width below entryCount, so `columns` is never itself
    // limited by how many entries there are to place.
    const manyEntries: Partial<LayoutInput> = { ...shared, legendEntryCount: 40 };
    for (const requested of [130, 200, 260, 400, 600, 900, 1150]) {
      const first = solveMissionLayout(baseInput({ ...manyEntries, overrides: { mapScale: 1, legendWidth: requested } }));
      const second = solveMissionLayout(
        baseInput({ ...manyEntries, overrides: { mapScale: 1, legendWidth: first.legendWidth } }),
      );
      expect(second.legendColumns).toBe(first.legendColumns);
      expect(second.legendWidth).toBe(first.legendWidth);
    }
    // Sanity: the sweep really did reach 10+ columns at its top end.
    const largest = solveMissionLayout(baseInput({ ...manyEntries, overrides: { mapScale: 1, legendWidth: 1150 } }));
    expect(largest.legendColumns).toBeGreaterThanOrEqual(10);
  });
});

describe("legend-driven map scale floor (new: the map may never shrink below a pinned legend's own along-extent)", () => {
  // Same shared shape the "legend pinning" describe block above uses -
  // generous room (2000x2000) so maxMapScale/autoCeiling is never itself the
  // constraint here; these tests are specifically about the FLOOR
  // (legendFloorScale/sFloor), not the ordinary auto-fit ceiling.
  const shared: Partial<LayoutInput> = {
    contentWidth: 2000,
    availableHeight: 2000,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendPosition: 'right',
    legendEntryCount: 8,
    edgeSpansNative: fullSpans(640, 640),
  };

  it('sweeping mapScale overrides across the full range (1.0 -> 0.05) leaves a pinned legend\'s grid completely invariant', () => {
    // This is the headline behavior the whole task exists to fix: dragging
    // the map's resize handle all the way down used to visibly re-column/
    // shrink an already-pinned legend (legendAlongCap re-derived from the
    // SCALED, now-tiny span). Now the MAP refuses to shrink below the
    // legend's own floor instead, so the legend's grid never moves at any
    // point across the sweep, no matter how small a scale is requested.
    // Pins via legendWidth (the away axis for a side legend) - see the
    // "legend pinning" describe block's own note on why legendHeight no
    // longer pins anything.
    const autoAtScale1 = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    for (const requested of [1, 0.8, 0.6, 0.4, 0.2, 0.1, 0.05]) {
      const result = solveMissionLayout(
        baseInput({ ...shared, overrides: { mapScale: requested, legendWidth: autoAtScale1.legendWidth } }),
      );
      expect(result.legendPinned).toBe(true);
      expect(result.legendHeight).toBe(autoAtScale1.legendHeight);
      expect(result.legendColumns).toBe(autoAtScale1.legendColumns);
      expect(result.legendWidth).toBe(autoAtScale1.legendWidth);
      // The map itself is clamped up to (at least) the floor rather than
      // honoring whatever tiny scale was requested, for every value swept.
      expect(result.mapScale).toBeGreaterThanOrEqual(result.minMapScale);
    }
  });

  it('minMapScale equals pinnedAlong / the native attached span for a pinned legend, and stays the plain MIN_MAP_RENDER_SIZE floor for an un-pinned one', () => {
    // `legendWidth` is now the ONLY override MissionLayoutEditor ever
    // writes to pin a legend, for either orientation (see the "legend
    // pinning" describe block's own note, and handleMapResizePointerDown's
    // `pinLegend` in MissionLayoutEditor.tsx). A side legend's along axis
    // (height) is no longer independently settable at all - it always
    // falls out of the (width-driven) column count - so to reproduce a
    // pinned along-extent of 360px (2 columns x 4 rows x ITEM_ROW_HEIGHT
    // 90), request the WIDTH that resolves to exactly 2 columns: colsW =
    // round((w-37)/75) = 2 for w = 187 (2*75+37, the 2-column content width
    // itself - see the "always hug" describe block above for why requesting
    // the exact content width is what round-trips cleanly). `pinnedAlong`
    // (the SCAN's own fixed footprint) is exactly this resolved 360, so the
    // floor scale (360 / the native right span, 640) is exact and
    // resolution-independent.
    const pinned = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 187 } }));
    expect(pinned.legendPinned).toBe(true);
    expect(pinned.legendColumns).toBe(2);
    expect(pinned.legendHeight).toBe(4 * 90);
    expect(pinned.minMapScale).toBeCloseTo(4 * 90 / 640, 5);

    const unpinned = solveMissionLayout(baseInput({ ...shared, overrides: {} }));
    expect(unpinned.legendPinned).toBe(false);
    // sMin === MIN_MAP_RENDER_SIZE / max(nativeWidth, nativeHeight), unaffected.
    expect(unpinned.minMapScale).toBeCloseTo(Math.min(1, 120 / 640), 5);
  });

  it('an UNSATISFIABLE floor is dropped entirely (all-or-nothing, not clamped to maxMapScale), leaving an explicit mapScale untouched', () => {
    // A right edge that's edge-flush for only 128 native px (same
    // narrow-span shape the "legend span enforcement" describe block above
    // uses) combined with a 6-entry legend PINNED (via legendWidth, the only
    // override that pins any more - see the previous test's own note) to
    // exactly one item column (legendWidth: MIN_SIDE_LEGEND_WIDTH, i.e.
    // LEGEND_CHROME_WIDTH + COLUMN_WIDTH = 112) quantizes to a 540px-tall
    // single column (6 rows * ITEM_ROW_HEIGHT 90) - implying a floor scale of
    // 540 / 128 = 4.21875, far more than this page can actually hold once
    // the map's own WIDTH (which also has to fit within contentWidth) is
    // accounted for.
    //
    // This is deliberately NOT a "clamp the floor down to maxMapScale"
    // case: doing that would turn a lower bound into a forced maximum,
    // inflating an explicitly-requested mapScale (1, below) all the way up
    // to maxMapScale in a doomed attempt to satisfy a floor that can never
    // actually be reached - a real regression caught while implementing
    // this fix (see missionLayout.ts's own `sFloor` comment for the
    // mapScale-1-inflated-to-2.89 worked example, and the cascading tier-2
    // legend escalation that inflation triggered as a side effect). The
    // correct behavior is ALL-OR-NOTHING: since the floor can't be
    // satisfied even at the ceiling, it's dropped entirely, falling back to
    // exactly the pre-floor behavior - mapScale resolves to the
    // (comfortably in-range) requested override, completely untouched by
    // the pinned legend's unsatisfiable demand.
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 2000,
        availableHeight: 2000,
        mapNativeWidth: 640,
        mapNativeHeight: 384,
        legendPosition: 'right',
        legendEntryCount: 6,
        edgeSpansNative: { ...fullSpans(640, 384), right: { start: 0, length: 128 } },
        overrides: { mapScale: 1, legendWidth: LEGEND_CHROME_WIDTH + COLUMN_WIDTH },
      }),
    );
    expect(result.legendPinned).toBe(true);
    // The floor was dropped - minMapScale falls back to the plain
    // MIN_MAP_RENDER_SIZE floor (sMin), not maxMapScale and nowhere near
    // the unsatisfiable 4.21875 the legend's pinned size would imply.
    expect(result.minMapScale).toBeCloseTo(Math.min(1, 120 / 640), 5);
    expect(result.minMapScale).toBeLessThan(result.maxMapScale);
    // The explicit override is honored exactly, never inflated toward the
    // ceiling.
    expect(result.mapScale).toBe(1);
    expect(result.mapScale).toBeLessThan(result.maxMapScale);
    // Still a valid, finite, non-overflowing layout.
    expect(Number.isFinite(result.mapScale)).toBe(true);
    expect(result.mapWidth).toBeLessThanOrEqual(2000);
    expect(result.mapHeight).toBeLessThanOrEqual(2000);
  });
});

describe("legendAlongOffsetMax is built from the raw edge span, not legendAlongCap, even once the cap has escalated past it", () => {
  it('collapses the along-drag range to zero once the legend has already escalated wider than the tiny span it is attached to', () => {
    // Reuses "bug 3 regression"'s own fixture: a narrow 384px map with a
    // 6-entry bottom legend and a tight vertical budget escalates the
    // along-axis CAP (legendAlongExtent) past the map's own width entirely
    // (see that describe block's "permits ... a legend wider than the map"
    // test) - but the legend is still only physically ATTACHED to a 128px
    // bottom span. Before this fix, legendAlongOffsetMax was built from that
    // escalated cap, which could let the legend slide well past the far end
    // of the tiles it's attached to (a legend visibly detached from the
    // map's own silhouette while still reporting itself "in bounds"). Now
    // it's built from the raw span instead, so a legend that has already
    // grown past the span (unavoidably, per the escalation above) has
    // nowhere left to legally slide - offsetMax collapses to offsetMin.
    // availableHeight 400, not 470 - see "bug 3 regression"'s own shared
    // fixture (this is a copy of it) for why 470 stopped genuinely crushing
    // the map once the width constants became exact.
    const shared: Partial<LayoutInput> = {
      contentWidth: 644,
      availableHeight: 400,
      mapNativeWidth: 384,
      mapNativeHeight: 384,
      legendPosition: 'bottom',
      legendEntryCount: 6,
      edgeSpansNative: { ...fullSpans(384, 384), bottom: { start: 0, length: 128 } },
    };
    const result = solveMissionLayout(baseInput(shared));
    // Sanity: reproduces the escalation this test depends on.
    expect(result.legendWidth).toBeGreaterThan(result.mapWidth);
    expect(result.legendAlongExtent).toBeGreaterThan(result.edgeSpans.bottom.length);
    // The raw-span-built offsetMax collapses to offsetMin - no slide room
    // left, since the legend already consumes more than the entire
    // edge-flush span on its own.
    expect(result.legendAlongOffsetMax).toBe(result.legendAlongOffsetMin);
    // Proves this is actually a DIFFERENT (smaller) value than what the
    // old legendAlongCap-based formula would have produced - the escalated
    // cap comfortably exceeds the legend's own rendered width, which would
    // have given a large, positive (wrong) amount of slide room instead.
    const oldFormulaWouldGive = result.legendAlongOffsetMin + result.legendAlongExtent - (result.legendWidth ?? 0);
    expect(oldFormulaWouldGive).toBeGreaterThan(result.legendAlongOffsetMax);
  });
});

describe('2D free-space model (BlockFreeSpace / blockYMinAt / resolveBlockOffset) - replaces the old 1D upward-drag clamp', () => {
  // A simple two-column obstacle model (mirroring exactly what
  // solveMissionLayout builds from columnGapLeft/Right + columnTextRightOfLeft/
  // columnTextLeftOfRight): the LEFT column's text starts its "no-go" zone at
  // x < 300 (tiny 20px gap - "still full of text"), the RIGHT column's at
  // x > 300 (roomy 300px gap - "mostly empty"). A single 200px-wide element
  // (standing in for a no-legend map) spans [relLeft, relRight] = [0, 200]
  // relative to the block's own left edge - exercised at different candidate
  // x (mapOffsetX) values below.
  function makeFreeSpace(overrides: Partial<BlockFreeSpace> = {}): BlockFreeSpace {
    return {
      obstacles: [
        { left: -Infinity, right: 300, bottom: -(20 - 8) }, // left column: gap 20, COLUMN_GAP_SAFETY 8
        { left: 300, right: Infinity, bottom: -(300 - 8) }, // right column: gap 300, empty
      ],
      elements: [{ relLeft: 0, relRight: 200, topOffset: 0 }],
      xMin: 0,
      xMax: 500,
      yMax: 400,
      yFloor: -(300 - 8), // capped by the roomier of the two gaps, minus safety
      ...overrides,
    };
  }

  it('y >= 0 is always legal regardless of obstacles - untouched/never-dragged missions render identically', () => {
    const free = makeFreeSpace();
    for (const x of [0, 100, 300, 500]) {
      expect(blockYMinAt(free, x)).toBeLessThanOrEqual(0);
      expect(resolveBlockOffset(free, x, 0)).toEqual({ x, y: 0 });
    }
  });

  it('a block sitting entirely under an EMPTY right column can rise by that column\'s gap minus COLUMN_GAP_SAFETY', () => {
    const free = makeFreeSpace();
    // x = 400: element span [400, 600] - entirely right of the 300 split,
    // under the empty (300px-gap) right column alone.
    expect(blockYMinAt(free, 400)).toBe(-(300 - 8));
    const resolved = resolveBlockOffset(free, 400, -10000);
    expect(resolved).toEqual({ x: 400, y: -(300 - 8) });
  });

  it('sliding that same raised block LEFT so it overlaps the left column\'s TEXT pushes y back down (headline new behavior)', () => {
    // This is bug (i) from the task: previously mapOffsetX had NO
    // dependence on mapOffsetY, so a block raised while under the empty
    // right column could then be slid left, AT THAT SAME negative y,
    // straight over the left column's live text - the old X clamp
    // ([0, leftoverW], independent of Y) never noticed. resolveBlockOffset
    // fixes this by re-deriving the Y bound at whatever X is actually
    // requested, in the SAME call.
    const free = makeFreeSpace();
    const raisedUnderEmptyColumn = resolveBlockOffset(free, 400, -10000);
    expect(raisedUnderEmptyColumn.y).toBe(-(300 - 8));

    // Same requested y (-10000, i.e. "as far up as possible"), but now at
    // x = 50: element span [50, 250] - entirely LEFT of the 300 split,
    // under the left column's own tiny (20px) gap instead.
    const slidLeftOverText = resolveBlockOffset(free, 50, -10000);
    expect(slidLeftOverText.y).toBe(-(20 - 8));

    // The slide pushes the block back DOWN (a larger/less-negative y) rather
    // than letting it coast at the old, no-longer-valid height.
    expect(slidLeftOverText.y).toBeGreaterThan(raisedUnderEmptyColumn.y);
  });

  it('overlapping NEITHER column\'s text zone is no longer zero room (bug ii) but is still capped by yFloor', () => {
    // A genuine gutter between the two columns' text edges (250..350), wide
    // enough that an 80px-wide element placed at x=260 (span [260, 340])
    // clears both text zones entirely - touching neither.
    const free = makeFreeSpace({
      obstacles: [
        { left: -Infinity, right: 250, bottom: -(20 - 8) },
        { left: 350, right: Infinity, bottom: -(300 - 8) },
      ],
      elements: [{ relLeft: 0, relRight: 80, topOffset: 0 }],
    });
    const room = blockYMinAt(free, 260);
    // Not the old accidental 0 (which would mean NO room at all, backwards -
    // clearing both columns should mean at least as much room as the
    // roomiest column's own gap allows, not less than either).
    expect(room).not.toBe(0);
    // But not unlimited either - still capped at yFloor, the deliberate
    // conservative ceiling that stops the block flying up over the page's
    // own header even in genuinely-empty space.
    expect(room).toBe(free.yFloor);
  });
});

describe("exact per-element spans (top/bottom legend map span is now mapW + besideExtra, never the whole block's width)", () => {
  // The pre-existing "bug 2 regression" and "generalized per-element
  // upward-room model" describe blocks above are UNCHANGED by this (all
  // their fixtures happen to have the map be the WIDER of the map/legend
  // pair, where blockWidth already equals mapW + besideExtra - so the old
  // whole-block fallback and the new exact span were numerically identical
  // there, and needed no test edits; see this file's own history/the task
  // that introduced this describe block). This block instead constructs a
  // legend WIDER than the map (blockWidth is legend-driven), which is the
  // one shape where the two models actually diverge.
  it("'bottom' legend wider than the map: an obstacle beyond the map's own edge (but within the wider legend's footprint) does not add a map-driven constraint", () => {
    // Constructing "legend wider than the map" no longer goes through
    // PINNING (an overridden legendWidth) - see legend-layout-editor.md's
    // pinning section: a pinned legend's along-axis cap now goes through
    // the same span -> full -> page escalation chain as an un-pinned one,
    // and pinning itself forces `usedPageEscalation` false (a fixed
    // pinnedLegendBox makes the two-pass search's "with"/"without"
    // escalation passes identical), so a PINNED legend can never reach the
    // page-escalation tier (the only tier that can exceed the map's own
    // width) any more. This test instead reuses "bug 3 regression"'s own
    // fixture (a narrow map + enough entries + tight vertical room that the
    // map genuinely bottoms out without the page-escalation tier) - a
    // legitimate, un-pinned way to get a legend wider than the map, proven
    // by that describe block's own "permits ... a legend wider than the
    // map" test above. availableHeight 400, not 470 - see that fixture's own
    // comment for why 470 stopped genuinely crushing the map once the width
    // constants became exact.
    const shared: Partial<LayoutInput> = {
      contentWidth: 644,
      availableHeight: 400,
      mapNativeWidth: 384,
      mapNativeHeight: 384,
      legendPosition: 'bottom',
      legendEntryCount: 6,
      edgeSpansNative: { ...fullSpans(384, 384), bottom: { start: 0, length: 128 } },
      // Left column never binding here - isolates the right column/obstacle
      // this test is actually about. mapOffsetX is pinned to 0 (a plain
      // repositioning override, unrelated to legend pinning) purely so the
      // map's own element span starts at a known, simple x=0.
      columnGapLeft: 1000,
      columnTextRightOfLeft: -1000,
      columnGapRight: 20,
      overrides: { mapOffsetX: 0 },
    };

    // Probe once to learn the actual (escalation-derived) mapWidth/legendWidth
    // this fixture produces, rather than hardcoding them - the exact scale
    // the two-pass search settles on is an implementation detail of the
    // scan, not something this test should assume a literal value for.
    const probe = solveMissionLayout(baseInput(shared));
    expect(probe.legendWidth ?? 0).toBeGreaterThan(probe.mapWidth); // sanity: legend really is wider than the map

    // Comfortably inside the map's own real edge.
    const insideMapX = Math.round(probe.mapWidth * 0.5);
    // Comfortably past the map's own edge, but still within the wider
    // legend's own footprint - only the OLD whole-block-span model (which
    // reused the block's full, legend-driven width for the map element too)
    // would have reached this; the map's own real footprint never did.
    const beyondMapX = Math.round((probe.mapWidth + (probe.legendWidth ?? 0)) / 2);

    const obstacleInsideMap = solveMissionLayout(baseInput({ ...shared, columnTextLeftOfRight: insideMapX }));
    const obstacleBeyondMap = solveMissionLayout(baseInput({ ...shared, columnTextLeftOfRight: beyondMapX }));

    // An obstacle within the map's real edge constrains the map's own tier
    // (topOffset 0 for 'bottom' - the map is always the more binding of the
    // two once it's in play), giving exactly the column's own -(gap - safety)
    // figure.
    expect(obstacleInsideMap.mapOffsetYMin).toBe(-(20 - 8));

    // The SAME obstacle moved just past the map's own edge - still
    // comfortably inside the wider legend's footprint, so a whole-block map
    // span would have given the IDENTICAL -(20 - 8) figure here too. Because
    // the map's span is now EXACT (mapW + besideExtra, not blockWidth), this
    // obstacle no longer touches the map's own tier at all - only the (much
    // looser, since the legend's topOffset is mapH + MAP_LEGEND_GAP rather
    // than 0) legend tier applies, granting strictly more upward room.
    // toBeCloseTo, not toBe: mapHeight (LayoutResult) is Math.round()-ed for
    // display, but the obstacle model's own topOffset uses the raw,
    // unrounded mapH (a scan-derived float) - see blockYMinAt/BlockElement -
    // so comparing against the rounded field can be off by a fraction of a
    // px, unlike the earlier fixed-mapScale version of this test.
    expect(obstacleBeyondMap.mapOffsetYMin).toBeCloseTo(-(20 - 8) - (obstacleBeyondMap.mapHeight + MAP_LEGEND_GAP), 0);
    expect(obstacleBeyondMap.mapOffsetYMin).toBeLessThan(obstacleInsideMap.mapOffsetYMin);
  });
});

describe('map(+legend) free placement (overrides.mapPosition) - mirrors diagramPosition', () => {
  const shared: Partial<LayoutInput> = {
    contentWidth: 300,
    availableHeight: 300,
    pageWidth: 794,
    pageHeight: 1123,
    mapNativeWidth: 200,
    mapNativeHeight: 200,
    legendEntryCount: 0,
  };

  it("is 'flow' (mapPosition null) when overrides.mapPosition is absent - today's only behavior", () => {
    const result = solveMissionLayout(baseInput(shared));
    expect(result.mapPlacement).toBe('flow');
    expect(result.mapPosition).toBeNull();
  });

  it('the flow case is byte-identical regardless of pageMargins - the margin box affects ONLY the free path', () => {
    // Auto-mode-only geometry guard (see solveMissionLayout's own comment):
    // contentWidth/availableHeight/BlockFreeSpace/mapOffsetX/mapOffsetY/
    // maxMapScale must never be perturbed by pageMargins as long as
    // mapPosition is absent - proving that requires varying pageMargins
    // wildly and checking every flow-relevant field stays identical.
    const withDefaultMargins = solveMissionLayout(baseInput(shared));
    const withZeroMargins = solveMissionLayout(baseInput({ ...shared, pageMargins: { top: 0, right: 0, bottom: 0, left: 0 } }));
    const withHugeMargins = solveMissionLayout(
      baseInput({ ...shared, pageMargins: { top: 500, right: 500, bottom: 500, left: 500 } }),
    );
    for (const result of [withZeroMargins, withHugeMargins]) {
      expect(result.mapScale).toBe(withDefaultMargins.mapScale);
      expect(result.maxMapScale).toBe(withDefaultMargins.maxMapScale);
      expect(result.mapOffsetX).toBe(withDefaultMargins.mapOffsetX);
      expect(result.mapOffsetY).toBe(withDefaultMargins.mapOffsetY);
      expect(result.mapOffsetXMax).toBe(withDefaultMargins.mapOffsetXMax);
      expect(result.mapOffsetYMax).toBe(withDefaultMargins.mapOffsetYMax);
      expect(result.mapOffsetYMin).toBe(withDefaultMargins.mapOffsetYMin);
      expect(result.mapPlacement).toBe('flow');
      expect(result.mapPosition).toBeNull();
    }
  });

  it('mapPosition wins over mapOffsetX/mapOffsetY - the block is free the instant mapPosition is set, regardless of stale flow overrides', () => {
    const result = solveMissionLayout(
      baseInput({
        ...shared,
        overrides: { mapScale: 1, mapOffsetX: 10, mapOffsetY: 20, mapPosition: { x: 100, y: 150 } },
      }),
    );
    expect(result.mapPlacement).toBe('free');
    expect(result.mapPosition).toEqual({ x: 100, y: 150 });
  });

  it('mapPosition is clamped so the WHOLE block stays inside the printable margin box (both axes, both directions)', () => {
    const margins = { top: 50, right: 50, bottom: 50, left: 50 };
    // mapNativeWidth/Height 200 at mapScale 1 -> a 200x200 block, well inside
    // the ~694x1023 margin box (794/1123 minus 2x50) - room to slide freely
    // in both directions without hitting the "block bigger than the box"
    // degenerate case (covered by its own test below).
    const negative = solveMissionLayout(
      baseInput({ ...shared, pageMargins: margins, overrides: { mapScale: 1, mapPosition: { x: -9999, y: -9999 } } }),
    );
    expect(negative.mapPosition).toEqual({ x: margins.left, y: margins.top });

    const positive = solveMissionLayout(
      baseInput({ ...shared, pageMargins: margins, overrides: { mapScale: 1, mapPosition: { x: 9999, y: 9999 } } }),
    );
    expect(positive.mapPosition!.x).toBeCloseTo(794 - margins.right - positive.mapWidth, 0);
    expect(positive.mapPosition!.y).toBeCloseTo(1123 - margins.bottom - positive.mapHeight, 0);
  });

  it('a block LARGER than the margin box collapses to the box\'s own top-left (clamp\'s max<min fallback), never off the page', () => {
    // Simply upscaling the MAP itself can't construct this case - maxMapScale
    // is itself solved against the margin box once free (see the dedicated
    // test below), so an overridden mapScale is always clamped back down to
    // whatever the margin box can hold. A legend's AWAY axis (width for a
    // side legend, height for a top/bottom one) CAN still push the block
    // past the margin box, though - not via an oversized override any more
    // (that ceiling, legendMaxWidthBound/legendMaxHeightBound, is now bounded
    // by the margin box itself once free - see the dedicated
    // "legendMaxWidthBound...reaches the margin box" test below, which is
    // exactly the fix that retired the OLD version of this test's own
    // premise: away-room used to be bounded only by contentWidth/
    // availableHeight regardless of isFreeMap, which is what this test used
    // to (ab)use to build an oversized block) - but via genuine CONTENT need
    // instead: legendMinWidth/legendMinHeight (the FLOOR a request can never
    // go below) is driven by entryCount and is NOT touched by the margin-box
    // fix at all, so enough entries still forces a block bigger than a
    // modest margin box regardless of free placement.
    const margins = { top: 50, right: 50, bottom: 50, left: 50 };

    // X: a 'right' (side) legend, 50 entries forced onto a single row by a
    // tiny attached span (edgeSpansNative fullSpans(50,50) means the along
    // axis - height - only has native 50px to work with, so solveLegendBox's
    // maxRows floors to 0->1: all 50 entries land in ONE row, forcing 50
    // columns). That forced column count is what drives `requiredWidth`, and
    // `requiredWidth` still raises legendMaxWidthBound - so an explicitly
    // LARGE legendWidth request is honored here and builds the oversized
    // block this test needs.
    //
    // This used to request legendWidth: 1 and rely on it being clamped UP to
    // the 50-column content floor. That floor is gone (legendMinWidth is one
    // item column now, full stop - see "a squeezed-width override shrinks all
    // the way to ONE item column" and the user report behind it), so a tiny
    // request is now honored as a tiny legend and no longer constructs an
    // over-wide block at all. Asking for the width directly tests the same
    // clamp fallback without depending on a floor that deliberately no
    // longer exists.
    const wideBlock = solveMissionLayout(
      baseInput({
        contentWidth: 5000,
        availableHeight: 300,
        pageWidth: 794,
        pageHeight: 1123,
        mapNativeWidth: 50,
        mapNativeHeight: 50,
        legendEntryCount: 50,
        legendPosition: 'right',
        edgeSpansNative: fullSpans(50, 50),
        pageMargins: margins,
        overrides: { mapScale: 1, legendWidth: 3000, mapPosition: { x: 300, y: 300 } },
      }),
    );
    expect((wideBlock.legendWidth ?? 0) + wideBlock.mapWidth).toBeGreaterThan(794 - margins.left - margins.right);
    // Only X collapses here - blockHeight (mapH plus a 1-row legend) is
    // nowhere near marginBoxHeight, so Y is free to sit wherever requested.
    expect(wideBlock.mapPosition!.x).toBe(margins.left);

    // Y: a 'bottom' (horizontal) legend's AWAY axis is HEIGHT - request a
    // tiny legendWidth (forcing exactly 1 column) with 50 entries, so it's
    // forced into 50 rows; availableHeight's own huge budget lets that
    // render at full height regardless of how small mapScale collapses to.
    const tallBlock = solveMissionLayout(
      baseInput({
        contentWidth: 300,
        availableHeight: 5000,
        pageWidth: 794,
        pageHeight: 1123,
        mapNativeWidth: 50,
        mapNativeHeight: 50,
        legendEntryCount: 50,
        legendPosition: 'bottom',
        edgeSpansNative: fullSpans(50, 50),
        pageMargins: margins,
        overrides: { mapScale: 1, legendWidth: 1, mapPosition: { x: 300, y: 300 } },
      }),
    );
    expect(tallBlock.legendHeight).toBeGreaterThan(1123 - margins.top - margins.bottom);
    // Only Y collapses here - blockWidth stays small (a 1-column legend
    // plus a tiny map), well within marginBoxWidth.
    expect(tallBlock.mapPosition!.y).toBe(margins.top);
  });

  it("legendMaxWidthBound for a free block reaches the margin box, not W - mapW - gap", () => {
    // Same map/legend shape, solved twice - once in flow (isFreeMap false),
    // once with overrides.mapPosition set (isFreeMap true) - everything
    // else held constant so the only thing that can move is the AWAY-axis
    // bound itself. A single, tiny entry keeps legendMinWidth/requiredWidth
    // (the content-driven floor - unaffected by free placement, see the
    // "block LARGER than the margin box" test above) far below both
    // candidate ceilings, so `Math.max(MIN_SIDE_LEGEND_WIDTH, requiredWidth,
    // <away room>)` is decided entirely by the away-room term in both
    // cases - contentWidth (2000) in flow, the much narrower margin box
    // (794 - 2*50 = 694) once free.
    const margins = { top: 50, right: 50, bottom: 50, left: 50 };
    const shared: Partial<LayoutInput> = {
      contentWidth: 2000,
      availableHeight: 800,
      pageWidth: 794,
      pageHeight: 1123,
      mapNativeWidth: 100,
      mapNativeHeight: 100,
      legendEntryCount: 1,
      legendPosition: 'right' as const,
      edgeSpansNative: fullSpans(100, 100),
      pageMargins: margins,
    };
    const inFlow = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1 } }));
    const free = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, mapPosition: { x: 300, y: 300 } } }));
    expect(inFlow.mapPlacement).toBe('flow');
    expect(free.mapPlacement).toBe('free');
    // In flow: contentWidth(2000) - mapW(100) - MAP_LEGEND_GAP(10) = 1890.
    expect(inFlow.legendMaxWidthBound).toBeCloseTo(2000 - 100 - MAP_LEGEND_GAP, 0);
    // Free: marginBoxWidth(794 - 100) - mapW(100) - MAP_LEGEND_GAP(10) = 484.
    expect(free.legendMaxWidthBound).toBeCloseTo(794 - margins.left - margins.right - 100 - MAP_LEGEND_GAP, 0);
    expect(free.legendMaxWidthBound).toBeLessThan(inFlow.legendMaxWidthBound);
  });

  it('mapPosition clamps into the SUPPLIED pageMargins, not a hardcoded constant - two different margin sets clamp to two different boxes', () => {
    const narrow = solveMissionLayout(
      baseInput({
        ...shared,
        pageMargins: { top: 200, right: 200, bottom: 200, left: 200 },
        overrides: { mapScale: 1, mapPosition: { x: -9999, y: -9999 } },
      }),
    );
    const wide = solveMissionLayout(
      baseInput({
        ...shared,
        pageMargins: { top: 10, right: 10, bottom: 10, left: 10 },
        overrides: { mapScale: 1, mapPosition: { x: -9999, y: -9999 } },
      }),
    );
    expect(narrow.mapPosition).toEqual({ x: 200, y: 200 });
    expect(wide.mapPosition).toEqual({ x: 10, y: 10 });
    expect(narrow.mapPosition).not.toEqual(wide.mapPosition);
  });

  it('maxMapScale is solved against the margin box once free - bigger than the flow ceiling, and specifically the MARGIN box, not raw pageWidth/pageHeight', () => {
    const margins = { top: 50, right: 50, bottom: 50, left: 50 };
    const flow = solveMissionLayout(baseInput({ ...shared, pageMargins: margins }));
    const free = solveMissionLayout(baseInput({ ...shared, pageMargins: margins, overrides: { mapPosition: { x: 100, y: 100 } } }));
    expect(free.maxMapScale).toBeGreaterThan(flow.maxMapScale);
    // Margin box: 794-50-50=694 wide, 1123-50-50=1023 tall - scanMax against
    // a 200x200 native map is min(694/200, 1023/200) = 3.47, NOT
    // min(794/200, 1123/200) (raw page, would be 3.97) and NOT
    // contentWidth/availableHeight's own tiny 300x300 section budget.
    expect(free.maxMapScale).toBeCloseTo(694 / 200, 1);
  });
});

describe('diagramPosition clamps into the same printable margin box as mapPosition', () => {
  it('uses the SUPPLIED pageMargins (not raw PAGE_PX) to clamp a freely-dragged required-tiles diagram', () => {
    const shared: Partial<LayoutInput> = {
      contentWidth: 300,
      availableHeight: 300,
      pageWidth: 794,
      pageHeight: 1123,
      mapNativeWidth: 200,
      mapNativeHeight: 200,
      legendEntryCount: 0,
      diagramCols: 3,
      diagramRows: 3,
      inlineRectNative: null,
    };
    const margins = { top: 100, right: 100, bottom: 100, left: 100 };
    const result = solveMissionLayout(
      baseInput({ ...shared, pageMargins: margins, overrides: { diagramPosition: { x: 9999, y: 9999 } } }),
    );
    expect(result.diagramPlacement).toBe('free');
    const diagW = 3 * TILE_DIAGRAM_CHIP_PX;
    const diagH = 3 * TILE_DIAGRAM_CHIP_PX;
    expect(result.diagramPosition!.x).toBe(794 - margins.right - diagW);
    expect(result.diagramPosition!.y).toBe(1123 - margins.bottom - diagH);
  });
});

describe('map caption clearance by side', () => {
  const free = (legendPosition: 'top' | 'bottom', over: Partial<LayoutInput> = {}) =>
    baseInput({
      legendPosition,
      legendEntryCount: 4,
      mapCaptionClearance: 22,
      overrides: { mapPosition: { x: 0, y: 99999 } },
      ...over,
    });
  const marginBottom = 1123 - DEFAULT_PAGE_MARGINS.bottom;

  it('top legend: the caption below the map shrinks the free y max by its clearance', () => {
    const withCap = solveMissionLayout(free('top'));
    const noCap = solveMissionLayout(free('top', { mapCaptionClearance: 0 }));
    expect(withCap.mapPosition!.y).toBeCloseTo(noCap.mapPosition!.y - 22, 5);
    expect(withCap.mapPosition!.y + withCap.legendHeight + MAP_LEGEND_GAP + withCap.mapHeight + 22).toBeLessThanOrEqual(
      marginBottom + 1,
    );
  });

  it('top legend: no clearance above (free y min = margin top)', () => {
    const r = solveMissionLayout(free('top', { overrides: { mapPosition: { x: 0, y: -500 } } }));
    expect(r.mapPosition!.y).toBe(DEFAULT_PAGE_MARGINS.top);
  });

  it('bottom legend and no legend: caption above, so y min = margin top + clearance and the max is unchanged', () => {
    for (const over of [{}, { legendEntryCount: 0 }]) {
      const min = solveMissionLayout(free('bottom', { ...over, overrides: { mapPosition: { x: 0, y: -500 } } }));
      expect(min.mapPosition!.y).toBe(DEFAULT_PAGE_MARGINS.top + 22);
      const withCap = solveMissionLayout(free('bottom', over));
      const noCap = solveMissionLayout(free('bottom', { ...over, mapCaptionClearance: 0 }));
      expect(withCap.mapPosition!.y).toBe(noCap.mapPosition!.y);
    }
  });

  it('a detached (free) legend keeps the caption above even with legendPosition top', () => {
    const r = solveMissionLayout(
      free('top', { overrides: { mapPosition: { x: 0, y: -500 }, legendFreePosition: { x: 0, y: 0 } } }),
    );
    expect(r.legendPlacement).toBe('free');
    expect(r.mapPosition!.y).toBe(DEFAULT_PAGE_MARGINS.top + 22);
  });
});

describe('besideColumnInput', () => {
  it('halves the section width to the column inner width and nulls the drag-room fields', () => {
    const input = baseInput({ contentWidth: 622, columnGapLeft: 5, columnTextRightOfLeft: 9 });
    const o = besideColumnInput(input, 300);
    expect(o.contentWidth).toBe(Math.floor((622 + 20) / 2 - 20));
    expect(o.availableHeight).toBe(300);
    expect(o.columnGapLeft).toBeNull();
    expect(o.columnGapRight).toBeNull();
    expect(o.columnTextRightOfLeft).toBeNull();
    expect(o.columnTextLeftOfRight).toBeNull();
    expect(besideColumnInput(input, -5).availableHeight).toBe(0);
  });
});

describe('decideMapOwnPage singleOverride', () => {
  it('applies only to the beside solve, not to the own-page solve', () => {
    const wide = baseInput({
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      edgeSpansNative: fullSpans(640, 640),
      availableHeight: 900,
    });
    const plain = decideMapOwnPage(wide, 'auto', true, false);
    const narrow = decideMapOwnPage(wide, 'auto', true, false, false, false, besideColumnInput(wide, 900));
    expect(narrow.singleScale).toBeLessThan(plain.singleScale);
    expect(narrow.ownScale).toBe(plain.ownScale);
    expect(narrow.ownAvailableHeight).toBe(plain.ownAvailableHeight);
  });
});

describe('chooseBesideLegendPosition', () => {
  const column = (over: Partial<LayoutInput> = {}) =>
    baseInput({
      contentWidth: 290,
      availableHeight: 500,
      mapNativeWidth: 384,
      mapNativeHeight: 384,
      edgeSpansNative: fullSpans(384, 384),
      legendEntryCount: 3,
      legendPosition: 'right',
      ...over,
    });
  const all = ['top', 'bottom', 'left', 'right'];

  it('prefers top when it is legal and not clearly worse', () => {
    expect(chooseBesideLegendPosition(column(), all, 'right')).toBe('top');
  });

  it('falls back to the first legal side of top/bottom/resolved', () => {
    expect(chooseBesideLegendPosition(column(), ['bottom', 'right'], 'right')).toBe('bottom');
    expect(chooseBesideLegendPosition(column(), ['left'], 'left')).toBe('left');
  });

  it('switches only for a map more than 5% larger', () => {
    const short = column({ availableHeight: 200 });
    const scale = (side: 'top' | 'right') =>
      solveMissionLayout({ ...short, legendPosition: side, overrides: {}, measuredLegendAlong: null }).mapScale;
    const expected = scale('right') > scale('top') * 1.05 ? 'right' : 'top';
    expect(chooseBesideLegendPosition(short, ['top', 'right'], 'right')).toBe(expected);
  });
});

describe('decideMapOwnPage', () => {
  // 3x4 tiles (128px native cells) beside a lot of text: only 260px left.
  const big = baseInput({
    mapNativeWidth: 384,
    mapNativeHeight: 512,
    edgeSpansNative: fullSpans(384, 512),
    availableHeight: 260,
  });

  it('keeps a small map with room on the single page', () => {
    const d = decideMapOwnPage(baseInput({ availableHeight: 800 }), undefined, true, false);
    expect(d.ownPage).toBe(false);
    expect(d.singleScale).toBeGreaterThanOrEqual(OWN_PAGE_MIN_SCALE);
  });

  it('moves a 3x4 map squeezed by long text onto its own page', () => {
    const d = decideMapOwnPage(big, 'auto', true, false);
    expect(d.singleScale).toBeLessThan(OWN_PAGE_MIN_SCALE);
    expect(d.ownScale).toBeGreaterThan(d.singleScale * 1.25);
    expect(d.ownPage).toBe(true);
  });

  it('treats an undefined mode as auto', () => {
    expect(decideMapOwnPage(big, undefined, true, false).ownPage).toBe(true);
  });

  it("'on' forces and 'off' forbids", () => {
    expect(decideMapOwnPage(baseInput({ availableHeight: 800 }), 'on', true, false).ownPage).toBe(true);
    expect(decideMapOwnPage(big, 'off', true, false).ownPage).toBe(false);
  });

  it('auto never splits a hand-tuned layout or an empty map; on/off still win', () => {
    expect(decideMapOwnPage(big, 'auto', true, true).ownPage).toBe(false);
    expect(decideMapOwnPage(big, 'on', true, true).ownPage).toBe(true);
    expect(decideMapOwnPage(big, 'auto', false, false).ownPage).toBe(false);
  });

  it('a width-limited 5x5 map takes the legend below it on the map page, only when allowed', () => {
    const wide = baseInput({
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      edgeSpansNative: fullSpans(640, 640),
      availableHeight: 200,
      legendEntryCount: 12,
      legendPosition: 'right',
    });
    const off = decideMapOwnPage(wide, 'on', true, false, false);
    expect(off.ownLegendPosition).toBeNull();
    const on = decideMapOwnPage(wide, 'on', true, false, true);
    expect(on.ownLegendPosition === null || on.ownScale > off.ownScale).toBe(true);
    expect(on.ownScale).toBeGreaterThanOrEqual(off.ownScale);
  });

  it('hasManualMapLayout ignores mapOwnPage itself', () => {
    expect(hasManualMapLayout({ mapOwnPage: 'on' })).toBe(false);
    expect(hasManualMapLayout({ mapScale: 0.5 })).toBe(true);
    expect(hasManualMapLayout({})).toBe(false);
  });
});

describe('free legend / legendSize (free legend placement + free 2-D resize)', () => {
  const shared: Partial<LayoutInput> = { contentWidth: 644, availableHeight: 500, legendEntryCount: 7, legendPosition: 'right' };

  it('a free legend reserves no space: the map is as big as with no legend, and legend info is still reported', () => {
    const none = solveMissionLayout(baseInput({ ...shared, legendEntryCount: 0 }));
    const attached = solveMissionLayout(baseInput(shared));
    const free = solveMissionLayout(baseInput({ ...shared, overrides: { legendFreePosition: { x: 100, y: 300 } } }));
    expect(attached.mapScale).toBeLessThan(none.mapScale);
    expect(free.mapScale).toBeCloseTo(none.mapScale, 6);
    expect(free.legendPlacement).toBe('free');
    expect(free.legendFreePosition).toEqual({ x: 100, y: 300 });
    expect(free.legendWidth).toBeGreaterThan(0);
    expect(free.legendHeight).toBeGreaterThan(0);
    expect(attached.legendPlacement).toBe('attached');
    expect(attached.legendFreePosition).toBeNull();
    expect(attached.legendBoxSize).toBeNull();
  });

  it('clamps a free legend position into the page margin box using the legend box size', () => {
    const r = solveMissionLayout(
      baseInput({ ...shared, overrides: { legendSize: { w: 200, h: 150 }, legendFreePosition: { x: 5000, y: 5000 } } }),
    );
    expect(r.legendFreePosition).toEqual({ x: 794 - DEFAULT_PAGE_MARGINS.right - 200, y: 1123 - DEFAULT_PAGE_MARGINS.bottom - 150 });
    const low = solveMissionLayout(
      baseInput({ ...shared, overrides: { legendSize: { w: 200, h: 150 }, legendFreePosition: { x: -50, y: -50 } } }),
    );
    expect(low.legendFreePosition).toEqual({ x: DEFAULT_PAGE_MARGINS.left, y: DEFAULT_PAGE_MARGINS.top });
  });

  it('honours a legendSize larger than the map edge span, bounded only by the margin box', () => {
    const input = baseInput({ ...shared, availableHeight: 900, mapNativeWidth: 256, mapNativeHeight: 256, edgeSpansNative: fullSpans(256, 256) });
    const r = solveMissionLayout({ ...input, overrides: { legendSize: { w: 220, h: 700 } } });
    expect(r.legendPinned).toBe(true);
    expect(r.legendBoxSize).toEqual({ w: 220, h: 700 });
    expect(r.legendWidth).toBe(220);
    expect(r.legendHeight).toBe(700);
    expect(r.legendHeight).toBeGreaterThan(r.mapHeight);
    // No legend-driven floor: the map is not forced to grow to cover the legend.
    expect(r.minMapScale).toBeLessThan((700 / 256) * 0.99);
    const huge = solveMissionLayout({ ...input, overrides: { legendSize: { w: 5000, h: 5000 } } });
    expect(huge.legendWidth).toBe(794 - DEFAULT_PAGE_MARGINS.left - DEFAULT_PAGE_MARGINS.right);
    expect(huge.legendHeight).toBe(1123 - DEFAULT_PAGE_MARGINS.top - DEFAULT_PAGE_MARGINS.bottom);
    const tiny = solveMissionLayout({ ...input, overrides: { legendSize: { w: 1, h: 1 } } });
    expect(tiny.legendWidth).toBeGreaterThan(1);
    expect(tiny.legendHeight).toBeGreaterThan(1);
  });

  it('lets a legendSize legend overhang the map span at both ends (min 24px overlap)', () => {
    const r = solveMissionLayout(
      baseInput({ ...shared, availableHeight: 900, overrides: { legendSize: { w: 200, h: 300 }, legendAlongOffset: -10000 } }),
    );
    const spanStart = r.edgeSpans.right.start;
    const spanLen = r.edgeSpans.right.length;
    expect(r.legendAlongOffsetMin).toBe(spanStart - 300 + 24);
    expect(r.legendAlongOffsetMax).toBe(spanStart + spanLen - 24);
    expect(r.legendAlongOffset).toBe(r.legendAlongOffsetMin);
    expect(r.legendAlongOffset).toBeLessThan(spanStart);
    const far = solveMissionLayout(
      baseInput({ ...shared, availableHeight: 900, overrides: { legendSize: { w: 200, h: 300 }, legendAlongOffset: 10000 } }),
    );
    expect(far.legendAlongOffset).toBe(far.legendAlongOffsetMax);
  });

  it('keeps the legacy legendWidth-only path unchanged (no legendSize fields, span-bounded offsets)', () => {
    const r = solveMissionLayout(baseInput({ ...shared, overrides: { legendWidth: 200 } }));
    expect(r.legendPinned).toBe(true);
    expect(r.legendBoxSize).toBeNull();
    expect(r.legendPlacement).toBe('attached');
    expect(r.legendAlongOffsetMin).toBe(r.edgeSpans.right.start);
  });
});
