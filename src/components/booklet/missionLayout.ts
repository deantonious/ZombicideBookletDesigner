import type { LegendPosition, MissionLayoutOverrides, PageSize } from '../../data/types';
import { TILE_DIAGRAM_CHIP_PX, type EmptyRect } from '../map/tileDiagram';

// --- Tuned layout constants -------------------------------------------
// All hand-tuned pixel values read off print.css (see CLAUDE.md's Legend
// section) rather than measured from the DOM - this module has no DOM
// access at all, so every "does it fit" question has to be answered from
// these constants plus the caller-supplied measured availableHeight.

/** Gap between the map and its legend/diagram neighbors. */
export const MAP_LEGEND_GAP = 10;
/** Floor on the map's rendered size - below this it reads as a postage
 * stamp rather than a usable diagram; both the resize grip and the solver's
 * own auto-fit clamp to this. */
export const MIN_MAP_RENDER_SIZE = 120;
/** Vertical room `.mission-map-section` itself needs beyond the map/legend/
 * diagram content (its own padding, see print.css) - subtracted from the
 * measured available height up front. */
export const SECTION_VERTICAL_CHROME = 40;

// Token legend grid (see TokenLegendBox.tsx / .token-legend* in print.css).
// MUST stay in sync with .token-legend-grid's gap/padding there - these are
// re-derived by hand from the CSS, not measured, so a future CSS tweak to
// that rule has to be mirrored here too.
//
// Icon row (32px) + ~2-line label + row gap (6px, print.css's
// .token-legend-grid gap).
export const ITEM_ROW_HEIGHT = 76;
// Ceiling on how many columns/rows the auto-fit growth (sideLegendSize/
// horizontalLegendHeight) will add before giving up and letting the legend
// render bigger than the map instead - see those functions' comments.
// Raised from 4 - a side legend with many entries and a tall map (large
// maxRows) but capped too low here would need more rows than maxRows and
// overflow taller than the map (the documented rare-overflow exception);
// letting it use more columns first keeps it within the map's height in
// more real cases before falling back to that exception.
export const MAX_AUTO_COLUMNS = 8;
// One column's contribution to a side legend's width: a 70px item plus the
// 8px column gap.
export const COLUMN_WIDTH = 78;
// Constant part around a side legend's grid: 2x10px padding + ~30px
// triangle strip + 2x2px border (.token-legend is box-sizing:border-box,
// see print.css, so an inline width has to already include the border) -
// minus one over-counted column gap.
export const LEGEND_CHROME_WIDTH = 46;
// A horizontal (top/bottom) legend's grid uses CSS auto-fill instead of a
// fixed column count, so its height has to be estimated from a width
// budget the same way auto-fill would pack it - these three constants are
// only used for that estimate.
// Was 46 (~30px triangle strip + assumed 2x8px .token-legend-grid vertical
// padding), but print.css's actual grid padding is 2x4px, not 2x8px - a
// stale hand-derived estimate that had drifted from the real CSS. Re-tuned
// against real rendered heights (Playwright, varying entry counts AND
// varying label lengths, including long multi-word localized labels that
// wrap to 2-3 lines) rather than re-deriving the box model by hand a second
// time: 30 stays >= every measured height (real worst case: a 5-entry, one
// very-long-label legend measured 175px at 2 rows, comfortably under this
// constant's 76*2+30=182px estimate) while no longer being so conservative
// that a legend gets rejected from a column gap (see MissionPage's
// legendColumnGapSide) that it would actually fit in - the previous value
// rejected a real case that had 14px of genuine leftover room to spare.
// ITEM_ROW_HEIGHT is deliberately left untouched: it's the risky, more
// content-dependent per-item worst-case budget, and empirically already has
// enough slack on its own that only this stale fixed term needed correcting.
export const LEGEND_CHROME_HEIGHT = 30;
export const H_LEGEND_PADDING = 20; // 2x10px horizontal padding
export const H_LEGEND_ITEM = 78; // 70px item + 8px column gap

// Minimum width bounds for the legend width-resize grip (see
// MissionLayoutEditor) - one column/item is the smallest a legend can
// usefully render at. A top/bottom legend's actual floor is raised further
// below (see the legendMinWidth computation) to whatever width keeps its
// height from overflowing the space left under/beside the map.
const MIN_SIDE_LEGEND_WIDTH = LEGEND_CHROME_WIDTH + COLUMN_WIDTH;
const MIN_H_LEGEND_WIDTH = 70 + H_LEGEND_PADDING;

// Page CSS pixel size per PageSize (see .page[data-page-size] in
// print.css: 21cm x 29.7cm / 23.09cm x 27.94cm at 96dpi) - the bounds a
// freely-dragged required-tiles diagram is clamped inside.
export const PAGE_PX: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 },
  Zombicide: { width: 873, height: 1056 },
};

