import { describe, expect, it } from 'vitest';
import { MAX_AUTO_COLUMNS, horizontalLegendSize, sideLegendSize, solveMissionLayout, type LayoutInput } from './missionLayout';

function baseInput(overrides: Partial<LayoutInput> = {}): LayoutInput {
  return {
    contentWidth: 644,
    availableHeight: 800,
    pageWidth: 794,
    pageHeight: 1123,
    mapNativeWidth: 640,
    mapNativeHeight: 640,
    legendEntryCount: 0,
    legendPosition: 'right',
    diagramCols: 0,
    diagramRows: 0,
    inlineRectNative: null,
    columnGapLeft: null,
    columnGapRight: null,
    columnWidth: null,
    measuredColumnGapLegendHeight: null,
    overrides: {},
    ...overrides,
  };
}

describe('sideLegendSize', () => {
  it('defaults to a single column when that column already fits within the map height', () => {
    // maxRows = floor(900/76) = 11 >= 6 entries, so one column is enough.
    expect(sideLegendSize(6, 900)).toEqual({ columns: 1, width: 124, height: 456 });
  });

  it('grows columns only as far as needed to fit within the map height, capping columns by both map height and width budget', () => {
    // maxRows = floor(400/76) = 5; columns = min(4, 4, ceil(6/5)=2) = 2.
    expect(sideLegendSize(6, 400)).toEqual({ columns: 2, width: 202, height: 228 });
  });

  it('leaves a smaller leftover width forcing fewer columns (taller legend)', () => {
    // columnsByWidth = floor((150-46)/78) = 1.
    expect(sideLegendSize(6, 400, 150)).toEqual({ columns: 1, width: 124, height: 456 });
  });

  it('returns a zero-size legend for no entries', () => {
    expect(sideLegendSize(0, 400)).toEqual({ columns: 0, width: 0, height: 0 });
  });

  it('grows past the old 4-column ceiling when a tall map and generous width both allow it, avoiding a taller-than-map overflow', () => {
    // maxRows = floor(160/76) = 2; 16 entries need ceil(16/2) = 8 columns to
    // fit within just 2 rows - the old ceiling (4) would have forced 4 rows
    // (304px, taller than the 160px map); the raised ceiling reaches 8
    // instead, given a generous enough width budget.
    expect(MAX_AUTO_COLUMNS).toBeGreaterThan(4);
    const result = sideLegendSize(16, 160, 10000);
    expect(result.columns).toBe(MAX_AUTO_COLUMNS);
    expect(result.height).toBe(2 * 76);
  });
});

