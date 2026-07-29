import type { LegendPosition, MissionLayoutOverrides, PageSize } from '../../data/types';
import { TILE_DIAGRAM_CHIP_PX, type EmptyRect, type MapSide, type EdgeSpan } from '../map/tileDiagram';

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
// constant's 76*2+30=182px estimate).
// ITEM_ROW_HEIGHT is deliberately left untouched: it's the risky, more
// content-dependent per-item worst-case budget, and empirically already has
// enough slack on its own that only this stale fixed term needed correcting.
export const LEGEND_CHROME_HEIGHT = 30;
export const H_LEGEND_PADDING = 20; // 2x10px horizontal padding
export const H_LEGEND_ITEM = 78; // 70px item + 8px column gap

// Minimum width bounds for the legend width-resize grip (see
// MissionLayoutEditor) - one column/item is the smallest a legend can
// usefully render at. A top/bottom legend's actual floor is raised further
// (see the legendMinWidth computation below) to whatever width keeps its
// height from overflowing the room actually left beside the map.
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

/** Safety inset on the upward block drag: the measured column gap is
 * consumed conservatively so the map can't land on the last line of
 * mission text if the gap measurement is a frame stale (font swap, text
 * edit). Also silently absorbs the ~20px the block already sits below the
 * columns (.mission-map-section's 10px padding + .map-and-legend's 10px
 * margin), deliberately not reclaimed - exact accounting would mean two
 * more hand-mirrored CSS constants for at most 20px of extra travel. */
const COLUMN_GAP_SAFETY = 8;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export interface LegendBox {
  columns: number;
  rows: number;
  width: number;
  height: number;
}

/**
 * Auto (non-override) size of a legend along one edge of the map -
 * "reduced to the minimum content" for BOTH orientations now, not just
 * side legends: given how much room the legend has ALONG the map's edge
 * (`alongLimit` - see solveMissionLayout's edgeSpans resolution, not the
 * map's full width/height any more), it picks the fewest rows (side) or
 * columns (horizontal) that keep the along-axis extent within that limit,
 * growing the AWAY axis (more columns for a side legend, more rows for a
 * horizontal one) instead. There is deliberately NO column ceiling any
 * more (the old MAX_AUTO_COLUMNS) - capping away-axis growth is exactly
 * what used to force the legend to overflow past the map's own ends; now
 * the away axis is free to grow as far as it needs to, and it's the along
 * axis that's hard-capped by the edge-flush tile span.
 */
export function solveLegendBox(entryCount: number, alongLimit: number, isSide: boolean): LegendBox {
  if (entryCount === 0) return { columns: 0, rows: 0, width: 0, height: 0 };
  if (isSide) {
    // ALONG = height. Fewest columns that keep the rows within the cap.
    const maxRows = Math.max(1, Math.floor(alongLimit / ITEM_ROW_HEIGHT));
    const columns = Math.max(1, Math.ceil(entryCount / maxRows));
    const rows = Math.ceil(entryCount / columns);
    return { columns, rows, width: columns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH, height: rows * ITEM_ROW_HEIGHT };
  }
  // ALONG = width. Enough columns for one row, capped by the span.
  const maxColumns = Math.max(1, Math.floor((alongLimit - H_LEGEND_PADDING) / H_LEGEND_ITEM));
  const columns = Math.min(maxColumns, entryCount);
  const rows = Math.ceil(entryCount / columns);
  return { columns, rows, width: columns * H_LEGEND_ITEM + H_LEGEND_PADDING, height: rows * ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT };
}

/**
 * The along-axis limit actually used to size the legend: the FIRST (in
 * ascending order) of the candidate limits - `spanAlong` (the edge-flush
 * tile span), `fullAlong` (the map's own full extent on that axis), and,
 * ONLY when `allowPageEscalation` is true, `pageAlong` (the page's own
 * content budget on that axis: the row's contentWidth for a top/bottom
 * legend, the measured available height for a side one) - whose resulting
 * AWAY-axis extent fits within `awayRoom`, or the LAST (largest along /
 * thinnest away) candidate if none of them do - see `fitLegend` below for
 * the full escalation rationale, and `solveMissionLayout`'s two-pass search
 * for why the page tier is conditional at all. Duplicate/non-positive
 * candidates are dropped before walking the list (spanAlong and fullAlong
 * are frequently equal - a full-width map edge - and walking the same along
 * value twice would just waste a solveLegendBox call).
 * Factored out of `fitLegend` so both it and the post-solve bounds
 * computation (`legendMaxWidthBound`/`legendMaxHeightBound`/
 * `legendAlongOffsetMax`/`legendAlongExtent`) derive the SAME decision
 * instead of two copies that could drift apart.
 */
function resolvedLegendAlongLimit(
  entryCount: number,
  spanAlong: number,
  fullAlong: number,
  pageAlong: number,
  awayRoom: number,
  isSide: boolean,
  allowPageEscalation: boolean,
): number {
  if (entryCount === 0) return spanAlong;
  const raw = allowPageEscalation ? [spanAlong, fullAlong, pageAlong] : [spanAlong, fullAlong];
  const candidates = [...new Set(raw.filter((v) => v > 0))].sort((a, b) => a - b);
  if (candidates.length === 0) return spanAlong;
  for (const along of candidates) {
    const box = solveLegendBox(entryCount, along, isSide);
    const away = isSide ? box.width : box.height;
    if (away <= awayRoom + EPS) return along;
  }
  return candidates[candidates.length - 1];
}