// Float-scan tolerance - the 100-step descending scan rarely lands exactly
// on a budget's edge, so comparisons allow a hair of slack rather than
// rejecting an essentially-exact fit due to rounding.
const EPS = 0.01;

// Slack applied only to a REAL measured legend height (see
// useLegendHeightProbe), not the horizontalLegendSize estimate - comparing
// two independent Math.round()'d getBoundingClientRect() reads (the column's
// gap and the probe's height, measured by two different components) can
// disagree by a pixel or two purely from where each one's sub-pixel value
// happened to round, with no real visual overlap either way. Reproduced
// live: a real mission measured a 175px legend against a 173px gap - a
// difference entirely inside normal rounding noise, not a genuine overflow -
// and was wrongly rejected before this was added. The estimate path doesn't
// need this - it already carries its own, much larger built-in safety margin.
const MEASURED_FIT_SLACK = 6;

// How close (px) the map's dragged left/right edge (see mapOffsetX below)
// has to sit to the map+legend row's own left/right bound to count as
// "docked" against that side - used only once the map has actually been
// dragged (overrides.mapOffsetX set); see legendColumnGapSide's header
// comment for the full rationale.
const MAP_EDGE_GAP_PROXIMITY = 24;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export interface SideLegendSize {
  columns: number;
  width: number;
  height: number;
}

/**
 * Auto (non-override) size of a left/right legend: "reduced to the minimum
 * content" - it starts at a single column and only adds more if a single
 * column would render taller than the map it sits beside (mapHeightPx),
 * capped at MAX_AUTO_COLUMNS and by whatever width is actually available
 * (maxWidth) - this picks the FEWEST columns that still fit, not "as many
 * columns as fit" (extra columns beyond what's needed to fit the map's
 * height would just waste width for no benefit). The one documented
 * exception: if even MAX_AUTO_COLUMNS/maxWidth columns still doesn't bring
 * the legend's height under the map's, it's allowed to render taller than
 * the map rather than cramming further - shrinking icons/text to force a
 * fit was explicitly rejected. A user can still widen the legend by hand
 * (TokenLegendBox's widthOverride branch, uncapped) past MAX_AUTO_COLUMNS
 * if they want more columns than the auto default would ever pick.
 */