describe('horizontalLegendSize', () => {
  it('sizes to exactly its content in a single row when all entries fit within the width budget', () => {
    // (600 - 20) / 78 = 7.4 -> 7 columns fit, but only 7 entries are needed,
    // so the box is sized to those 7 columns, not the full 600px budget.
    expect(horizontalLegendSize(7, 600)).toEqual({ columns: 7, width: 7 * 78 + 20, height: 1 * 76 + 30 });
  });

  it('wraps into more rows (capped at the width-fit column count) when entries exceed a single row', () => {
    // (300 - 20) / 78 = 3.59 -> 3 columns; 7 entries -> 3 rows.
    expect(horizontalLegendSize(7, 300)).toEqual({ columns: 3, width: 3 * 78 + 20, height: 3 * 76 + 30 });
  });

  it('returns a zero-size legend for no entries', () => {
    expect(horizontalLegendSize(0, 300)).toEqual({ columns: 0, width: 0, height: 0 });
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
      baseInput({ contentWidth: 644, availableHeight: 2000, mapNativeWidth: 256, mapNativeHeight: 256 }),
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
    // renderable range - a 2000px request on a 644px page clamps down to
    // the page width, and a 1px request clamps up to a usable minimum.
    expect(wide.legendWidthOverride).toBeLessThanOrEqual(644);
    expect(narrow.legendWidthOverride).toBeGreaterThan(1);
  });

  it('defaults a side legend to a single column when that already fits, not the widest formula that fits', () => {
    // A modest entry count comfortably fits in one column beside a
    // generously-sized map - no need to grow columns at all.
    const input = baseInput({
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 6,
      legendPosition: 'right',
    });
    const result = solveMissionLayout(input);

    expect(result.legendWidthOverride).toBeUndefined();
    const legend = sideLegendSize(6, result.mapHeight, result.legendMaxWidth);
    expect(legend.columns).toBe(1);
    expect(legend.width).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(legend.height).toBeLessThanOrEqual(result.mapHeight + 1);
  });

  it("keeps a side legend within the map's own width and height in auto mode by growing columns as needed (never bigger than the map)", () => {
    // Representative case - 6 token types (matches the example campaign's
    // mission 2), a moderately tight width budget so the leftover-space
    // term actually matters, not just the MAX_AUTO_COLUMNS ceiling.
    const input = baseInput({
      contentWidth: 700,
      availableHeight: 300, // tight enough that a single column wouldn't fit
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 6,
      legendPosition: 'right',
    });
    const result = solveMissionLayout(input);

    // Recompute the legend's actual rendered size the same way
    // TokenLegendBox does in auto mode (sideLegendSize with the solver's
    // own mapHeight/legendMaxWidth).
    const legend = sideLegendSize(6, result.mapHeight, result.legendMaxWidth);
    expect(legend.columns).toBeGreaterThan(1);
    expect(legend.width).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(legend.height).toBeLessThanOrEqual(result.mapHeight + 1);
  });

  it('defaults a top/bottom legend to a single row sized to its own content, not stretched to the map width', () => {
    const input = baseInput({
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 6,
      legendPosition: 'bottom',
    });
    const result = solveMissionLayout(input);

    // 6 entries fit comfortably in one row well short of the 640px map
    // width - the legend must render at its own content width, not
    // stretched out to match the much wider map (the reported bug: a 4x1
    // map with 3 token types rendered a legend spanning the full map width).
    expect(result.legendWidthOverride).toBeDefined();
    expect(result.legendWidthOverride!).toBeLessThan(result.mapWidth);
    expect(horizontalLegendSize(6, result.legendMaxWidth!).height).toBe(1 * 76 + 30);
  });

  it("keeps a top/bottom legend within the map's own width and height in auto mode by wrapping rows as needed (never bigger than the map)", () => {
    const input = baseInput({
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 12, // more entries than fit in one row at this map width
      legendPosition: 'bottom',
    });
    const result = solveMissionLayout(input);

    // legendMaxWidth (the map-capped ceiling, mapW alone) bounds how wide
    // the content-fit calculation is allowed to grow.
    expect(result.legendMaxWidth).toBeLessThanOrEqual(result.mapWidth + 1);
    const legend = horizontalLegendSize(12, result.legendMaxWidth!);
    expect(legend.height).toBeGreaterThan(1 * 76 + 30); // more than a single row
    expect(legend.height).toBeLessThanOrEqual(result.mapHeight + 1);
    expect(result.legendWidthOverride).toBeCloseTo(legend.width, 0);
  });

  it("keeps a top/bottom legend within the map's own width even when the required-tiles diagram sits 'beside' the map", () => {
    // Reproduces the mission-2-shaped bug: a bottom legend, with the
    // diagram placed beside the map widening the *row* (map+gap+diagram)
    // well past the map's own width. Without the mapW-only cap, CSS's
    // align-items:stretch would stretch .token-legend to match that wider
    // row instead of the map alone.
    const input = baseInput({
      contentWidth: 1000, // generous width so 'beside' wins over 'above'
      availableHeight: 340, // H = 300 - tight, so 'beside' saves real height
      mapNativeWidth: 640,
      mapNativeHeight: 640,
      legendEntryCount: 8, // matches the example campaign's mission 2
      legendPosition: 'bottom',
      diagramCols: 3,
      diagramRows: 3,
      inlineRectNative: null,
    });
    const result = solveMissionLayout(input);
    expect(result.diagramPlacement).toBe('beside');

    // The legend always renders at an explicit content-fit width (see the
    // solver's comment) precisely so it doesn't stretch across the row.
    expect(result.legendWidthOverride).toBeDefined();
    expect(result.legendWidthOverride!).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(result.legendMaxWidth).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(result.legendMaxWidthBound).toBeLessThanOrEqual(result.mapWidth + 1);
  });

  it('clamps a far-too-wide legendWidth override (side legend) to the map\'s own width, not just the leftover page space', () => {
    // A wide page with a small, fixed-scale map - before the mapW cap, the
    // huge leftover page-side space would have let the override win.
    const input = baseInput({
      contentWidth: 1500,
      availableHeight: 2000,
      mapNativeWidth: 300,
      mapNativeHeight: 300,
      legendEntryCount: 6,
      legendPosition: 'right',
      overrides: { mapScale: 1, legendWidth: 5000 },
    });
    const result = solveMissionLayout(input);
    expect(result.legendWidthOverride).toBeLessThanOrEqual(result.mapWidth + 1);
    expect(result.legendMaxWidthBound).toBeLessThanOrEqual(result.mapWidth + 1);
  });

  it('never lets legendMinWidth exceed legendMaxWidthBound even when the map is smaller than one legend column', () => {
    // A map narrower than a single legend column (~124px) - the documented
    // rare-overflow exception (see sideLegendSize's comment): the legend
    // may render wider than the map here, but the min/max bounds handed to
    // the width-resize grip must still be internally consistent (min <=
    // max), or an override could clamp to something wider than the map.
    const input = baseInput({
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 64,
      mapNativeHeight: 64,
      legendEntryCount: 6,
      legendPosition: 'right',
      overrides: { mapScale: 1 },
    });
    const result = solveMissionLayout(input);
    expect(result.legendMinWidth).toBeLessThanOrEqual(result.legendMaxWidthBound);
  });

  it("raises a top/bottom legend's minimum width as the leftover vertical space under the map shrinks", () => {
    // Same map/legend, only availableHeight differs - less leftover height
    // means fewer rows fit, so more columns (a wider minimum) are required
    // to avoid the legend overflowing below the map.
    const roomy = solveMissionLayout(
      baseInput({ contentWidth: 644, availableHeight: 2000, legendEntryCount: 12, legendPosition: 'bottom' }),
    );
    const tight = solveMissionLayout(
      baseInput({ contentWidth: 644, availableHeight: 420, legendEntryCount: 12, legendPosition: 'bottom' }),
    );
    expect(tight.legendMinWidth).toBeGreaterThan(roomy.legendMinWidth);
    expect(tight.legendMinWidth).toBeLessThanOrEqual(tight.legendMaxWidthBound);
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

  it('respects each page size\'s own content width budget given identical overrides', () => {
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

    expect(a4.mapWidth + 10 + (a4.legendWidthOverride ?? 0)).toBeLessThanOrEqual(644 + 1);
    expect(zombicide.mapWidth + 10 + (zombicide.legendWidthOverride ?? 0)).toBeLessThanOrEqual(723 + 1);
  });
});

describe('legendColumnGapSide (top legend opportunistically slotted into a text column)', () => {
  it('picks the larger of the two column gaps when both fit', () => {
    // horizontalLegendSize(3, 300) needs 106px - both 150 and 130 clear
    // that, so the larger one (left) wins.
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'top', legendEntryCount: 3, columnGapLeft: 150, columnGapRight: 130, columnWidth: 300 }),
    );
    expect(result.legendColumnGapSide).toBe('left');
    expect(result.legendWidthOverride).toBe(300);
    expect(result.legendMaxWidth).toBe(300);
  });

  it('uses whichever single column gap actually fits when only one does', () => {
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'top', legendEntryCount: 3, columnGapLeft: 100, columnGapRight: 130, columnWidth: 300 }),
    );
    expect(result.legendColumnGapSide).toBe('right');
  });

  it('falls back to the classic stacked-above-the-map row when neither column gap fits', () => {
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'top', legendEntryCount: 3, columnGapLeft: 50, columnGapRight: 60, columnWidth: 300 }),
    );
    expect(result.legendColumnGapSide).toBeNull();
    // Still renders normally via the ordinary top/bottom-legend branch.
    expect(result.legendWidthOverride).toBeDefined();
  });

  it('respects an explicit legendColumnGap: "off" override even when a gap would otherwise fit', () => {
    const result = solveMissionLayout(
      baseInput({
        legendPosition: 'top',
        legendEntryCount: 3,
        columnGapLeft: 150,
        columnGapRight: 130,
        columnWidth: 300,
        overrides: { legendColumnGap: 'off' },
      }),
    );
    expect(result.legendColumnGapSide).toBeNull();
  });

  it('never applies to a non-top legend position', () => {
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'right', legendEntryCount: 3, columnGapLeft: 150, columnGapRight: 130, columnWidth: 300 }),
    );
    expect(result.legendColumnGapSide).toBeNull();
  });

  it('prefers the real measured legend height over the horizontalLegendSize estimate when available', () => {
    // horizontalLegendSize(5, 300) estimates 182px - a 150px gap wouldn't
    // clear that on paper, but real rendered text can wrap shorter than the
    // estimate assumes (see this file's header comment on the reported
    // bug) - a measured height that actually fits must win.
    const measuresSmaller = solveMissionLayout(
      baseInput({
        legendPosition: 'top',
        legendEntryCount: 5,
        columnWidth: 300,
        columnGapLeft: 150,
        columnGapRight: 0,
        measuredColumnGapLegendHeight: 140,
      }),
    );
    expect(measuresSmaller.legendColumnGapSide).toBe('left');

    // The reverse also has to hold - real rendered text can also wrap
    // TALLER than the estimate assumes (a long label wrapping to more
    // lines than the formula budgeted for), and a too-generous estimate
    // must not paper over a real overflow.
    const measuresTaller = solveMissionLayout(
      baseInput({
        legendPosition: 'top',
        legendEntryCount: 5,
        columnWidth: 300,
        columnGapLeft: 190, // clears the 182px estimate...
        columnGapRight: 0,
        measuredColumnGapLegendHeight: 200, // ...but not the real measured height
      }),
    );
    expect(measuresTaller.legendColumnGapSide).toBeNull();
  });

  it('fits a real-world hairline case (reported bug): a 175px measured legend against a 173px gap', () => {
    // Reproduced live from an actual browser session: entryCount 5,
    // columnWidth 302, a real 173px gap, and a real 175px probe measurement
    // for that exact content - a 2px difference entirely inside normal
    // sub-pixel rounding noise between two independent getBoundingClientRect
    // reads, not a genuine overflow. MEASURED_FIT_SLACK exists specifically
    // to stop this from being wrongly rejected.
    const result = solveMissionLayout(
      baseInput({
        legendPosition: 'top',
        legendEntryCount: 5,
        columnWidth: 302,
        columnGapLeft: 10,
        columnGapRight: 173,
        measuredColumnGapLegendHeight: 175,
      }),
    );
    expect(result.legendColumnGapSide).toBe('right');
  });

  it('falls back to the horizontalLegendSize estimate before the first real measurement lands', () => {
    // measuredColumnGapLegendHeight is null for exactly one render (see
    // useLegendHeightProbe) while the hidden probe hasn't measured yet -
    // the gate must still work (via the estimate) during that window, not
    // block column-gap placement entirely until a measurement exists.
    const result = solveMissionLayout(
      baseInput({
        legendPosition: 'top',
        legendEntryCount: 3, // horizontalLegendSize(3, 300) estimates 106px
        columnWidth: 300,
        columnGapLeft: 150,
        columnGapRight: 0,
        measuredColumnGapLegendHeight: null,
      }),
    );
    expect(result.legendColumnGapSide).toBe('left');
  });

  it('lets the map render taller once the legend moves out of its own row and into a column gap', () => {
    const shared: Partial<LayoutInput> = {
      contentWidth: 700,
      availableHeight: 400, // H = 360 after chrome
      mapNativeWidth: 300,
      mapNativeHeight: 300,
      legendPosition: 'top',
      legendEntryCount: 5, // horizontalLegendSize(5, 300) needs 182px
      columnWidth: 300,
    };

    const cramped = solveMissionLayout(baseInput({ ...shared, columnGapLeft: null, columnGapRight: null }));
    expect(cramped.legendColumnGapSide).toBeNull();

    const roomy = solveMissionLayout(baseInput({ ...shared, columnGapLeft: 400, columnGapRight: 0 }));
    expect(roomy.legendColumnGapSide).toBe('left');

    // Freed from sharing the map-and-legend row's height budget with the
    // legend, the map is allowed to grow into the space the legend used to
    // occupy above it.
    expect(roomy.mapHeight).toBeGreaterThan(cramped.mapHeight);
  });

  it('fits a real close-call case (reported bug): a 5-entry legend in a 189px gap at a 302px column width', () => {
    // Reproduces the example campaign's mission 1 exactly as measured live
    // (Playwright): legendEntryCount 5, a genuine ~302px column width, and
    // a real 189px leftover gap in the right column - the previous
    // LEGEND_CHROME_HEIGHT (46) put horizontalLegendSize's estimate at
    // 198px, 9px over budget, so this case wrongly fell back to the
    // stacked-above-map layout despite there being real (measured: the
    // actual rendered legend was 175px tall) room to spare.
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'top', legendEntryCount: 5, columnGapLeft: 10, columnGapRight: 189, columnWidth: 302 }),
    );
    expect(result.legendColumnGapSide).toBe('right');
  });
});

