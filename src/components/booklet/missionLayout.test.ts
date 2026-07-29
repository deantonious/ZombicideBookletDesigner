import { describe, expect, it } from 'vitest';
import { MAP_LEGEND_GAP, SECTION_VERTICAL_CHROME, solveLegendBox, solveMissionLayout, type LayoutInput } from './missionLayout';
import type { EdgeSpan, MapSide } from '../map/tileDiagram';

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
    // maxRows = floor(900/76) = 11 >= 6 entries, so one column is enough.
    expect(solveLegendBox(6, 900, true)).toEqual({ columns: 1, rows: 6, width: 124, height: 456 });
  });

  it('grows columns (never capped) when a short span forces it, allowing width past any reference map width', () => {
    // maxRows = floor(160/76) = 2; 16 entries need ceil(16/2) = 8 columns to
    // fit within just 2 rows - there is no ceiling on this any more (the
    // old MAX_AUTO_COLUMNS), so it always reaches exactly what's needed.
    const result = solveLegendBox(16, 160, true);
    expect(result.columns).toBe(8);
    expect(result.rows).toBe(2);
    expect(result.height).toBeLessThanOrEqual(160);
    // Pin the deliberate reversal: a legend is now explicitly ALLOWED to
    // render wider than the map it sits beside (only the along-axis span
    // is a hard cap, not the map's own width) - width (8*78+46=670) here
    // comfortably exceeds a representative 300px "map width".
    expect(result.width).toBeGreaterThan(300);
  });

  it('sizes a wide horizontal span to exactly its content in a single row', () => {
    // (600 - 20) / 78 = 7.4 -> 7 columns fit, but only 7 entries are needed,
    // so the box is sized to those 7 columns, not the full 600px budget.
    expect(solveLegendBox(7, 600, false)).toEqual({ columns: 7, rows: 1, width: 7 * 78 + 20, height: 1 * 76 + 30 });
  });

  it('wraps a narrow horizontal span into more rows, never exceeding the span width', () => {
    // (300 - 20) / 78 = 3.59 -> 3 columns; 7 entries -> 3 rows.
    const result = solveLegendBox(7, 300, false);
    expect(result).toEqual({ columns: 3, rows: 3, width: 3 * 78 + 20, height: 3 * 76 + 30 });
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

  it('clamps an oversized legendHeight override to the span, not the (much taller) mapHeight', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendHeight: 100000 } }));
    expect(result.legendMaxHeightBound).toBe(result.edgeSpans.right.length);
    expect(result.legendMaxHeightBound).toBeLessThan(result.mapHeight);
  });

  it('still keeps the rendered legend within the span when legendWidth is squeezed down to a single column', () => {
    const result = solveMissionLayout(baseInput({ ...shared, overrides: { mapScale: 1, legendWidth: 1 } }));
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
  // availableHeight is 470, not the original 504: under the later two-pass
  // page-escalation gate, 504 of vertical room is enough for 6 entries to
  // fit using only the map's own along-axis extent (the second tier) at a
  // real, non-crushed scale - the escalation gate correctly does NOT reach
  // for the third tier there any more, since the map was never actually
  // crushed without it. That's the point of the gate (see the top-level
  // "page-escalation gate" describe block below for the paired counter-case
  // proving a merely-tight-but-not-crushed scenario stays unescalated). 470
  // is tight enough that the map genuinely bottoms out at minMapScale
  // without the page tier (verified directly), which is what this block is
  // actually meant to exercise: that the gate still rescues a REAL crush.
  const shared: Partial<LayoutInput> = {
    contentWidth: 644,
    availableHeight: 470,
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
  // 6 * ITEM_ROW_HEIGHT (76) = 456px. The estimate is deliberately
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
    // (legendHeight, 456px), so clamping against the real size grants MORE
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