/**
 * The legend as actually sized, applying the edge-span along-cap only while
 * it can be honored without pushing the legend past the room available on
 * its away axis.
 *
 * The cap makes the legend grow thicker AWAY from the map rather than past
 * the ends of the tiles it's attached to (see getMapEdgeSpans). But away
 * room is finite - and for a top/bottom legend it's the page's *vertical*
 * leftover, which is far tighter than a side legend's horizontal leftover.
 * Left unchecked this feeds back on itself through the scale scan: a short
 * span makes the legend thicker, a thicker legend doesn't fit, the scan
 * shrinks the map, a smaller map means a shorter span, and so on down to
 * MIN_MAP_RENDER_SIZE. That was reproduced live - an XXX/XX./X.. map with a
 * bottom legend collapsed the map to a 120x120 postage stamp.
 *
 * So when honoring the span cap would need more away room than exists, the
 * cap yields to the map's own full extent on that axis instead (the
 * behavior that predates edge spans) - the legend then runs past the
 * edge-flush tiles, which is a lesser evil than a postage-stamp map.
 *
 * That second tier has its own floor, though: a NARROW map has a small full
 * extent too, so a legend with enough entries can still be forced into more
 * rows/columns than the away room allows, which (through the scale scan)
 * still crushes the map trying to make room - reproduced live as a 6-entry
 * bottom legend on a narrow map running off the bottom of the page while
 * the map shrank to MIN_MAP_RENDER_SIZE. There is a THIRD, last-resort tier
 * for exactly that case: the page's own content budget on that axis
 * (pageAlong - contentWidth for a top/bottom legend, the available height
 * for a side one), which lets the legend spread wider (or taller) than the
 * map itself entirely. A legend overhanging its map on every side is still
 * far more readable than a legend running off the page beside a crushed
 * map - but escalating past the map's own extent also means the legend
 * overhangs the map, which the edge-span rule otherwise forbids, so it is
 * only worth doing when the alternative is a map crushed to the floor: a
 * merely SMALLER map (still above MIN_MAP_RENDER_SIZE) is the better trade
 * and must NOT trigger this tier just because the away axis is a bit
 * cramped (reproduced live as a `top` legend rendering full-page-width
 * against a much narrower map merely because vertical room was tight, with
 * the map nowhere near its floor). That's why this tier is gated by the
 * caller-supplied `allowPageEscalation` rather than always being a
 * candidate - see `solveMissionLayout`'s two-pass search, which only turns
 * it on when the non-escalated solve already bottomed the map out at
 * `sMin`. `resolvedLegendAlongLimit` walks whichever candidates are in play
 * (two or three, depending on `allowPageEscalation`) in ascending order and
 * returns the first that fits `awayRoom`, or the largest (last) if none do
 * - see its own doc comment.
 */
function fitLegend(
  entryCount: number,
  spanAlong: number,
  fullAlong: number,
  pageAlong: number,
  awayRoom: number,
  isSide: boolean,
  allowPageEscalation: boolean,
): { box: LegendBox; alongLimit: number } {
  if (entryCount === 0) return { box: { columns: 0, rows: 0, width: 0, height: 0 }, alongLimit: spanAlong };
  const alongLimit = resolvedLegendAlongLimit(entryCount, spanAlong, fullAlong, pageAlong, awayRoom, isSide, allowPageEscalation);
  return { box: solveLegendBox(entryCount, alongLimit, isSide), alongLimit };
}

/**
 * Resolves the actual rendered column/row grid once a manual width and/or
 * height override is folded in on top of solveLegendBox's auto grid -
 * TokenLegendBox no longer derives any column math of its own (see
 * LayoutResult.legendColumns), so this is the one place that decision gets
 * made. `auto.columns` doubles as the along-limit-derived bound the override
 * can never cross: for a side legend more columns means SHORTER rows (so
 * the limit sets a column MINIMUM - `auto.columns` is already the fewest
 * columns that fit the limit, fewer would overflow it), for a horizontal
 * legend more columns means WIDER content (so the limit sets a column
 * MAXIMUM - `auto.columns` is already the most columns that fit the limit,
 * more would overflow it). A width override picks the column count
 * directly; a height override can only ever force MORE columns (shorter
 * rows) than that, never fewer - shrinking a legend by dragging it shorter
 * only ever reflows into more, narrower columns, matching the width
 * override's own resize direction. The limit cap is applied last either way
 * (`Math.max`/`Math.min` against `auto.columns`), so it always wins over
 * whatever the overrides ask for.
 *
 * `alongLimit` here is NOT always the raw edge-flush span - the caller
 * passes whatever `resolvedLegendAlongLimit` decided (see `fitLegend`'s
 * doc comment): the span itself when it can be honored, or the map's full
 * along-axis extent when honoring it would starve the legend's away axis.
 * Passing the wrong one here would let a width/height override clamp
 * against a cap the actual render isn't honoring, fighting the resize grip.
 */
function resolveLegendGrid(
  entryCount: number,
  alongLimit: number,
  isSide: boolean,
  wantWidth: number | null,
  wantHeight: number | null,
): LegendBox {
  if (entryCount === 0) return { columns: 0, rows: 0, width: 0, height: 0 };
  const auto = solveLegendBox(entryCount, alongLimit, isSide);
  let columns: number;
  if (isSide) {
    const colsW = wantWidth != null ? Math.max(1, Math.floor((wantWidth - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH)) : auto.columns;
    const colsH =
      wantHeight != null ? Math.max(1, Math.ceil(entryCount / Math.max(1, Math.floor(wantHeight / ITEM_ROW_HEIGHT)))) : 1;
    columns = Math.max(auto.columns, colsW, colsH);
  } else {
    const colsW = wantWidth != null ? Math.max(1, Math.floor((wantWidth - H_LEGEND_PADDING) / H_LEGEND_ITEM)) : auto.columns;
    const colsH =
      wantHeight != null
        ? Math.max(1, Math.ceil(entryCount / Math.max(1, Math.floor((wantHeight - LEGEND_CHROME_HEIGHT) / ITEM_ROW_HEIGHT))))
        : 1;
    columns = Math.min(auto.columns, Math.max(colsW, colsH));
  }
  const rows = Math.ceil(entryCount / columns);
  return isSide
    ? { columns, rows, width: columns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH, height: rows * ITEM_ROW_HEIGHT }
    : { columns, rows, width: columns * H_LEGEND_ITEM + H_LEGEND_PADDING, height: rows * ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT };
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
   * useColumnGaps) - UPWARD DRAG ROOM ONLY now: there is no more
   * opportunistic docking decision keyed on these (the legend is always
   * attached to a map edge - see edgeSpansNative below); they only feed
   * mapOffsetYMin, capping how far the map(+legend) block may be dragged
   * up into a column's genuinely-empty leftover space. Null before the
   * first measurement (treated as 0 - no upward room yet). */
  columnGapLeft: number | null;
  columnGapRight: number | null;
  /** getMapEdgeSpans(tiles) - NATIVE px, bounding-box-origin relative. All
   * four sides so the editor's drop zones can preview each side's real
   * extent. A zero-length span (empty map) falls back to the map's full
   * extent on that axis. */
  edgeSpansNative: Record<MapSide, EdgeSpan>;
  /** The left column's real TEXT right edge (its own box right edge minus
   * its own padding-right, `.page .column`'s 10px - see print.css) and the
   * right column's real TEXT left edge (box left edge plus its own
   * padding-left), both in the SAME coordinate space mapOffsetX lives in
   * (.mission-map-section's own content-box left edge) - so gapAbove below
   * can tell whether a dragged block's horizontal range actually overlaps a
   * column's TEXT, not just its (padded) box. Deliberately NOT a single
   * "split line": a raw box-edge split is too coarse - the first 10px
   * inside a column's own box is padding, not text, so a block that
   * overlaps a column's box by less than its padding overlaps no content at
   * all (see gapAbove's own comment for the bug this fixes). Both null
   * before first measurement - gapAbove treats null as "conservatively
   * assume both columns" (the smaller gap), same as the old columnSplitX
   * did. */
  columnTextRightOfLeft: number | null;
  columnTextLeftOfRight: number | null;
  /** The legend's REAL rendered extent along the map edge it's attached to
   * (height for a left/right legend, width for a top/bottom one), measured
   * from the DOM (see useMeasuredLegendAlong). Null before the first
   * measurement.
   *
   * Used ONLY to clamp legendAlongOffsetMax. Every SIZING decision still
   * uses the hand-tuned estimates (ITEM_ROW_HEIGHT etc.), which
   * deliberately over-budget - feeding a measurement into sizing would
   * close a feedback loop (measure -> resize -> measure -> ...). Clamping a
   * user-set offset is loop-safe precisely because it can never change the
   * legend's own size, only where along the edge it sits. Without this the
   * clamp uses the (conservative) estimate and stops the drag well short of
   * the map's own bottom/right edge - a real bug: a 316px legend estimated
   * at 380px lost 64px of travel, so a drag that wrote the correct
   * along-offset (100) into the store still rendered only 36px of it once
   * the estimate-based clamp re-clamped the override on the next solve. */
  measuredLegendAlong: number | null;
  overrides: MissionLayoutOverrides;
}