describe('mapOffsetX (dragging the map to control column-gap docking)', () => {
  // Portrait map (height-bound, not width-bound) on a wide page so there's
  // real leftover row width to drag into: sMax = min(700/300, H/600) with
  // H=600 -> sMax=1, sMaxMapW=300, rowLeftover=700-300=400.
  const shared: Partial<LayoutInput> = {
    contentWidth: 700,
    availableHeight: 640, // H = 600 after SECTION_VERTICAL_CHROME
    mapNativeWidth: 300,
    mapNativeHeight: 600,
    legendPosition: 'top',
    legendEntryCount: 3, // horizontalLegendSize(3, 300) needs 106px - both gaps below clear it
    columnWidth: 300,
    columnGapLeft: 200,
    columnGapRight: 200,
  };

  it('docks left once the map is dragged close enough to the row\'s left bound', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetX: 10 } }));
    expect(result.legendColumnGapSide).toBe('left');
  });

  it('docks right once the map is dragged close enough to the row\'s right bound', () => {
    // rowLeftover(400) - offset(390) = 10, within MAP_EDGE_GAP_PROXIMITY.
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetX: 390 } }));
    expect(result.legendColumnGapSide).toBe('right');
  });

  it('falls back to no-gap mode when the map is dragged away from both bounds, even though both gaps fit', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetX: 200 } }));
    expect(result.legendColumnGapSide).toBeNull();
  });

  it('keeps the default larger-gap-wins behavior when the map has never been dragged', () => {
    const result = solveMissionLayout(baseInput({ ...shared, columnGapLeft: 250, columnGapRight: 200 }));
    expect(result.legendColumnGapSide).toBe('left');
  });

  it('resolves mapOffsetX/mapOffsetXMax from the actual solved map size once docked', () => {
    // legendColumnGapSide is non-null here, so the legend no longer shares
    // the map's sizing budget - mapW solves out to exactly sMaxMapW (300),
    // making rowLeftover exactly 700 - 300 = 400.
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapOffsetX: 10 } }));
    expect(result.mapOffsetX).toBe(10);
    expect(result.mapOffsetXMax).toBe(400);
  });

  it('defaults mapOffsetX to centered (half the leftover) when undragged', () => {
    const result = solveMissionLayout(baseInput({ ...shared, columnGapLeft: 250, columnGapRight: 200 }));
    expect(result.mapOffsetX).toBe(200);
    expect(result.mapOffsetXMax).toBe(400);
  });

  it('is meaningful (centered by default) for every legend position now, not just top - only the column-gap docking check stays top-only', () => {
    const result = solveMissionLayout(baseInput({ ...shared, legendPosition: 'right', legendEntryCount: 0 }));
    // blockWidth = mapW alone (no legend, no diagram) = 300; leftoverW = 700-300 = 400.
    expect(result.mapOffsetX).toBe(200);
    expect(result.mapOffsetXMax).toBe(400);
    expect(result.legendColumnGapSide).toBeNull();
  });
});