export function sideLegendSize(entryCount: number, mapHeightPx: number, maxWidth?: number): SideLegendSize {
  if (entryCount === 0) return { columns: 0, width: 0, height: 0 };
  const maxRows = Math.max(1, Math.floor(mapHeightPx / ITEM_ROW_HEIGHT));
  const columnsByWidth =
    maxWidth !== undefined ? Math.max(1, Math.floor((maxWidth - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH)) : MAX_AUTO_COLUMNS;
  const columns = Math.min(MAX_AUTO_COLUMNS, columnsByWidth, Math.max(1, Math.ceil(entryCount / maxRows)));
  const rows = Math.ceil(entryCount / columns);
  return { columns, width: columns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH, height: rows * ITEM_ROW_HEIGHT };
}

export interface HorizontalLegendSize {
  columns: number;
  width: number;
  height: number;
}

/**
 * Auto (non-override) size of a top/bottom legend - the top/bottom
 * equivalent of sideLegendSize's "reduced to the minimum content" growth:
 * it starts with enough columns to hold every entry in a single row and
 * only wraps into more rows (fewer columns) if that single row would
 * render wider than widthPx (typically the map's own width - see
 * evaluate()). Sizing `width` to the columns actually needed - not to
 * whatever widthPx allows - is what keeps a handful of entries on a wide
 * map rendering as a small content-sized box instead of stretching (and
 * spreading out via a full-width auto-fill grid) across the map's full
 * width.
 */
export function horizontalLegendSize(entryCount: number, widthPx: number): HorizontalLegendSize {
  if (entryCount === 0) return { columns: 0, width: 0, height: 0 };
  const maxColumns = Math.max(1, Math.floor((widthPx - H_LEGEND_PADDING) / H_LEGEND_ITEM));
  const columns = Math.min(maxColumns, entryCount);
  const rows = Math.ceil(entryCount / columns);
  return { columns, width: columns * H_LEGEND_ITEM + H_LEGEND_PADDING, height: rows * ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT };
}

// 'free' = dragged off the flow entirely (overrides.diagramPosition set) -
// it occupies its own absolutely-positioned spot on the page and consumes
// no width/height budget from the map+legend block at all, unlike the
// other three placements.
export type DiagramPlacement = 'above' | 'beside' | 'inline' | 'free' | 'none';

export interface LayoutInput {
  /** CONTENT_WIDTH[pageSize] - the map-and-legend row's horizontal budget. */
  contentWidth: number;
  /** Measured leftover vertical space below the mission text columns (see
   * useAvailableMapSectionHeight) - null/generous fallback while unmeasured. */
  availableHeight: number;
  /** Full page CSS px size (PAGE_PX[pageSize]) - the bounds a freely
   * dragged diagram is clamped inside, independent of the text-column
   * budget above. */
  pageWidth: number;
  pageHeight: number;
  mapNativeWidth: number;
  mapNativeHeight: number;
  /** Distinct token names; 0 = no legend at all. */
  legendEntryCount: number;
  /** Already resolved via resolveLegendPosition - 'auto' never reaches here. */
  legendPosition: Exclude<LegendPosition, 'auto'>;
  /** Tile-bounds width/height in grid cells; 0 = no required-tiles diagram. */
  diagramCols: number;
  diagramRows: number;
  /** getInlineTileDiagramRect(tiles) - in NATIVE (unscaled) px. */
  inlineRectNative: EmptyRect | null;
  /** Unused vertical space at the bottom of each mission text column (see
   * useColumnGaps) - only consulted when legendPosition is 'top': lets the
   * legend opportunistically slot into a column's leftover space instead of
   * its own stacked row above the map, freeing that row's height for the
   * map. Null before the first measurement. */
  columnGapLeft: number | null;
  columnGapRight: number | null;
  /** Content-box width shared by both columns (`.column { flex: 50% }` - a
   * symmetric split, so one number covers either side). Null before the
   * first measurement. */
  columnWidth: number | null;
  /** Real rendered height of a 'top' legend at `columnWidth` (see
   * useLegendHeightProbe) - preferred over horizontalLegendSize's estimate
   * for the column-gap fits-check below when available, since text-wrapping
   * (and therefore real height) varies by browser/font rendering in ways no
   * fixed formula can predict exactly. Null only for the brief window before
   * the probe has measured (falls back to the estimate for that one render). */
  measuredColumnGapLegendHeight: number | null;
  overrides: MissionLayoutOverrides;
}

export interface LayoutResult {
  mapScale: number;
  mapWidth: number;
  mapHeight: number;
  /** Clamp bounds for the map resize grip. */
  minMapScale: number;
  maxMapScale: number;
  diagramPlacement: DiagramPlacement;
  /** Non-null iff diagramPlacement === 'inline'; NATIVE px, same as input. */
  inlineRect: EmptyRect | null;
  /** Non-null iff diagramPlacement === 'free' - the override clamped so the
   * whole diagCols x diagRows block stays inside the page. Page-relative px. */
  diagramPosition: { x: number; y: number } | null;
  /** TokenLegendBox's maxWidth prop - also used as MissionLayoutEditor's
   * drag-start fallback when the legend has no rendered DOM width yet. */
  legendMaxWidth: number | undefined;
  /** Clamped explicit legend width, or undefined to let it auto-size. */
  legendWidthOverride: number | undefined;
  /** Clamp bounds for the legend width-resize grip. */
  legendMinWidth: number;
  legendMaxWidthBound: number;
  /** Clamped explicit legend height (from the corner-resize handle), or
   * undefined to let rows follow from width alone (today's only
   * behavior). Forcing a smaller height (down to legendMinHeight) makes
   * TokenLegendBox pick more columns than width alone would need, i.e.
   * more, narrower rows - the mechanism for fitting a legend into a
   * manually-sized box near mission text. */
  legendHeightOverride: number | undefined;
  /** Clamp bounds for the legend corner-resize grip's height axis - a side
   * legend is capped at the map's own height (mirrors legendMaxWidthBound's
   * "legend <= map" invariant); a top/bottom legend is capped at whatever
   * vertical room is actually left beside the map. */
  legendMinHeight: number;
  legendMaxHeightBound: number;
  /** Resolved px distance the legend sits along the map's edge it's
   * attached to, from that edge's own start bound (top, for a side legend;
   * left, for a top/bottom one) - overrides.legendAlongOffset clamped to
   * legendAlongOffsetMax, or 0 (flush at the start bound) when unset. 0 for
   * a column-gap-docked legend (it isn't adjacent to the map at all in
   * that mode - see legendColumnGapSide). */
  legendAlongOffset: number;
  /** Clamp bound for the legend move handle's along-axis drag - how much of
   * the map's own perpendicular extent (height for a side legend, width for
   * top/bottom) isn't already filled by the legend's own size. 0 when the
   * legend already fills that extent, so the handle has nowhere useful to
   * slide. */
  legendAlongOffsetMax: number;
  /** Non-null iff the legend was opportunistically slotted into a text
   * column's leftover space instead of its own row above the map (see the
   * column-gap logic below) - MissionPage renders the legend as a child of
   * that column, without edit handles, instead of inside .map-and-legend
   * when this is set. */
  legendColumnGapSide: 'left' | 'right' | null;
  /** Resolved px distance of the solved map(+legend) block's left edge from
   * its own left bound within the section - overrides.mapOffsetX clamped to
   * the block's actual leftover width, or centered (half the leftover) when
   * unset, matching the default centering every position already got from
   * plain CSS margins before this existed. Meaningful for every
   * legendPosition (not just 'top' - see MissionLayoutEditor's move
   * handle). */
  mapOffsetX: number;
  /** Resolved px distance of the block's top edge from its own top bound -
   * overrides.mapOffsetY clamped to the block's actual leftover height, or 0
   * (flush at the top, today's default flow) when unset. */
  mapOffsetY: number;
  /** Clamp bounds for the map move handle - the block's actual leftover
   * width/height (0 when the block already fills the available space in
   * that axis, so the handle has nowhere useful to drag there). */
  mapOffsetXMax: number;
  mapOffsetYMax: number;
}

/**
 * Single source of truth for the mission page's map/legend/diagram layout.
 * Pure function, no DOM access - `availableHeight` is measured by the
 * caller (see useAvailableMapSectionHeight) and handed in.
 *
 * Overrides are desired values, clamped here every call rather than
 * mutated in the store - this is what makes the layout survive page-size
 * switches, map edits, and text growth without ever producing an
 * impossible (overlapping/off-page) layout: whatever the user asked for is
 * re-validated against the *current* available space on every render.
 *
 * Map sizing is map-first: the solved mapScale never depends on
 * overrides.legendWidth (see evaluate() below) - a legend resize can only
 * ever be clamped to fit around whatever the map already claimed, never
 * the other way around.
 *
 * The legend defaults to the smallest box that holds its own content - one
 * column for a side legend, one row for a top/bottom legend (see
 * sideLegendSize/horizontalLegendHeight) - and only grows (more columns for
 * a side legend, more rows for a top/bottom one) when that single
 * column/row would render bigger than the map it sits beside, up to
 * MAX_AUTO_COLUMNS. The one documented exception: if even that many
 * columns/rows still doesn't bring the legend within the map's size, it's
 * allowed to render bigger than the map rather than cramming further -
 * shrinking icons/text to force a fit was explicitly rejected. The manual
 * width-resize grip (MissionLayoutEditor) clamps to the map's own size as
 * its ceiling, and an "autosize" action (see AutosizeLegendButton) clears
 * `layout.legendWidth` to snap a manually resized/moved legend back to this
 * default.
 */
export function solveMissionLayout(input: LayoutInput): LayoutResult {
  const {
    contentWidth: W,
    availableHeight,
    pageWidth,
    pageHeight,
    legendEntryCount: entryCount,
    legendPosition,
    diagramCols,
    diagramRows,
    inlineRectNative,
    overrides,
  } = input;
  const nativeW = Math.max(1, input.mapNativeWidth);
  const nativeH = Math.max(1, input.mapNativeHeight);

  const hasLegend = entryCount > 0;
  const hasDiagram = diagramCols > 0 && diagramRows > 0;
  const legendIsSide = legendPosition === 'left' || legendPosition === 'right';
  const diagW = diagramCols * TILE_DIAGRAM_CHIP_PX;
  const diagH = diagramRows * TILE_DIAGRAM_CHIP_PX;

  // Hoisted above legendColumnGapSide (which needs sMax for its
  // mapOffsetX-proximity check below) - none of these three depend on the
  // legend/diagram placement decisions, only on the page/map geometry, so
  // computing them earlier changes nothing about their own values.
  const H = Math.max(0, availableHeight - SECTION_VERTICAL_CHROME);
  const sMin = Math.min(1, MIN_MAP_RENDER_SIZE / Math.max(nativeW, nativeH));
  // No upper cap at native resolution (1) - a small map should be allowed
  // to upscale and fill the available space; tile art is high-res enough
  // that CSS-scaling it up stays crisp. sMin/MIN_MAP_RENDER_SIZE is
  // unaffected - a map is never forced smaller than that floor either way.
  const sMax = Math.min(W / nativeW, H / nativeH);

  // Opportunistically slot a 'top' legend into whichever mission-text
  // column has enough leftover space instead of its own stacked row above
  // the map - only ever considered for 'top' (the only position the user
  // explicitly requested this for; 'bottom'/side legends are unaffected).
  // Deliberately independent of the FINAL mapScale (computed after the
  // scale scan below, which itself depends on this decision): the column
  // gaps come from the text columns' own layout, which never depends on how
  // big the map ends up.
  const legendColumnGapSide: 'left' | 'right' | null = (() => {
    if (legendPosition !== 'top' || !hasLegend || overrides.legendColumnGap === 'off') return null;
    if (input.columnWidth == null) return null;
    const required =
      input.measuredColumnGapLegendHeight != null
        ? Math.max(0, input.measuredColumnGapLegendHeight - MEASURED_FIT_SLACK)
        : horizontalLegendSize(entryCount, input.columnWidth).height;
    const leftFits = (input.columnGapLeft ?? 0) >= required - EPS;
    const rightFits = (input.columnGapRight ?? 0) >= required - EPS;
    if (!leftFits && !rightFits) return null;

    // Once the map has been manually dragged (mapOffsetX set), which side
    // (if any) it now sits close to takes priority over the "larger gap
    // wins" default below - lets the user pull a narrower/square map
    // toward whichever column's gap it should visually connect to, or pull
    // it away from both bounds to force the classic stacked-above layout
    // even where a gap would otherwise fit (exactly the two outcomes
    // requested: "close enough to the gap" docks it, "not" falls back).
    // Uses sMax (the map's absolute max size ignoring legend/diagram
    // budget, already computed above) rather than the final solved mapW,
    // which isn't known yet at this point - sMax is a lower bound on the
    // true leftover-width range but is a stable, non-circular stand-in for
    // it (the real mapW is solved *after* this decision and can only be
    // this size or smaller in non-gap mode, never bigger, since gap mode is
    // the only thing that lets the map grow past what the legend budget
    // would otherwise allow).
    if (overrides.mapOffsetX != null) {
      const sMaxMapW = nativeW * sMax;
      const rowLeftover = Math.max(0, W - sMaxMapW);
      const offsetX = clamp(overrides.mapOffsetX, 0, rowLeftover);
      const leftClose = offsetX <= MAP_EDGE_GAP_PROXIMITY + EPS;
      const rightClose = rowLeftover - offsetX <= MAP_EDGE_GAP_PROXIMITY + EPS;
      if (leftClose && leftFits) return 'left';
      if (rightClose && rightFits) return 'right';
      return null;
    }

    if (leftFits && rightFits) return (input.columnGapLeft ?? 0) >= (input.columnGapRight ?? 0) ? 'left' : 'right';
    return leftFits ? 'left' : 'right';
  })();
  // Whether the legend still needs to be accounted for in the map/diagram
  // scale-fit math below - false when it moved into a column gap, since it
  // no longer shares the map-and-legend row's width/height budget at all.
  const legendAffectsMapSizing = hasLegend && legendColumnGapSide === null;

  function inlineValid(s: number): boolean {
    if (!inlineRectNative) return false;
    return inlineRectNative.width * s >= diagW - EPS && inlineRectNative.height * s >= diagH - EPS;
  }

  // Width budget for a side legend at a given map width - the leftover
  // page space next to the map, floored at one column's minimum (so the
  // fit scan can still search sanely) but then capped at the map's own
  // width (mapW): the legend must never render wider than the map it sits
  // beside. When mapW itself is narrower than one column, the cap can't
  // be honored (sideLegendSize's own internal one-column floor still wins)
  // - the documented rare-overflow exception, not something to special-case
  // further here.
  function sideLegendWidthBudget(mapW: number, besideExtra: number): number {
    const leftover = W - mapW - MAP_LEGEND_GAP - besideExtra;
    return Math.min(Math.max(MIN_SIDE_LEGEND_WIDTH, leftover), mapW);
  }

  // Width/height the map+legend(+diagram) block would occupy at scale `s`
  // for a given candidate placement - the one function both the scan and
  // the final legend-bounds computation are built on, so they can never
  // disagree about what "fits" means. 'free' behaves exactly like 'inline'
  // here (no width/height contribution at all): a freely-dragged diagram
  // lives outside the map+legend flow entirely, so it never affects mapScale.
  function evaluate(s: number, placement: DiagramPlacement): { width: number; height: number } {
    const mapW = nativeW * s;
    const mapH = nativeH * s;
    const besideExtra = placement === 'beside' ? MAP_LEGEND_GAP + diagW : 0;

    let width = mapW + besideExtra;
    let height = mapH;

    if (legendAffectsMapSizing) {
      if (legendIsSide) {
        // Always sized by the auto-fit-growth formula, ignoring
        // overrides.legendWidth - map sizing must never depend on a legend
        // override (see this function's header comment); the override is
        // only clamped to fit around the already-solved map afterward.
        const budget = sideLegendWidthBudget(mapW, besideExtra);
        const legend = sideLegendSize(entryCount, mapH, budget);
        width = mapW + MAP_LEGEND_GAP + legend.width + besideExtra;
        height = Math.max(mapH, legend.height);
      } else {
        // Auto-sized to the map's own width alone - NOT mapW + besideExtra
        // (rowWidth): the invariant is "legend <= map", not "legend <=
        // map+diagram row". When the required-tiles diagram sits 'beside'
        // the map, besideExtra widens the *row* (map+gap+diagram) but must
        // not also widen what the legend is allowed to grow into, or the
        // legend would visibly span across the diagram too - exactly the
        // bug this replaced (mission 2: diagram 'beside' the map, legend
        // stretching to the full map+diagram row width). besideExtra still
        // belongs in `width` below (the row/page-fit check against W), just
        // not in the legend's own width bound.
        width = mapW + besideExtra;
        height = mapH + MAP_LEGEND_GAP + horizontalLegendSize(entryCount, mapW).height;
      }
    }

    if (placement === 'above') {
      height += MAP_LEGEND_GAP + diagH;
    }

    return { width, height };
  }

  function fitsAt(s: number, placement: DiagramPlacement): boolean {
    if (placement === 'inline' && !inlineValid(s)) return false;
    const { width, height } = evaluate(s, placement);
    return width <= W + EPS && height <= H + EPS;
  }

  // Descending scan, NOT binary search: a side legend's width is a step
  // function of scale (column count only drops at discrete thresholds), so
  // "fits at scale s" is not monotone in s - a binary search could converge
  // on a scale that doesn't actually fit.
  function bestScaleFor(placement: DiagramPlacement): number {
    if (sMax <= sMin) return sMin; // page already overfull - nothing to search
    const STEPS = 100;
    for (let i = 0; i <= STEPS; i++) {
      const s = sMax - ((sMax - sMin) * i) / STEPS;
      if (fitsAt(s, placement)) return s;
    }
    return sMin;
  }

  const candidates: DiagramPlacement[] = hasDiagram
    ? [...(inlineRectNative ? (['inline'] as const) : []), ...(!legendIsSide ? (['beside'] as const) : []), 'above']
    : ['none'];

  const PRIORITY: Record<DiagramPlacement, number> = { inline: 3, beside: 2, above: 1, free: 0, none: 0 };
  let autoPlacement = candidates[0];
  let autoScale = bestScaleFor(autoPlacement);
  for (const placement of candidates.slice(1)) {
    const scale = bestScaleFor(placement);
    if (scale > autoScale + EPS || (Math.abs(scale - autoScale) <= EPS && PRIORITY[placement] > PRIORITY[autoPlacement])) {
      autoPlacement = placement;
      autoScale = scale;
    }
  }

  let chosen: DiagramPlacement =
    overrides.diagramPlacement && (candidates as string[]).includes(overrides.diagramPlacement)
      ? overrides.diagramPlacement
      : autoPlacement;

  // A dragged-free position always wins over diagramPlacement entirely -
  // it's a direct placement decision (like dragging a blood stain), not
  // one of the auto-search candidates above.
  if (hasDiagram && overrides.diagramPosition) {
    chosen = 'free';
  }

  let maxMapScale = chosen === autoPlacement ? autoScale : bestScaleFor(chosen);
  let mapScale = overrides.mapScale != null ? clamp(overrides.mapScale, sMin, maxMapScale) : maxMapScale;

  // A manual shrink can invalidate an 'inline' placement that used to fit -
  // fall back the same way the auto-placement search would have.
  if (chosen === 'inline' && !inlineValid(mapScale)) {
    chosen = candidates.includes('beside') ? 'beside' : 'above';
    maxMapScale = bestScaleFor(chosen);
    mapScale = overrides.mapScale != null ? clamp(overrides.mapScale, sMin, maxMapScale) : maxMapScale;
  }

  const finalPlacement: DiagramPlacement = hasDiagram ? chosen : 'none';

  const mapW = nativeW * mapScale;
  const mapH = nativeH * mapScale;
  const besideExtra = finalPlacement === 'beside' ? MAP_LEGEND_GAP + diagW : 0;

  let legendMaxWidth: number | undefined;
  let legendMinWidth = 0;
  let legendMaxWidthBound = 0;
  let legendWidthOverride: number | undefined;
  let legendHeightOverride: number | undefined;
  let legendMinHeight = 0;
  let legendMaxHeightBound = 0;

  if (legendColumnGapSide) {
    // Stretched to fill exactly the column's own leftover rectangle -
    // width is the column's content-box width outright (this is real,
    // otherwise-wasted space the column itself already owns, not an
    // arbitrary stretch across unrelated content the way the old "legend
    // stretches to the map's full width" behavior was - see this file's
    // header comment on horizontalLegendSize for why that was rejected in
    // the map-width case). Height is left to the grid's own content fit
    // (horizontalLegendSize), already guaranteed to fit within the
    // measured gap by legendColumnGapSide's own fits-check above.
    const w = input.columnWidth ?? 0;
    legendMaxWidth = w;
    legendMaxWidthBound = w;
    legendMinWidth = Math.min(MIN_H_LEGEND_WIDTH, w);
    legendWidthOverride = w;
  } else if (hasLegend) {
    if (legendIsSide) {
      const budget = sideLegendWidthBudget(mapW, besideExtra);
      legendMaxWidth = budget;
      legendMaxWidthBound = budget;
      // Guard against the rare-overflow case (map narrower than one
      // column - see sideLegendWidthBudget) flipping min > max: the floor
      // must never sit above the map-capped ceiling, or an override could
      // clamp to something wider than the map again.
      legendMinWidth = Math.min(MIN_SIDE_LEGEND_WIDTH, legendMaxWidthBound);
      // Side legends still auto-size from sideLegendSize's own mapHeight/
      // maxWidth formula (growing columns as needed to fit) when there's no
      // override - leave legendWidthOverride undefined so that formula
      // keeps running.
      legendWidthOverride =
        overrides.legendWidth != null ? clamp(overrides.legendWidth, legendMinWidth, legendMaxWidthBound) : undefined;
      // Mirrors the width invariant on the perpendicular axis: a side
      // legend's height can be dragged down (via the corner-resize handle)
      // to force more columns into fewer, shorter rows, but never past the
      // map's own height.
      legendMaxHeightBound = mapH;
      legendMinHeight = Math.min(ITEM_ROW_HEIGHT, legendMaxHeightBound);
      legendHeightOverride =
        overrides.legendHeight != null ? clamp(overrides.legendHeight, legendMinHeight, legendMaxHeightBound) : undefined;
    } else {
      // Capped at the map's own width ALONE - NOT mapW + besideExtra
      // (rowWidth). The invariant is "legend <= map", not "legend <=
      // map+diagram row" (besideExtra only belongs in the row/page-fit
      // width check, see evaluate()'s matching comment).
      legendMaxWidth = mapW;
      legendMaxWidthBound = mapW;
      // A narrower top/bottom legend packs into fewer columns, so it needs
      // MORE rows (taller) - a too-narrow top/bottom legend would overflow
      // the page below the map. Raise the floor so the width grip can't be
      // dragged past the point where the resulting row count no longer
      // fits the leftover vertical space (only 'above' also eats into that
      // space - 'free'/'beside'/'inline'/'none' don't cost any extra
      // height here), then guard the same rare-overflow case as the side
      // branch above (a map narrow enough that even this floor exceeds the
      // map-capped ceiling).
      const leftover = H - mapH - MAP_LEGEND_GAP - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
      const rowsAllowed = Math.max(1, Math.floor((leftover - LEGEND_CHROME_HEIGHT) / ITEM_ROW_HEIGHT));
      const colsNeeded = Math.ceil(entryCount / rowsAllowed);
      const requiredWidth = H_LEGEND_PADDING + colsNeeded * H_LEGEND_ITEM;
      legendMinWidth = Math.min(Math.max(MIN_H_LEGEND_WIDTH, requiredWidth), legendMaxWidthBound);
      // Auto mode sizes to the minimum content needed (horizontalLegendSize)
      // rather than leaving this undefined and letting CSS stretch
      // .token-legend to match its sibling's width - a handful of entries on
      // a wide map would otherwise stretch (and spread out via a full-width
      // auto-fill grid) across the map's entire width instead of rendering
      // as a small content-sized box. This also subsumes the old
      // diagram-'beside' special case (forcing mapW to stop the legend from
      // stretching across `.map-row` instead of just the map) - an always-
      // explicit width wins over CSS stretch regardless of placement.
      legendWidthOverride = clamp(
        overrides.legendWidth ?? horizontalLegendSize(entryCount, legendMaxWidthBound).width,
        legendMinWidth,
        legendMaxWidthBound,
      );
      // Height ceiling is whatever vertical room is actually left beside the
      // map (the same `leftover` the width floor above was derived from) -
      // a manually shorter height just forces more columns per row via
      // TokenLegendBox, same mechanism as the side-legend branch.
      const oneRowHeight = ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT;
      legendMaxHeightBound = Math.max(oneRowHeight, leftover);
      legendMinHeight = Math.min(oneRowHeight, legendMaxHeightBound);
      legendHeightOverride =
        overrides.legendHeight != null ? clamp(overrides.legendHeight, legendMinHeight, legendMaxHeightBound) : undefined;
    }
  }

  // Generalized map(+legend) block repositioning (MissionLayoutEditor's map
  // move handle) - a pure repositioning of the sizes already solved above
  // (mapScale, legendWidthOverride/legendHeightOverride never depend on
  // this), so dragging can never shrink the map or change the legend's own
  // size. Meaningful for every legendPosition now (not just 'top', which is
  // all the old mapOffsetX supported) - default (both overrides unset)
  // reproduces exactly what plain CSS (`margin: 10px auto`, or 'top's old
  // inline override) already produced: horizontally centered (leftover
  // split evenly, matching margin:auto), vertically flush at the top
  // (today's plain top-down flow, no vertical centering) - so an untouched
  // mission's rendering is unchanged.
  //
  // The column-gap-docked legend isn't part of this block at all (it
  // renders inside the text column instead - see MissionPage), so the
  // block there is just the map(+diagram) alone, same as having no legend.
  let blockWidth: number;
  let blockHeight: number;
  if (legendColumnGapSide) {
    blockWidth = mapW + besideExtra;
    blockHeight = mapH;
  } else if (legendIsSide) {
    const renderedLegendWidth = hasLegend
      ? (legendWidthOverride ?? sideLegendSize(entryCount, mapH, legendMaxWidthBound).width)
      : 0;
    blockWidth = mapW + besideExtra + (hasLegend ? MAP_LEGEND_GAP + renderedLegendWidth : 0);
    blockHeight = mapH;
  } else {
    const renderedLegendHeight = hasLegend
      ? (legendHeightOverride ?? horizontalLegendSize(entryCount, legendWidthOverride ?? mapW).height)
      : 0;
    blockWidth = Math.max(mapW + besideExtra, hasLegend ? (legendWidthOverride ?? 0) : 0);
    blockHeight = mapH + (hasLegend ? MAP_LEGEND_GAP + renderedLegendHeight : 0);
  }
  // 'above' is its own block outside .map-and-legend entirely (rendered
  // before it in .mission-map-section - see MissionPage), already excluded
  // from H by the scale-scan's fitsAt height check - mirror that same
  // subtraction here so the block's own leftover-height math doesn't also
  // count that space as available to drag into.
  const blockAvailableH = H - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
  const leftoverW = Math.max(0, W - blockWidth);
  const leftoverH = Math.max(0, blockAvailableH - blockHeight);
  const mapOffsetX = clamp(overrides.mapOffsetX ?? leftoverW / 2, 0, leftoverW);
  const mapOffsetY = clamp(overrides.mapOffsetY ?? 0, 0, leftoverH);
  const mapOffsetXMax = leftoverW;
  const mapOffsetYMax = leftoverH;

  // How far the legend can slide along the map's edge it's attached to
  // (MissionLayoutEditor's legend move handle), independent of the block
  // repositioning above - a side legend slides vertically within the map's
  // own height, a top/bottom legend slides horizontally within the map's
  // own width (never besideExtra - same "legend <= map, not map+diagram
  // row" invariant as its size budgets). A column-gap-docked legend isn't
  // adjacent to the map at all, so it never gets this either.
  let legendAlongOffsetMax = 0;
  if (hasLegend && !legendColumnGapSide) {
    if (legendIsSide) {
      const renderedLegendHeight = legendHeightOverride ?? sideLegendSize(entryCount, mapH, legendMaxWidthBound).height;
      legendAlongOffsetMax = Math.max(0, mapH - renderedLegendHeight);
    } else {
      legendAlongOffsetMax = Math.max(0, mapW - (legendWidthOverride ?? 0));
    }
  }
  const legendAlongOffset = clamp(overrides.legendAlongOffset ?? 0, 0, legendAlongOffsetMax);

  let diagramPosition: { x: number; y: number } | null = null;
  if (finalPlacement === 'free' && overrides.diagramPosition) {
    const maxX = Math.max(0, pageWidth - diagW);
    const maxY = Math.max(0, pageHeight - diagH);
    diagramPosition = {
      x: clamp(overrides.diagramPosition.x, 0, maxX),
      y: clamp(overrides.diagramPosition.y, 0, maxY),
    };
  }

  return {
    mapScale,
    mapWidth: Math.round(mapW),
    mapHeight: Math.round(mapH),
    minMapScale: sMin,
    maxMapScale,
    diagramPlacement: finalPlacement,
    inlineRect: finalPlacement === 'inline' ? inlineRectNative : null,
    diagramPosition,
    legendMaxWidth,
    legendWidthOverride,
    legendMinWidth,
    legendMaxWidthBound,
    legendHeightOverride,
    legendMinHeight,
    legendMaxHeightBound,
    legendAlongOffset,
    legendAlongOffsetMax,
    legendColumnGapSide,
    mapOffsetX,
    mapOffsetY,
    mapOffsetXMax,
    mapOffsetYMax,
  };
}