export interface LayoutResult {
  mapScale: number;
  mapWidth: number;
  mapHeight: number;
  /** Lower clamp bound for the map resize grip - the map is never forced
   * smaller than this (MIN_MAP_RENDER_SIZE at native resolution). */
  minMapScale: number;
  /** Upper clamp bound for the map resize grip. Usually the exact same
   * auto-fit ceiling mapScale itself defaults to (bestScaleFor against H) -
   * BUT when the map+legend block has been dragged up into empty
   * column-gap space (a negative overrides.mapOffsetY - see mapOffsetYMin
   * below), this is instead solved against a WIDENED budget (H +
   * upwardShift), so a manual resize can claim the vertical room the drag
   * just freed below the block. The auto (no-override) mapScale
   * deliberately does NOT use this widened value - only a manual mapScale
   * override, and this exported bound, ever see it; see
   * solveMissionLayout's `upwardShift`/`autoCeiling` block for the full
   * derivation. */
  maxMapScale: number;
  diagramPlacement: DiagramPlacement;
  /** Non-null iff diagramPlacement === 'inline'; NATIVE px, same as input. */
  inlineRect: EmptyRect | null;
  /** Non-null iff diagramPlacement === 'free' - the override clamped so the
   * whole diagCols x diagRows block stays inside the page. Page-relative px. */
  diagramPosition: { x: number; y: number } | null;
  /** The four edge spans in SCALED px (native x mapScale, empty-map
   * fallback already applied) - what the along-axis clamps below are built
   * from, and what the editor's drop zones preview for each side. */
  edgeSpans: Record<MapSide, EdgeSpan>;
  /** Resolved rendered grid (see resolveLegendGrid) - TokenLegendBox no
   * longer derives ANY column math itself, that duplication was a standing
   * source of solver/render disagreement. 0 when there is no legend. */
  legendColumns: number;
  /** Explicit inline width for .token-legend, or undefined to let CSS
   * width:fit-content size it. MUST stay undefined for an un-overridden
   * SIDE legend: COLUMN_WIDTH/LEGEND_CHROME_WIDTH over-estimate the real
   * CSS width by ~12-15px (real = 37 + 75*columns), so forcing an explicit
   * width there would render visibly too wide. Horizontal legends keep
   * today's always-explicit behavior. */
  legendWidth: number | undefined;
  /** Rendered height (solver-side only, never written to CSS). */
  legendHeight: number;
  /** Clamp bounds for the legend width-resize grip. Capped by the edge
   * span the legend is attached to, NOT the map's own width/height any
   * more - a legend can now legitimately render wider (side) or taller
   * (horizontal) than the map, so long as it stays within the span of
   * tiles that actually reach that edge. That span cap is itself
   * conditional, not absolute: see fitLegend's doc comment - when honoring
   * it would starve the legend's away axis (e.g. a top/bottom legend with a
   * short bottom span and little vertical room), the bound widens to the
   * map's own full along-axis extent instead, so the map is never forced
   * to shrink just to keep the legend within a too-short span. And ONLY
   * when even THAT isn't enough room to avoid crushing the map to
   * MIN_MAP_RENDER_SIZE (a narrow map whose full extent still can't fit the
   * legend within the away room) does the bound widen once more to the
   * page's own content budget on that axis - the legend is then allowed to
   * render wider (or taller) than the map itself, the last (opt-in) link in
   * fitLegend's escalation chain. A merely tight away axis that doesn't
   * actually bottom out the map does NOT reach this third tier - see
   * solveMissionLayout's two-pass search. */
  legendMinWidth: number;
  legendMaxWidthBound: number;
  legendMinHeight: number;
  legendMaxHeightBound: number;
  /** Effective along-axis extent the legend is allowed to occupy on its
   * attached side - the edge-flush span, or whatever larger limit the cap
   * yielded to (see fitLegend). Exposed so MissionLayoutEditor can redo the
   * along-drag clamp against the legend's REAL measured size instead of the
   * solver's deliberately-slack estimate, which otherwise stops the drag
   * short of the map's own bottom/right edge. */
  legendAlongExtent: number;
  /** Resolved px distance the legend sits along the map edge it's attached
   * to, measured from that edge's own edge-flush span start (NOT the map's
   * bounding-box start) - overrides.legendAlongOffset clamped to
   * [legendAlongOffsetMin, legendAlongOffsetMax], or the span's own start
   * (flush with the edge-flush tiles) when unset. This is a deliberate
   * semantic change from the old "always measured/defaulted from 0": for
   * an irregular map the edge-flush span doesn't necessarily start at the
   * bounding box's own origin, and the legend should default to sitting
   * flush with the tiles it's actually attached to, not the bounding box. */
  legendAlongOffset: number;
  /** Clamp bounds for the legend move handle's along-axis drag - the span
   * the legend is attached to, shrunk by however much of it the legend's
   * own rendered along-extent already fills. `legendAlongOffsetMax` is
   * computed against `input.measuredLegendAlong` when available (the
   * legend's real DOM size), falling back to the same estimate
   * legendHeight/legendWidth were sized from otherwise - see
   * LayoutInput.measuredLegendAlong's own doc comment for why using the
   * estimate here (rather than for sizing) was the actual bug: it made the
   * drag stop well short of the map's own bottom/right edge. */
  legendAlongOffsetMin: number;
  legendAlongOffsetMax: number;
  /** Resolved px distance of the solved map(+legend) block's left edge from
   * its own left bound within the section - overrides.mapOffsetX clamped to
   * the block's actual leftover width, or centered (half the leftover) when
   * unset, matching the default centering every position already got from
   * plain CSS margins before this existed. */
  mapOffsetX: number;
  /** Clamp bound for the map move handle's horizontal drag. */
  mapOffsetXMax: number;
  /** Resolved px distance of the block's top edge from its own top bound -
   * overrides.mapOffsetY clamped to [mapOffsetYMin, mapOffsetYMax], or 0
   * (flush at the top, today's default flow) when unset. */
  mapOffsetY: number;
  /** Clamp bound for the map move handle's downward drag - the block's
   * actual leftover height (0 when the block already fills the available
   * space, so the handle has nowhere useful to drag there). */
  mapOffsetYMax: number;
  /** NEGATIVE or 0 - how far the block may be dragged UP into genuinely
   * empty mission-text-column space directly above it (see columnGapLeft/
   * columnGapRight and COLUMN_GAP_SAFETY). Purely a drag-range bound: never
   * changes mapScale, legendWidth, legendHeight, or legendColumns - moving
   * the block up trades unused text-column space for map real estate
   * visually, but the sizes already solved above never depend on where the
   * block ends up sitting. NOTE the one deliberate exception: dragging the
   * block up (a negative override here) DOES widen maxMapScale, the
   * resize-grip's own CEILING (see that field's doc comment and
   * solveMissionLayout's `upwardShift`) - "moving never changes the size" is
   * still true, "moving never changes the size ceiling" is not, and that is
   * the intended fix, not a bug; do not "correct" maxMapScale to ignore this
   * again. Computed per-ELEMENT (the map, and the legend
   * when present each get their own horizontal span and their own top
   * offset within the block) and combined with a `min` - see the `elements`
   * computation in solveMissionLayout for the full model; every legend
   * position (not just 'top') can end up with a more negative (roomier)
   * figure than the whole block's own span alone would give, whenever that
   * position's legend has a narrower/differently-offset footprint than the
   * map. */
  mapOffsetYMin: number;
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
 * The legend is ALWAYS attached to one of the map's four sides. Its extent
 * ALONG that side is capped by the span of tiles that actually reach that
 * edge (getMapEdgeSpans/edgeSpansNative) - not the map's own full
 * width/height, and not the page's own content budget either - UNLESS
 * honoring that cap would need more room on the legend's AWAY axis than is
 * actually available there (see fitLegend), in which case the cap yields to
 * the map's full along-axis extent. This is a priority order, not
 * independent rules: (1) the map stays as big as it can, (2) the legend
 * fits in the room actually available, (3) the legend stays within the
 * edge-flush span - or, failing that, the map's own extent - best-effort,
 * yielded when (1) and (2) can't otherwise hold. Without the yield, a short
 * span (e.g. an L-shaped map with only one cell of edge-flush tiles on the
 * leg the legend attaches to) forces the legend thicker on its away axis,
 * which can shrink how much of the page's available room the map+legend
 * block fits into, which shrinks mapScale, which shrinks the (scaled) span
 * further, which forces the legend thicker still - a feedback loop that was
 * reproduced live, collapsing the map to MIN_MAP_RENDER_SIZE (a 120x120
 * postage stamp) for a bottom legend with a 1-cell span and little vertical
 * room.
 *
 * The same feedback loop can still occur one tier up on a genuinely NARROW
 * map (whose own full along-axis extent is small too) - reproduced live as
 * a 6-entry bottom legend running off the bottom of the page beside a map
 * crushed to MIN_MAP_RENDER_SIZE. For THAT case only, there's a third,
 * opt-in tier: the page's own content budget on that axis (contentWidth for
 * a top/bottom legend, the measured available height for a side one),
 * which lets the legend spread wider (or taller) than the map itself
 * entirely. This tier is deliberately NOT part of the default candidate
 * chain, because escalating past the map's own extent means the legend
 * overhangs the map - the very thing the edge-span rule exists to prevent -
 * so it's only worth it when the alternative is a map crushed to the floor,
 * not merely a smaller one. `solveMissionLayout` runs the whole
 * placement/scale search twice to decide this: once with the page tier
 * off, and - only if that solve bottoms the map out at `sMin` - again with
 * it on, keeping whichever pass produced the larger scale (see the
 * `allowPageEscalation` two-pass block below). A `top` legend rendering
 * full-page-width against a map that was merely tight on vertical room,
 * not actually crushed, was the reproduced bug this two-pass gate fixes -
 * the ungated version escalated any time the away axis was cramped, not
 * only when the map had nowhere left to shrink. Overflow that isn't
 * span-cap-driven (more entries than even the largest along-axis tier
 * allowed in a given pass can hold in a single run) still makes the legend
 * thicker AWAY from the map instead of longer alongside it (solveLegendBox)
 * - there is no ceiling on that away-axis growth, so a legend can
 * legitimately render wider (side) or taller (horizontal) than the map
 * itself, so long as it never overhangs past whichever along-axis limit
 * (span, map extent, or - only when the two-pass gate opened it - page
 * budget) is in force.
 *
 * One ceiling is deliberately NOT tied to the same budget as everything
 * above: LayoutResult.maxMapScale (the resize grip's upper bound) is solved
 * against a WIDENED vertical budget, H + upwardShift, whenever the map+legend
 * block has been dragged up into empty column-gap space (see the
 * `upwardShift`/`autoCeiling` block partway through this function and
 * maxMapScale's own doc comment) - a manual resize may claim that freed room
 * even though the auto (no-override) mapScale, and every legend
 * size/column figure, still never do.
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
    columnGapLeft,
    columnGapRight,
    columnTextRightOfLeft,
    columnTextLeftOfRight,
    overrides,
  } = input;
  const nativeW = Math.max(1, input.mapNativeWidth);
  const nativeH = Math.max(1, input.mapNativeHeight);

  const hasLegend = entryCount > 0;
  const hasDiagram = diagramCols > 0 && diagramRows > 0;
  const legendIsSide = legendPosition === 'left' || legendPosition === 'right';
  const diagW = diagramCols * TILE_DIAGRAM_CHIP_PX;
  const diagH = diagramRows * TILE_DIAGRAM_CHIP_PX;

  // Native-px span the legend is allowed to run along its attached edge -
  // the union extent of edge-flush tiles on that side, or (for an empty
  // map, where getMapEdgeSpans returns all-zero spans) the map's own full
  // extent on that axis as a fallback so an empty/placeholder map doesn't
  // wrongly zero out the legend's along-axis budget.
  const attachedSpanNative = input.edgeSpansNative[legendPosition];
  const spanFallbackNative = legendIsSide ? nativeH : nativeW;
  const alongSpanNative = attachedSpanNative.length || spanFallbackNative;

  const H = Math.max(0, availableHeight - SECTION_VERTICAL_CHROME);
  const sMin = Math.min(1, MIN_MAP_RENDER_SIZE / Math.max(nativeW, nativeH));
  // No upper cap at native resolution (1) - a small map should be allowed
  // to upscale and fill the available space; tile art is high-res enough
  // that CSS-scaling it up stays crisp. sMin/MIN_MAP_RENDER_SIZE is
  // unaffected - a map is never forced smaller than that floor either way.
  const sMax = Math.min(W / nativeW, H / nativeH);

  // How far the block has been dragged UP into empty column-gap space (see
  // mapOffsetYMin below), and so how much room has opened up BELOW it that a
  // MANUAL resize may claim (see the `upwardShift > 0` ceiling block further
  // down). Derived from the RAW STORED OVERRIDE (overrides.mapOffsetY), never
  // from a solved value - using the solved mapOffsetY instead would feed back
  // on itself, since that is clamped by mapOffsetYMin, which depends on the
  // legend size, which depends on the very scale this figure feeds. Bounded
  // by the LARGER of the two measured column gaps so a wildly negative
  // override (e.g. -10000, an unclamped drag mid-gesture) can't inflate the
  // ceiling past what a column gap could plausibly free up.
  //
  // IMPORTANT: this feeds ONLY the manual-resize ceiling (maxMapScale) below
  // - never H itself, and never the auto (no-override) mapScale/legendWidth/
  // legendHeight/legendColumns. "Dragging the block up never changes the
  // map's size" is still exactly true. What's now DELIBERATELY false is
  // "dragging the block up never changes the map's size CEILING" - that's
  // the whole point of this: a dragged-up block frees real vertical room a
  // manual resize should be allowed to claim, even though the auto-fit
  // itself must keep rendering identically to before. Do not "restore" an
  // H-only ceiling here thinking this is scope creep - see
  // missionLayout.test.ts's upwardShift/maxMapScale regression block.
  const upwardShift = clamp(-(overrides.mapOffsetY ?? 0), 0, Math.max(columnGapLeft ?? 0, columnGapRight ?? 0));

  function inlineValid(s: number): boolean {
    if (!inlineRectNative) return false;
    return inlineRectNative.width * s >= diagW - EPS && inlineRectNative.height * s >= diagH - EPS;
  }

  // Width/height the map+legend(+diagram) block would occupy at scale `s`
  // for a given candidate placement - the one function both the scan and
  // the final legend-bounds computation are built on, so they can never
  // disagree about what "fits" means. 'free' behaves exactly like 'inline'
  // here (no width/height contribution at all): a freely-dragged diagram
  // lives outside the map+legend flow entirely, so it never affects mapScale.
  // `allowPageEscalation` just threads through to fitLegend's third tier -
  // see solveMissionLayout's two-pass search for why this is a parameter
  // rather than always-on.
  // `budget` is the vertical (H-axis) room this evaluation is checked
  // against - it defaults to H (every pre-existing call site: the ordinary
  // auto-fit scan) but is threaded through explicitly so the SAME function
  // can also be re-run against a WIDENED budget (H + upwardShift) to compute
  // the extended manual-resize ceiling further down, without a second,
  // parallel fitting routine that could drift from this one.
  function evaluate(
    s: number,
    placement: DiagramPlacement,
    allowPageEscalation: boolean,
    budget: number = H,
  ): { width: number; height: number } {
    const mapW = nativeW * s;
    const mapH = nativeH * s;
    const besideExtra = placement === 'beside' ? MAP_LEGEND_GAP + diagW : 0;

    let width = mapW + besideExtra;
    let height = mapH;

    if (hasLegend) {
      if (legendIsSide) {
        const awayRoom = W - mapW - MAP_LEGEND_GAP - besideExtra;
        const { box: legend } = fitLegend(entryCount, alongSpanNative * s, nativeH * s, budget, awayRoom, true, allowPageEscalation);
        width = mapW + MAP_LEGEND_GAP + legend.width + besideExtra;
        height = Math.max(mapH, legend.height);
      } else {
        const awayRoom = budget - mapH - MAP_LEGEND_GAP - (placement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
        const { box: legend } = fitLegend(entryCount, alongSpanNative * s, nativeW * s, W, awayRoom, false, allowPageEscalation);
        width = mapW + besideExtra;
        height = mapH + MAP_LEGEND_GAP + legend.height;
      }
    }

    if (placement === 'above') {
      height += MAP_LEGEND_GAP + diagH;
    }

    return { width, height };
  }

  function fitsAt(s: number, placement: DiagramPlacement, allowPageEscalation: boolean, budget: number = H): boolean {
    if (placement === 'inline' && !inlineValid(s)) return false;
    const { width, height } = evaluate(s, placement, allowPageEscalation, budget);
    return width <= W + EPS && height <= budget + EPS;
  }

  // Descending scan, NOT binary search: a legend's along-axis span is
  // fixed (capped by alongSpanNative), but its AWAY-axis size is a step
  // function of scale (column/row count only drops at discrete
  // thresholds), so "fits at scale s" is not monotone in s - a binary
  // search could converge on a scale that doesn't actually fit. This is
  // even more true than it used to be: solveLegendBox's column count is
  // now `ceil(n / floor(span*s / ROW_H))`, a step function nested inside
  // another step function, so the "fits" predicate has strictly more
  // discontinuities than the old capped/leftover-width formula did.
  function bestScaleFor(placement: DiagramPlacement, allowPageEscalation: boolean, budget: number = H): number {
    // scanMax mirrors sMax's own formula but against `budget` instead of the
    // fixed H - reuses the precomputed sMax for the (overwhelmingly common)
    // unwidened case rather than recomputing an identical value. A widened
    // budget also has to widen the scan's own starting point, not just the
    // fitsAt check below it - without this the scan would still cap out at
    // the un-widened sMax and never reach a scale the wider budget allows.
    const scanMax = budget === H ? sMax : Math.min(W / nativeW, budget / nativeH);
    if (scanMax <= sMin) return sMin; // page already overfull - nothing to search
    const STEPS = 100;
    for (let i = 0; i <= STEPS; i++) {
      const s = scanMax - ((scanMax - sMin) * i) / STEPS;
      if (fitsAt(s, placement, allowPageEscalation, budget)) return s;
    }
    return sMin;
  }

  const candidates: DiagramPlacement[] = hasDiagram
    ? [...(inlineRectNative ? (['inline'] as const) : []), ...(!legendIsSide ? (['beside'] as const) : []), 'above']
    : ['none'];

  const PRIORITY: Record<DiagramPlacement, number> = { inline: 3, beside: 2, above: 1, free: 0, none: 0 };

  // Runs the full auto-placement search at a given escalation setting -
  // factored out so it can be run twice (see the two-pass comment below).
  function runPlacementSearch(allowPageEscalation: boolean): { placement: DiagramPlacement; scale: number } {
    let placement = candidates[0];
    let scale = bestScaleFor(placement, allowPageEscalation);
    for (const candidate of candidates.slice(1)) {
      const candidateScale = bestScaleFor(candidate, allowPageEscalation);
      if (
        candidateScale > scale + EPS ||
        (Math.abs(candidateScale - scale) <= EPS && PRIORITY[candidate] > PRIORITY[placement])
      ) {
        placement = candidate;
        scale = candidateScale;
      }
    }
    return { placement, scale };
  }

  // Two-pass search: the page-content-budget tier (fitLegend's third tier)
  // lets the legend overhang the map's own extent, which the edge-span rule
  // otherwise forbids - so it's only worth paying for when the alternative
  // is a map crushed all the way to MIN_MAP_RENDER_SIZE, not merely a
  // smaller-than-ideal one. Pass 1 solves with the tier OFF; only if that
  // genuinely bottoms the map out at sMin do we re-solve with it ON and
  // keep whichever pass produced the larger scale. A merely smaller map is
  // the better trade; an unreadable one (crushed to the floor) is not.
  const withoutEscalation = runPlacementSearch(false);
  let autoPlacement = withoutEscalation.placement;
  let autoScale = withoutEscalation.scale;
  let usedPageEscalation = false;
  if (withoutEscalation.scale <= sMin + EPS) {
    const withEscalation = runPlacementSearch(true);
    if (withEscalation.scale > withoutEscalation.scale + EPS) {
      autoPlacement = withEscalation.placement;
      autoScale = withEscalation.scale;
      usedPageEscalation = true;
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

  // The AUTO ceiling - identical to what this function always computed,
  // solved against the un-widened H. The no-override mapScale must stay
  // pinned to THIS value (see upwardShift's own comment above): an untouched
  // or merely-repositioned mission renders identically to before this fix.
  const autoCeiling = chosen === autoPlacement ? autoScale : bestScaleFor(chosen, usedPageEscalation);

  // The MANUAL-resize ceiling - re-solved against H + upwardShift when the
  // block has been dragged up (upwardShift > 0), reusing bestScaleFor rather
  // than a second fitting routine, and passing the SAME `usedPageEscalation`
  // flag the winning auto pass used so the two ceilings stay consistent with
  // each other. Equals autoCeiling whenever upwardShift is 0 (unset/positive
  // mapOffsetY, or no column-gap room) - a pure no-op for the overwhelming
  // majority of missions that have never been dragged up. This is the
  // exported LayoutResult.maxMapScale AND what a mapScale override clamps
  // against - it is NOT what the auto (no-override) mapScale uses.
  let maxMapScale = upwardShift > 0 ? bestScaleFor(chosen, usedPageEscalation, H + upwardShift) : autoCeiling;
  let mapScale = overrides.mapScale != null ? clamp(overrides.mapScale, sMin, maxMapScale) : autoCeiling;

  // A manual shrink can invalidate an 'inline' placement that used to fit -
  // fall back the same way the auto-placement search would have. Both
  // ceilings need re-solving here too, for the exact same reason as above -
  // forgetting the extended one would silently re-clamp a manual resize back
  // down to the smaller, un-widened ceiling after an inline->beside/above
  // fallback, even though the block is still dragged up.
  if (chosen === 'inline' && !inlineValid(mapScale)) {
    chosen = candidates.includes('beside') ? 'beside' : 'above';
    const fallbackAutoCeiling = bestScaleFor(chosen, usedPageEscalation);
    maxMapScale = upwardShift > 0 ? bestScaleFor(chosen, usedPageEscalation, H + upwardShift) : fallbackAutoCeiling;
    mapScale = overrides.mapScale != null ? clamp(overrides.mapScale, sMin, maxMapScale) : fallbackAutoCeiling;
  }

  const finalPlacement: DiagramPlacement = hasDiagram ? chosen : 'none';

  const mapW = nativeW * mapScale;
  const mapH = nativeH * mapScale;
  const besideExtra = finalPlacement === 'beside' ? MAP_LEGEND_GAP + diagW : 0;

  // Scaled edge spans (native x final mapScale, empty-map fallback already
  // applied) - the along-axis budget everything below is built from, and
  // what the caller (MissionLayoutEditor's drop zones) previews for all
  // four sides, not just the attached one.
  function fallbackNative(side: MapSide): number {
    return side === 'top' || side === 'bottom' ? nativeW : nativeH;
  }
  function scaledSpan(side: MapSide): EdgeSpan {
    const raw = input.edgeSpansNative[side];
    return { start: raw.start * mapScale, length: (raw.length || fallbackNative(side)) * mapScale };
  }
  const edgeSpans: Record<MapSide, EdgeSpan> = {
    top: scaledSpan('top'),
    right: scaledSpan('right'),
    bottom: scaledSpan('bottom'),
    left: scaledSpan('left'),
  };
  const spanStart = edgeSpans[legendPosition].start;
  const spanLen = edgeSpans[legendPosition].length;

  // The along-axis limit actually in force at the final solved mapScale -
  // the edge span itself, UNLESS honoring it would starve the legend's away
  // axis past the room actually available (see fitLegend's doc comment), in
  // which case it yields, first to the map's own full along-axis extent,
  // then (only if `usedPageEscalation` won the two-pass search above) to
  // the page's own content budget on that axis as a last resort. This is
  // the exact same decision `evaluate()` made per scan step (using the same
  // winning `usedPageEscalation` flag), re-derived here at the final scale
  // so the bounds below and the actually-rendered grid (resolveLegendGrid,
  // right below) can never disagree about what cap is in force.
  const legendAwayRoom = legendIsSide
    ? W - mapW - MAP_LEGEND_GAP - besideExtra
    : H - mapH - MAP_LEGEND_GAP - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
  const legendFullAlong = legendIsSide ? mapH : mapW;
  const legendPageAlong = legendIsSide ? H : W;
  const legendAlongCap = hasLegend
    ? resolvedLegendAlongLimit(entryCount, spanLen, legendFullAlong, legendPageAlong, legendAwayRoom, legendIsSide, usedPageEscalation)
    : spanLen;

  // Legend clamp bounds - capped by legendAlongCap (the attached edge's own
  // span, or the map's full along-axis extent if the span cap yielded -
  // see this function's header comment and fitLegend's doc comment).
  let legendMinWidth = 0;
  let legendMaxWidthBound = 0;
  let legendMinHeight = 0;
  let legendMaxHeightBound = 0;

  if (hasLegend) {
    if (legendIsSide) {
      legendMaxHeightBound = legendAlongCap;
      legendMinHeight = Math.min(ITEM_ROW_HEIGHT, legendMaxHeightBound);
      // How much page width is actually left over beside the map - the
      // legend's own width floor is allowed to reach at least this far
      // (an override wider than the minimum-content width but still
      // within the leftover space is a reasonable ask), on top of
      // whatever the along-cap-derived required width already demands.
      const awayRoom = legendAwayRoom;
      const rowsAllowed = Math.max(1, Math.floor(legendAlongCap / ITEM_ROW_HEIGHT));
      const requiredWidth = Math.ceil(entryCount / rowsAllowed) * COLUMN_WIDTH + LEGEND_CHROME_WIDTH;
      legendMaxWidthBound = Math.max(MIN_SIDE_LEGEND_WIDTH, requiredWidth, awayRoom);
      legendMinWidth = Math.min(Math.max(MIN_SIDE_LEGEND_WIDTH, requiredWidth), legendMaxWidthBound);
    } else {
      legendMaxWidthBound = legendAlongCap;
      const awayRoom = legendAwayRoom;
      const rowsAllowed = Math.max(1, Math.floor((awayRoom - LEGEND_CHROME_HEIGHT) / ITEM_ROW_HEIGHT));
      const requiredWidth = H_LEGEND_PADDING + Math.ceil(entryCount / rowsAllowed) * H_LEGEND_ITEM;
      legendMinWidth = Math.min(Math.max(MIN_H_LEGEND_WIDTH, requiredWidth), legendMaxWidthBound);
      const oneRow = ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT;
      legendMaxHeightBound = Math.max(oneRow, awayRoom);
      legendMinHeight = Math.min(oneRow, legendMaxHeightBound);
    }
  }

  const wantW = hasLegend && overrides.legendWidth != null ? clamp(overrides.legendWidth, legendMinWidth, legendMaxWidthBound) : null;
  const wantH =
    hasLegend && overrides.legendHeight != null ? clamp(overrides.legendHeight, legendMinHeight, legendMaxHeightBound) : null;

  const grid = hasLegend
    ? resolveLegendGrid(entryCount, legendAlongCap, legendIsSide, wantW, wantH)
    : { columns: 0, rows: 0, width: 0, height: 0 };
  const legendColumns = grid.columns;
  const legendHeight = grid.height;
  const legendWidth: number | undefined = !hasLegend ? undefined : legendIsSide ? (wantW != null ? grid.width : undefined) : grid.width;

  // How far the legend can slide along the map's edge it's attached to
  // (MissionLayoutEditor's legend move handle) - measured from the
  // attached span's own start (spanStart), not the map's bounding-box
  // origin (see legendAlongOffset's doc comment on LayoutResult). Uses
  // legendAlongCap, not the raw spanLen, so the slide range matches
  // whichever along-axis extent the legend is actually rendered within
  // when the span cap has yielded.
  const renderedAlong = legendIsSide ? legendHeight : (legendWidth ?? 0);
  // The offset-max clamp uses the REAL measured along-extent when the
  // caller has one (see LayoutInput.measuredLegendAlong's doc comment) -
  // the estimate above (renderedAlong) is deliberately conservative for
  // SIZING purposes, which makes it wrong for this clamp specifically: a
  // legend that renders smaller than its estimate has real travel room the
  // estimate-based clamp would otherwise refuse. Using the measurement here
  // can never feed back into sizing (legendHeight/legendWidth/legendColumns
  // above are already fixed by this point), so this stays loop-safe.
  const clampAlong = hasLegend ? (input.measuredLegendAlong ?? renderedAlong) : renderedAlong;
  const legendAlongOffsetMin = hasLegend ? spanStart : 0;
  const legendAlongOffsetMax = hasLegend ? Math.max(spanStart, spanStart + legendAlongCap - clampAlong) : 0;
  const legendAlongOffset = hasLegend
    ? clamp(overrides.legendAlongOffset ?? spanStart, legendAlongOffsetMin, legendAlongOffsetMax)
    : 0;

  // Generalized map(+legend) block repositioning (MissionLayoutEditor's map
  // move handle) - a pure repositioning of the sizes already solved above
  // (mapScale/legendWidth/legendHeight never depend on this), so dragging
  // can never shrink the map or change the legend's own size. Default
  // (both overrides unset) reproduces exactly what plain CSS
  // (`margin: 10px auto`) already produced: horizontally centered
  // (leftover split evenly, matching margin:auto), vertically flush at the
  // top (today's plain top-down flow, no vertical centering).
  let blockWidth: number;
  let blockHeight: number;
  if (legendIsSide) {
    const renderedLegendWidth = hasLegend ? (legendWidth ?? grid.width) : 0;
    blockWidth = mapW + besideExtra + (hasLegend ? MAP_LEGEND_GAP + renderedLegendWidth : 0);
    blockHeight = mapH;
  } else {
    blockWidth = Math.max(mapW + besideExtra, hasLegend ? (legendWidth ?? 0) : 0);
    blockHeight = mapH + (hasLegend ? MAP_LEGEND_GAP + legendHeight : 0);
  }
  // 'above' is its own block outside .map-and-legend entirely (rendered
  // before it in .mission-map-section - see MissionPage), already excluded
  // from H by the scale-scan's fitsAt height check - mirror that same
  // subtraction here so the block's own leftover-height math doesn't also
  // count that space as available to drag into.
  const blockAvailableH = H - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
  const leftoverW = Math.max(0, W - blockWidth);
  const mapOffsetX = clamp(overrides.mapOffsetX ?? leftoverW / 2, 0, leftoverW);
  const mapOffsetXMax = leftoverW;

  // Genuinely-empty column space directly above a given horizontal range
  // (same coordinate space as mapOffsetX/blockWidth: .mission-map-section's
  // own content box). Straddling both columns means only the SMALLER gap is
  // empty across the whole range; sitting entirely under one column gets
  // that column's own gap. Null columnTextRightOfLeft/columnTextLeftOfRight
  // (pre-measurement) conservatively means "both" (the smaller of the two,
  // or 0 if neither has been measured yet either).
  //
  // Tests against each column's TEXT edge (columnTextRightOfLeft/
  // columnTextLeftOfRight), not the raw column BOX edge a plain 50/50 split
  // line would give: `.page .column` has 10px of padding (see print.css), so
  // the first 10px inside a column's own box holds no text at all. A block
  // that overlaps a column's box by less than that padding overlaps no
  // content - treating that as a collision with the column was a knife-edge
  // bug (a real block sitting 377..692 against a column split at 382
  // overlapped the left column's BOX by only 5px, well within its 10px
  // padding, yet was charged the left column's tiny gap instead of the
  // empty right column's) that cost the whole upward drag.
  function gapAbove(left: number, right: number): number {
    const overL = columnTextRightOfLeft == null || left < columnTextRightOfLeft - EPS;
    const overR = columnTextLeftOfRight == null || right > columnTextLeftOfRight + EPS;
    const gapL = columnGapLeft ?? 0;
    const gapR = columnGapRight ?? 0;
    return overL && overR ? Math.min(gapL, gapR) : overL ? gapL : overR ? gapR : 0;
  }

  const blockL = mapOffsetX;
  const blockR = mapOffsetX + blockWidth;

  // Upward drag room, generalized: the block's top edge is made of up to
  // two ELEMENTS - the map (always present) and the legend (when
  // hasLegend) - each with its own horizontal span and its own TOP OFFSET
  // within the block (how far down from the block's own top edge that
  // element's own top edge sits). Dragging the block up by T only pulls a
  // given element into the columns' genuinely-empty space once T exceeds
  // that element's own top offset - so the combined room is:
  //
  //   upwardRoom = min over elements of ( gapAbove(el.left, el.right) + el.topOffset )
  //
  // History: this replaced an earlier version that used only the WHOLE
  // block's horizontal span for every position, which broke down for
  // 'top' - 'top' stacks the legend ABOVE the map (column-reverse), and
  // the legend is very often narrower than the map beneath it, so a
  // legend sitting entirely under a short, near-empty column still got
  // stuck with whatever tiny gap the wider map below it had under a long,
  // busy column, even though only the legend itself intrudes into the
  // columns' area for the first stretch of upward travel. That was first
  // fixed with a 'top'-only two-tier special case (legend-only tier vs.
  // whole-block tier, `Math.min`'d together). This is that same idea
  // generalized to every position via per-element topOffset, replacing the
  // narrower special case:
  //
  //   'top':          map topOffset = legendHeight + gap, legend topOffset = 0
  //   'bottom':       map topOffset = 0,                  legend topOffset = mapH + gap
  //   'left'/'right': map topOffset = 0,                  legend topOffset = legendAlongOffset
  //
  // A side ('left'/'right') legend's "along" axis - the one
  // legendAlongOffset slides it on - is VERTICAL, so for those two
  // positions legendAlongOffset directly IS the legend's own top-within-
  // block offset, not a horizontal position (see TokenLegendBox.tsx's
  // marginTop, used for side legends, vs. marginLeft, used for top/bottom
  // ones, for the same alongOffset prop).
  //
  // Horizontal spans: 'left'/'right' derive an EXACT per-element span,
  // since .map-and-legend.pos-left/pos-right's flex order pins down
  // exactly where the map and legend each start (row: map then legend;
  // row-reverse: legend then map) - the same composition blockWidth
  // itself is already built from just above. 'top'/'bottom' instead reuse
  // the WHOLE block's span (blockL/blockR) as the map element's span - a
  // deliberate conservative fallback, not an exact "map-row-only" span:
  // align-items:flex-start puts both the map and the legend flush at the
  // block's own horizontal start for those two positions (see print.css's
  // comment on pos-bottom/pos-top using flex-start, not stretch), so the
  // map's true span is always a SUBSET of the block's, making the block
  // span a safe (if occasionally slightly pessimistic) stand-in. This is
  // also the same simplification the original 'top'-only special case's
  // map tier already made, so reusing it here is what keeps 'top's numbers
  // (and missionLayout.test.ts's "bug 2 regression" describe block, which
  // asserts against them unmodified) numerically identical to before.
  const elements: { left: number; right: number; topOffset: number }[] = [];
  if (legendIsSide && hasLegend) {
    const renderedLegendWidth = legendWidth ?? grid.width;
    if (legendPosition === 'right') {
      elements.push({ left: mapOffsetX, right: mapOffsetX + mapW, topOffset: 0 });
      const legendL = mapOffsetX + mapW + MAP_LEGEND_GAP;
      elements.push({ left: legendL, right: legendL + renderedLegendWidth, topOffset: legendAlongOffset });
    } else {
      // 'left': row-reverse - the legend (last JSX child) renders first
      // (flush at the block's own left edge) and the map follows it.
      const legendL = mapOffsetX;
      elements.push({ left: legendL, right: legendL + renderedLegendWidth, topOffset: legendAlongOffset });
      const mapL = legendL + renderedLegendWidth + MAP_LEGEND_GAP;
      elements.push({ left: mapL, right: mapL + mapW, topOffset: 0 });
    }
  } else if (legendPosition === 'top' && hasLegend) {
    elements.push({ left: blockL, right: blockR, topOffset: legendHeight + MAP_LEGEND_GAP });
    const legendL = mapOffsetX + legendAlongOffset;
    elements.push({ left: legendL, right: legendL + renderedAlong, topOffset: 0 });
  } else if (legendPosition === 'bottom' && hasLegend) {
    elements.push({ left: blockL, right: blockR, topOffset: 0 });
    const legendL = mapOffsetX + legendAlongOffset;
    elements.push({ left: legendL, right: legendL + renderedAlong, topOffset: mapH + MAP_LEGEND_GAP });
  } else {
    // No legend - the map is the block's only top-edge element (its span
    // equals the whole block's, since blockWidth reduces to just mapW/
    // mapW+besideExtra with no legend term).
    elements.push({ left: blockL, right: blockR, topOffset: 0 });
  }
  const upwardRoom = Math.min(...elements.map((el) => gapAbove(el.left, el.right) + el.topOffset));
  // Note: H and blockAvailableH (the SIZING budget above) are deliberately
  // NOT extended by upwardRoom - dragging the block up can never grow the
  // map or the legend, only reposition the already-solved sizes into
  // otherwise-empty space (see LayoutResult.mapOffsetYMin's doc comment).
  // Don't confuse this with `upwardShift` (computed near the top of this
  // function, from the raw stored override rather than this per-element
  // gapAbove/topOffset model) - that one DOES widen a budget, but only
  // maxMapScale's own separate ceiling budget, never H/blockAvailableH here.
  // The two figures answer different questions: this one (upwardRoom) bounds
  // how far the block may be DRAGGED; upwardShift bounds how much a manual
  // RESIZE's ceiling may grow once it has been.
  // `|| 0` normalizes a -0 result (when upwardRoom <= COLUMN_GAP_SAFETY) to
  // plain 0, since -0 and 0 are distinct under strict equality checks.
  const mapOffsetYMin = -Math.max(0, upwardRoom - COLUMN_GAP_SAFETY) || 0;
  const mapOffsetYMax = Math.max(0, blockAvailableH - blockHeight);
  const mapOffsetY = clamp(overrides.mapOffsetY ?? 0, mapOffsetYMin, mapOffsetYMax);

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
    edgeSpans,
    legendColumns,
    legendWidth,
    legendHeight,
    legendMinWidth,
    legendMaxWidthBound,
    legendMinHeight,
    legendMaxHeightBound,
    legendAlongExtent: legendAlongCap,
    legendAlongOffset,
    legendAlongOffsetMin,
    legendAlongOffsetMax,
    mapOffsetX,
    mapOffsetXMax,
    mapOffsetY,
    mapOffsetYMax,
    mapOffsetYMin,
  };
}