describe('mapOffsetY / generalized block leftover (moving the map in any legend position)', () => {
  it('defaults to flush-at-the-top (0) rather than centered, matching the pre-existing plain top-down flow', () => {
    const result = solveMissionLayout(
      baseInput({ contentWidth: 700, availableHeight: 900, mapNativeWidth: 300, mapNativeHeight: 300, legendPosition: 'right' }),
    );
    expect(result.mapOffsetY).toBe(0);
    expect(result.mapOffsetYMax).toBeGreaterThan(0);
  });

  it('clamps an explicit mapOffsetY override to the block\'s real leftover height', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 300,
        mapNativeHeight: 300,
        legendPosition: 'right',
        overrides: { mapOffsetY: 100000 },
      }),
    );
    expect(result.mapOffsetY).toBe(result.mapOffsetYMax);
  });

  it('gives a side legend no vertical leftover once the map already fills the available height', () => {
    const result = solveMissionLayout(
      baseInput({ contentWidth: 700, availableHeight: 340, mapNativeWidth: 300, mapNativeHeight: 300, legendPosition: 'right' }),
    );
    expect(result.mapOffsetYMax).toBe(0);
  });

  it("accounts for the legend's own width when computing a side legend's horizontal leftover", () => {
    // Both pinned to the same mapScale so mapW is identical in both cases -
    // isolates the legend's own width contribution to blockWidth/leftoverW
    // from the (separately tested) map-first sizing interaction.
    const base = {
      contentWidth: 700,
      availableHeight: 900,
      mapNativeWidth: 300,
      mapNativeHeight: 300,
      legendPosition: 'right' as const,
      overrides: { mapScale: 1 },
    };
    const withLegend = solveMissionLayout(baseInput({ ...base, legendEntryCount: 6 }));
    const withoutLegend = solveMissionLayout(baseInput({ ...base, legendEntryCount: 0 }));
    // The block is wider with a legend attached, so there's strictly less
    // leftover width to drag the block into.
    expect(withLegend.mapOffsetXMax).toBeLessThan(withoutLegend.mapOffsetXMax);
  });
});

describe('legendHeightOverride (corner-resize handle)', () => {
  it('is undefined in auto mode (no legendHeight override set)', () => {
    const result = solveMissionLayout(
      baseInput({ contentWidth: 700, availableHeight: 900, mapNativeWidth: 640, mapNativeHeight: 640, legendEntryCount: 6, legendPosition: 'right' }),
    );
    expect(result.legendHeightOverride).toBeUndefined();
  });

  it("clamps a side legend's height override to the map's own height, mirroring the width invariant", () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        overrides: { legendWidth: 200, legendHeight: 100000 },
      }),
    );
    expect(result.legendHeightOverride).toBe(result.legendMaxHeightBound);
    expect(result.legendMaxHeightBound).toBeLessThanOrEqual(result.mapHeight + 1);
  });

  it('clamps a top/bottom legend height override to the leftover vertical room beside the map', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'bottom',
        overrides: { legendWidth: 200, legendHeight: 100000 },
      }),
    );
    expect(result.legendHeightOverride).toBe(result.legendMaxHeightBound);
  });

  it('never lets legendMinHeight exceed legendMaxHeightBound', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 64,
        mapNativeHeight: 64,
        legendEntryCount: 6,
        legendPosition: 'right',
        overrides: { mapScale: 1 },
      }),
    );
    expect(result.legendMinHeight).toBeLessThanOrEqual(result.legendMaxHeightBound);
  });
});

describe('legendAlongOffset (sliding the legend along the map edge it is attached to)', () => {
  it('defaults to 0 (flush at the start bound) when undragged', () => {
    const result = solveMissionLayout(
      baseInput({ contentWidth: 700, availableHeight: 900, mapNativeWidth: 640, mapNativeHeight: 640, legendEntryCount: 6, legendPosition: 'right' }),
    );
    expect(result.legendAlongOffset).toBe(0);
  });

  it("gives a side legend room to slide vertically when it's shorter than the map, none when it fills the map's height", () => {
    const shortLegend = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'right',
        overrides: { mapScale: 1 },
      }),
    );
    expect(shortLegend.legendAlongOffsetMax).toBeGreaterThan(0);

    const noEntries = solveMissionLayout(
      baseInput({ contentWidth: 700, availableHeight: 900, mapNativeWidth: 640, mapNativeHeight: 640, legendEntryCount: 0, legendPosition: 'right' }),
    );
    expect(noEntries.legendAlongOffsetMax).toBe(0);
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
        overrides: { mapScale: 1, legendAlongOffset: 100000 },
      }),
    );
    expect(result.legendAlongOffset).toBe(result.legendAlongOffsetMax);
  });

  it('gives a top/bottom legend room to slide horizontally when narrower than the map', () => {
    const result = solveMissionLayout(
      baseInput({
        contentWidth: 700,
        availableHeight: 900,
        mapNativeWidth: 640,
        mapNativeHeight: 640,
        legendEntryCount: 6,
        legendPosition: 'bottom',
        overrides: { mapScale: 1 },
      }),
    );
    expect(result.legendAlongOffsetMax).toBeGreaterThan(0);
    expect(result.legendAlongOffsetMax).toBe(result.mapWidth - (result.legendWidthOverride ?? 0));
  });

  it('is 0 for a legend docked into a text-column gap (not adjacent to the map at all in that mode)', () => {
    const result = solveMissionLayout(
      baseInput({ legendPosition: 'top', legendEntryCount: 3, columnGapLeft: 150, columnGapRight: 130, columnWidth: 300 }),
    );
    expect(result.legendColumnGapSide).not.toBeNull();
    expect(result.legendAlongOffsetMax).toBe(0);
    expect(result.legendAlongOffset).toBe(0);
  });
});
