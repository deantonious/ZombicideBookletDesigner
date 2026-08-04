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

// Precise (fractional) page WIDTH in CSS px, mirroring print.css's
// `.page[data-page-size]` cm dimensions (21cm / 23.09cm) at 96dpi exactly -
// PAGE_PX above rounds these to whole px, which is fine for the drag-clamp
// bounds it feeds (sub-px precision there is pointless), but MissionPage's
// CONTENT_WIDTH derivation needs the unrounded fraction: flooring an
// already-rounded page width would silently throw away up to ~1px of the
// conservative slack the ribbon-clearance math (see CONTENT_WIDTH's own
// comment) depends on. Only width is needed today (CONTENT_WIDTH is a
// horizontal budget) - add a height counterpart the same way if a future
// caller ever needs one.
const CM_TO_PX = 96 / 2.54;
export const PAGE_WIDTH_CM_PX: Record<PageSize, number> = {
  A4: 21 * CM_TO_PX,
  Zombicide: 23.09 * CM_TO_PX,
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
 * Resolves the actual rendered column count/grid once a manual width and/or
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
 * directly (`colsW`); the limit cap is applied last either way (`Math.max`/
 * `Math.min` against `auto.columns`), so it always wins over whatever the
 * override asks for - this, not row/column quantization, is what enforces
 * "never overrun past the map's edge" for a freely-sized legend.
 *
 * **A height override no longer influences the column count AT ALL - the
 * dropped `colsH`.** Before free (continuous) sizing existed, dragging a
 * side legend's height shorter had to force MORE columns (fewer rows) so
 * the content could still fit, which meant a height drag silently
 * re-columned the whole grid out from under the icons - exactly the "no
 * row or column constraint" behavior the user explicitly asked to remove.
 * Now the WIDTH/columns are entirely `wantWidth`'s (or the along-limit's)
 * decision, and a height override only ever changes how much blank space
 * (or, floored, how tall the box is forced) sits below the already-decided
 * grid - see the `Math.max(wantHeight ?? …, …)` floor below.
 *
 * **Width and height are now the RAW requested px, not grid-quantized**,
 * which is the actual "free sizing" fix - the old version derived
 * width/height purely from the resolved column/row count
 * (`columns * COLUMN_WIDTH + chrome`), so a drag could only ever land on
 * one of a handful of discrete column-width steps. Width is used verbatim
 * (`wantWidth ?? <auto formula>`) with no separate floor: the caller
 * (`solveMissionLayout`) already clamps `overrides.legendWidth` against
 * `legendMinWidth` before it ever reaches here, and `legendMinWidth` is
 * ALWAYS `>=` the width `columns` columns actually need (both are derived
 * from the exact same `alongLimit`/`legendAlongCap` figure via this same
 * column formula - see `legendMinWidth`'s own computation in
 * `solveMissionLayout`), so `wantWidth` can never be too narrow for the
 * columns it produced by the time it gets here. Height DOES need its own
 * floor here (`Math.max(wantHeight ?? contentHeight, contentHeight)`)
 * because there is no equivalent upstream guarantee for it - a side
 * legend's `legendMinHeight` is just one row's worth
 * (`Math.min(ITEM_ROW_HEIGHT, legendMaxHeightBound)`), entirely independent
 * of `entryCount`, so a small requested height could otherwise clip a
 * multi-row grid's content instead of merely rendering it with less blank
 * space below.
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
  if (isSide) {
    const colsW = wantWidth != null ? Math.max(1, Math.floor((wantWidth - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH)) : auto.columns;
    // A WIDTH OVERRIDE WINS OUTRIGHT over `auto.columns` - it is not clamped
    // up to it (side) or down to it (horizontal, below) any more. `auto.columns`
    // is the along-limit-derived count: the FEWEST columns whose rows still fit
    // within the map's own edge span. Clamping the user's request to it meant a
    // side legend could never be dragged back down to one column once the map
    // had shrunk, because a shorter map edge raises `auto.columns` - and the map
    // shrinks precisely BECAUSE the legend grew wider, so the bound tightened as
    // a direct consequence of the user's own drag and never loosened again.
    // Reproduced with a 5-entry right legend: dragging it to 304px wide dropped
    // mapScale 0.793 -> 0.515, which raised the one-column floor from 124px to
    // 202px, stranding the legend at 3 columns with no way back.
    //
    // Nothing is lost by yielding here: honoring a request for FEWER columns
    // makes the legend taller than the map's edge span, and the map growing back
    // to cover it is already fully handled upstream - `pinnedLegendBox` feeds the
    // real requested grid into the scale SCAN, and `legendFloorScale`/`sFloor`
    // (see below) floor `mapScale` at exactly `pinnedAlong / alongSpanNative`,
    // the scale whose scaled span equals the legend's own along-extent. The
    // "never overrun the map's edge" rule is therefore still enforced - by
    // growing the map to match, rather than by refusing the user's drag.
    const columns = wantWidth != null ? colsW : auto.columns;
    const rows = Math.ceil(entryCount / columns);
    const contentHeight = rows * ITEM_ROW_HEIGHT;
    return {
      columns,
      rows,
      width: wantWidth ?? columns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH,
      height: Math.max(wantHeight ?? contentHeight, contentHeight),
    };
  }
  const colsW = wantWidth != null ? Math.max(1, Math.floor((wantWidth - H_LEGEND_PADDING) / H_LEGEND_ITEM)) : auto.columns;
  // Same "a width override wins outright" rule as the side branch above - see
  // its comment for the bound-tightening trap this fixes. Safe here for one
  // extra reason on top of that one: a horizontal legend's width IS its along
  // axis, and `solveMissionLayout` has already clamped the request against
  // `legendMaxWidthBound` (= `legendAlongCap`) before it ever reaches this
  // function, so a colsW derived from it can never exceed the map's own edge
  // span in the first place - the `Math.min(auto.columns, ...)` this replaces
  // was only ever able to bite in the SHRINK direction, which is exactly the
  // direction the user asked to be freed.
  const columns = wantWidth != null ? colsW : auto.columns;
  const rows = Math.ceil(entryCount / columns);
  const contentHeight = rows * ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT;
  return {
    columns,
    rows,
    width: wantWidth ?? columns * H_LEGEND_ITEM + H_LEGEND_PADDING,
    height: Math.max(wantHeight ?? contentHeight, contentHeight),
  };
}

/**
 * A rectangular obstacle in the BLOCK's own coordinate space: `left`/`right`
 * are in the same space as `mapOffsetX` (`.mission-map-section`'s own
 * content-box left edge - see useColumnGaps.ts's `originOf`), `bottom` is in
 * the same space as `mapOffsetY` (0 = the block's natural top-of-flow
 * position, negative = dragged up). Obstacles extend infinitely UPWARD (no
 * `top` field) - the only thing that can ever stop the block is running
 * into an obstacle's underside while rising, never its "ceiling", since
 * nothing above the block exists in this model that the block could hit
 * from below.
 *
 * Replaces the old `gapAbove(left, right)` single-scalar-per-position
 * function, which conflated "how far can THIS element rise" with "how far
 * can the WHOLE BLOCK move sideways then rise" - see BlockFreeSpace's own
 * header comment for the bug that forced this split.
 */
export interface BlockObstacle {
  left: number;
  right: number;
  bottom: number;
}

/**
 * One element making up the block's own top profile (the map, the legend,
 * and - for a 'top' position - both share this array, see solveMissionLayout
 * below), with its span RELATIVE to the block's own left edge (`relLeft`/
 * `relRight`, so the same element description is valid at any candidate
 * `mapOffsetX` - callers add the candidate x themselves, see blockYMinAt)
 * and its own `topOffset` within the block (how far down from the block's
 * own top edge that element's own top edge sits - see the per-position
 * table in solveMissionLayout's element-building code).
 */
export interface BlockElement {
  relLeft: number;
  relRight: number;
  topOffset: number;
}

/**
 * The full 2D free-space description of the map(+legend) block's drag range
 * - what `resolveBlockOffset` clamps a requested (x, y) against, and what
 * `blockYMinAt` derives the "how high can it rise at THIS x" figure from.
 *
 * This REPLACES the old model where `mapOffsetX` was clamped only to
 * `[0, leftoverW]` - independent of `mapOffsetY` - while `mapOffsetY` was
 * separately clamped to `[mapOffsetYMin(x-independent), mapOffsetYMax]`.
 * That independence was the bug: a block dragged UP into an empty column (a
 * negative mapOffsetY, legal only because the column below it happened to
 * be empty) could then be slid sideways, at that same negative Y, straight
 * over the OTHER column's live text - mapOffsetX's clamp had no idea Y was
 * negative, and mapOffsetY's clamp had already been computed and baked in
 * before X ever changed. The fix has to make X and Y a single joint
 * resolution, not two independent scalar ranges - see resolveBlockOffset.
 *
 * `yFloor` is the most-negative y allowed even where the block's horizontal
 * span overlaps NO obstacle at all (dead center of the inter-column
 * gutter). The old `gapAbove` returned a bare `0` (no room at all) for that
 * case, which was backwards - clearing both columns entirely should mean
 * MORE room to rise, not none - but letting it mean "unlimited" would send
 * the block flying up over the page's own header/margin, which no obstacle
 * in this model represents. `yFloor` is the deliberate conservative cap that
 * replaces that accidental `0`: even in open space, the block still may not
 * rise past whichever column's own gap is roomiest, minus the same
 * COLUMN_GAP_SAFETY inset every obstacle-driven bound already uses.
 */
export interface BlockFreeSpace {
  obstacles: BlockObstacle[];
  elements: BlockElement[];
  xMin: number;
  xMax: number;
  yMax: number;
  yFloor: number;
}

/**
 * How high (least-negative-to-most-negative, i.e. the actual y MINIMUM) the
 * block may rise while sitting at horizontal offset `x`: start at the floor
 * (`free.yFloor`), then for every (obstacle, element) pair whose horizontal
 * ranges GENUINELY overlap at this x (touching edges do NOT count - EPS
 * guards against float-scan jitter making an exact-flush case flicker
 * between overlapping and not), raise the result to whatever keeps that
 * element's own top edge from crossing the obstacle's bottom edge
 * (`obstacle.bottom - element.topOffset`). `Math.min(0, ...)` never lets an
 * obstacle raise the bound ABOVE the block's natural rest position (a
 * positive result would mean "must start already lifted", which is never
 * true - resting at y=0 is always legal, see resolveBlockOffset's own
 * comment); `|| 0` normalizes a resulting `-0` to plain `0` (distinct under
 * strict equality, same normalization the old single-scalar version used).
 */
export function blockYMinAt(free: BlockFreeSpace, x: number): number {
  let result = free.yFloor;
  for (const obstacle of free.obstacles) {
    for (const el of free.elements) {
      const elLeft = x + el.relLeft;
      const elRight = x + el.relRight;
      const overlaps = elLeft < obstacle.right - EPS && elRight > obstacle.left + EPS;
      if (overlaps) {
        result = Math.max(result, obstacle.bottom - el.topOffset);
      }
    }
  }
  return Math.min(0, result) || 0;
}

/**
 * Joint 2D resolution of a requested (x, y) block offset - the "slide"
 * collision response that replaces two independent scalar clamps (see
 * BlockFreeSpace's own header comment for the bug that motivated this).
 * Horizontal intent (`x`) is honored first and in full (clamped only to the
 * block's own leftover width, `[xMin, xMax]` - it never yields to an
 * obstacle), and THEN the vertical position is resolved against whatever
 * room actually exists at that specific x - so a block dragged up under an
 * empty column and then slid sideways rides back DOWN along the newly
 * relevant column's text edge instead of being allowed to coast at its old,
 * no-longer-valid height. This is what makes the model correct without a
 * combinatorial "is this (x, y) pair legal" search.
 *
 * Why this can never deadlock (leave no legal y for a given x): every
 * obstacle in this model extends only upward (BlockObstacle has no `top`),
 * so moving the block DOWN is always legal, and - critically - y = 0 is
 * PROVABLY always legal too: every obstacle's `bottom` is <= 0 (an obstacle
 * describes room ABOVE the block's natural rest position, never below it)
 * and every element's `topOffset` is >= 0, so `obstacle.bottom -
 * element.topOffset` can never exceed 0, which is exactly the bound
 * blockYMinAt clamps its own result to. That guarantee is what keeps every
 * untouched/never-dragged mission (mapOffsetY absent, resolved as 0)
 * rendering identically to before this whole model existed.
 */
export function resolveBlockOffset(free: BlockFreeSpace, x: number, y: number): { x: number; y: number } {
  const cx = clamp(x, free.xMin, free.xMax);
  const cy = clamp(y, blockYMinAt(free, cx), free.yMax);
  return { x: cx, y: cy };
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
  /** Full page CSS px size (PAGE_PX[pageSize]) - used (together with
   * pageMargins below) to build the margin box a freely dragged diagram or
   * map(+legend) block is clamped inside, independent of the text-column
   * budget above. */
  pageWidth: number;
  pageHeight: number;
  /** The active campaign edition theme's own printable margin box
   * (EditionTheme.pageMargins, src/data/editionThemes.ts - matches
   * `.page main`'s CSS padding exactly via the --theme-page-margin-*
   * custom properties, ONE source of truth, not a second hand-copied
   * constant). This - NOT contentWidth/availableHeight, and NOT raw
   * pageWidth/pageHeight - is the sole constraint on a freely-placed
   * diagram or map(+legend) block (see solveMissionLayout's `marginBox`):
   * a free block may overlap the mission text/columns freely (that's the
   * whole point of dragging it free), but must never overlap the side
   * ribbon or the page's own physical margins. `right` is specifically the
   * ribbon's own clearance - see side-strip-ribbon.md. */
  pageMargins: { top: number; right: number; bottom: number; left: number };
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
   * (.mission-map-section's own content-box left edge) - so the BlockObstacle
   * built from these (see solveMissionLayout/BlockFreeSpace) can tell
   * whether a dragged block's horizontal range actually overlaps a column's
   * TEXT, not just its (padded) box. Deliberately NOT a single "split line":
   * a raw box-edge split is too coarse - the first 10px inside a column's
   * own box is padding, not text, so a block that overlaps a column's box by
   * less than its padding overlaps no content at all (see BlockObstacle's
   * own doc comment for the bug this fixes). Both null before first
   * measurement - modeled as an obstacle spanning the whole number line
   * (widening the OTHER edge to +-Infinity), conservatively guaranteeing an
   * overlap, same fail-safe stance the old single-split-line version took. */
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
  /** Lower clamp bound for the map resize grip. Always at least the plain
   * MIN_MAP_RENDER_SIZE floor (sMin - a postage-stamp map is never allowed
   * regardless of the legend) - but once the legend is PINNED (legendPinned
   * below), this rises further to whatever scale keeps the attached edge's
   * own span from re-clamping the pinned legend smaller than it was pinned
   * to (see `legendFloorScale`/`pinnedAlong` in solveMissionLayout - the new
   * "the map may never be dragged shorter than the legend" half of the
   * map/legend independence fix). ALL-OR-NOTHING against `maxMapScale`, NOT
   * a clamp: if the page genuinely has no room for a map big enough to
   * satisfy the floor, this field is exactly `sMin` (the floor is dropped
   * entirely), never something in between sMin and maxMapScale - clamping
   * it to maxMapScale instead would turn a lower bound into a forced
   * maximum, silently inflating an un-satisfiable pin into a huge,
   * unrequested map resize (see solveMissionLayout's own `sFloor` comment
   * for the regression this caused and why it was rejected). 0 legend /
   * un-pinned legend: identical to sMin, unchanged from before this field
   * existed. */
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
   * today's always-explicit behavior. Once the legend carries a WIDTH
   * override this ~12-15px over-estimate concern no longer applies AT ALL,
   * side legend or not: resolveLegendGrid's free-sizing rewrite returns the
   * exact dragged px for an overridden axis, not a column-count-quantized
   * estimate, so forcing it inline is exactly correct - see
   * resolveLegendGrid's own doc comment and legend-sizing.md. */
  legendWidth: number | undefined;
  /** Rendered height (solver-side only, never written to CSS) - always
   * populated when there's a legend, auto or overridden alike. Every
   * SIZING computation downstream (blockHeight, the BlockElement top-offset
   * table, etc.) reads this, not legendRenderHeight below - it exists
   * whether or not the legend has ever been manually resized. */
  legendHeight: number;
  /** Explicit inline height for .token-legend, or undefined to let content
   *  size it. Non-undefined only once the legend carries a size override -
   *  an auto legend keeps CSS-driven height exactly as before. */
  legendRenderHeight: number | undefined;
  /** The solved grid's own width in SOLVER units (resolveLegendGrid's
   * internal `grid.width`), always populated when there is a legend (0
   * otherwise) - deliberately NOT the same value as `legendWidth` above,
   * which is left `undefined` for an un-overridden SIDE legend on purpose
   * (see that field's own doc comment). Exists so MissionLayoutEditor's
   * map-resize handler can PIN the legend's current auto-sized grid by
   * writing this value back as `overrides.legendWidth` (only for a
   * top/bottom legend - a side legend pins by legendHeight alone, see
   * handleMapResizePointerDown) and have it round-trip exactly through
   * resolveLegendGrid on the next read - a DOM-measured width would instead
   * mis-quantize the column count. */
  legendGridWidth: number;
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
   * solveMissionLayout's two-pass search.
   *
   * This chain applies EQUALLY once the legend is pinned (legendPinned
   * below) - a pinned legend's bound is still resolvedLegendAlongLimit's
   * span -> full -> page escalation, exactly as if it were un-pinned. An
   * earlier version of this codebase let a pinned legend skip straight to
   * the page's own content budget (independent of mapScale or edge spans
   * entirely), on the theory that an explicit size override should be
   * free to overhang the map along its attached edge - that was a
   * deliberate, later-reverted design: the user's own report was "the
   * legend must always stay limited to the map edges," full stop, pinned
   * or not. See legendPinned's own doc comment and legend-layout-editor.md
   * for why `pinnedLegendBox` (a FIXED box, independent of mapScale) still
   * has to exist and still must NOT be replaced by this span-capped bound
   * inside the scale-scan itself - only the bound exposed here, computed
   * AFTER the scan at the final mapScale, uses the span cap; unifying the
   * two reintroduces the "legend flashes/shrinks infinitely while resizing
   * the map" feedback-loop bug this file's history is full of. */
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
   * empty mission-text-column space directly above it, AT THE BLOCK'S FINAL
   * RESOLVED mapOffsetX (see columnGapLeft/columnGapRight and
   * COLUMN_GAP_SAFETY). Purely a drag-range bound: never changes mapScale,
   * legendWidth, legendHeight, or legendColumns - moving the block up trades
   * unused text-column space for map real estate visually, but the sizes
   * already solved above never depend on where the block ends up sitting.
   * NOTE the one deliberate exception: dragging the block up (a negative
   * override here) DOES widen maxMapScale, the resize-grip's own CEILING
   * (see that field's doc comment and solveMissionLayout's `upwardShift`) -
   * "moving never changes the size" is still true, "moving never changes the
   * size ceiling" is not, and that is the intended fix, not a bug; do not
   * "correct" maxMapScale to ignore this again. Computed as `blockYMinAt(
   * blockFreeSpace, mapOffsetX)` - see BlockFreeSpace/blockYMinAt/
   * resolveBlockOffset's own doc comments for the full 2D model this is one
   * slice of (X held fixed at the block's own resolved position). Because
   * it's now genuinely a function of X (not the fixed-at-every-X scalar the
   * old whole-block-span model computed), a bound captured for one X can be
   * stale at another - MissionLayoutEditor's map-move handler resolves X and
   * Y jointly every frame via resolveBlockOffset for exactly this reason,
   * rather than reading this field as an X-independent constant. */
  mapOffsetYMin: number;
  /** True once the legend carries an explicit size override
   * (overrides.legendWidth/legendHeight, either one) - from that point on
   * the legend is a FIXED-size box that no longer tracks mapScale at all
   * (see legendPinned in solveMissionLayout): moving OR resizing the map
   * leaves the legend's own size and column count completely unchanged,
   * and the map's own scale ceiling (maxMapScale) is solved to always
   * leave room for this fixed footprint, never a footprint that would
   * itself shrink to make room. An un-pinned (fully auto) legend still
   * recolumns as mapScale changes, matching pre-existing behavior for any
   * mission that has never had its legend individually resized. */
  legendPinned: boolean;
  /** 'free' once overrides.mapPosition is set - the map(+legend) block has
   * left .mission-map-section's flow entirely, mirroring diagramPlacement
   * 'free' exactly. MissionPage renders it inside an absolutely-positioned
   * `.map-and-legend-free` wrapper (a sibling of `.mission-map-section`,
   * like `.tile-diagram-free`) instead of its usual spot, and does NOT
   * apply the flow's marginLeft/marginTop (mapOffsetX/mapOffsetY) inline
   * style there - `mapPosition` below fully owns the block's position
   * instead. mapOffsetX/mapOffsetY/mapOffsetXMax/mapOffsetYMax/
   * mapOffsetYMin/blockFreeSpace above are UNAFFECTED by this field's value
   * (still solved exactly as if the block were in flow, every render) - see
   * solveMissionLayout's `isFreeMap` comment for why they're deliberately
   * left alone rather than special-cased to zero: it's what keeps "the flow
   * case renders byte-identically when mapPosition is absent" trivially
   * true, and it's what a mission's stored layout falls back to instantly
   * if mapPosition is ever cleared (ResetLayoutButton, or hand-edited JSON).
   * 'flow' (today's only behavior) otherwise. */
  mapPlacement: 'flow' | 'free';
  /** Non-null iff mapPlacement === 'free' - overrides.mapPosition clamped
   * so the WHOLE block (blockWidth x blockHeight, solved above) stays
   * inside the page's own printable MARGIN BOX (LayoutInput.pageMargins,
   * see solveMissionLayout's `marginBox`) - mirrors diagramPosition's own
   * clamp exactly, just against the block's real size instead of the
   * diagram's. Deliberately NOT collision-checked against blockFreeSpace/
   * the mission text - a freely-placed block may overlap the columns
   * freely (see mapPlacement's own comment); the margin box (which also
   * keeps it clear of the side ribbon) is the only constraint. Page-
   * relative px. */
  mapPosition: { x: number; y: number } | null;
  /** The full obstacle/element model `mapOffsetX`/`mapOffsetY` were jointly
   * resolved against (see resolveBlockOffset) - exported so
   * MissionLayoutEditor's map-move handler can re-run the SAME joint
   * resolution live, every frame, against a candidate (x, y) instead of two
   * independently-stale scalar bounds (mapOffsetXMax and a single
   * X-independent mapOffsetYMin) that can't express "the Y bound depends on
   * where X currently is". */
  blockFreeSpace: BlockFreeSpace;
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
 * Map sizing is map-first ONLY while the legend is un-pinned (fully auto,
 * no size override yet): the solved mapScale never depends on
 * overrides.legendWidth in that case (see evaluate() below) - an auto
 * legend resize can only ever be clamped to fit around whatever the map
 * already claimed, never the other way around. That asymmetry is
 * deliberately DROPPED the moment the legend is pinned (see legendPinned
 * below): a pinned legend is a FIXED-size box (overrides.legendWidth/
 * legendHeight resolved once, independent of mapScale entirely), and the
 * map's own scale ceiling is solved to always leave room for that fixed
 * footprint - each of the map and the legend is then independently
 * resizable, and resizing OR moving one is bounded by the other's CURRENT
 * size, rather than the legend continuously re-shrinking to make room for
 * whatever the map claims. The one direction that never changes: a legend
 * resize still can never shrink the map - `evaluate()`'s pinned branch
 * only ever reserves room for the legend's fixed footprint, it never
 * feeds back into re-deriving what that footprint is from the map's size.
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
 *
 * AUTO-MODE-ONLY GEOMETRY: everything described above this paragraph - W/H
 * (contentWidth/availableHeight), the legend-pinning machinery, the whole
 * scale-scan, and the entire BlockFreeSpace/mapOffsetX/mapOffsetY/
 * blockYMinAt/resolveBlockOffset model - governs ONLY the in-FLOW case. The
 * map(+legend) block can also be dragged fully FREE of that model entirely
 * (`overrides.mapPosition`, mirroring the required-tiles diagram's own
 * `diagramPosition`) - once set, none of the above applies to the block's
 * POSITION any more (they're still computed, unchanged, so a mission that
 * clears mapPosition falls straight back into a valid flow layout with no
 * separate re-derivation step - see `isFreeMap`'s own comment further down
 * for why that's deliberate), and the block's position is instead governed
 * solely by the page's own printable MARGIN BOX (`marginBox`, sourced from
 * the active EditionTheme's `pageMargins` - see editionThemes.ts/side-strip-
 * ribbon.md) - a free block may overlap the mission text/columns freely,
 * but must stay clear of the side ribbon and the page's own physical
 * margins. The one thing free-ness DOES still affect is `maxMapScale` (the
 * resize grip's ceiling), which is solved against the margin box's own
 * width/height instead of W/H once free, so a freely-placed map can be
 * grown to use the whole page - see `isFreeMap`'s comment for the full
 * split.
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

  // --- Free placement (map+legend block dragged off the flow entirely) ----
  // Mirrors the required-tiles diagram's own free/flow split. `isFreeMap`
  // affects exactly two things below: the resize-grip ceiling (maxMapScale)
  // and the final mapPosition/mapPlacement fields returned at the bottom of
  // this function. EVERYTHING ELSE - H/W, the legend-pinning machinery just
  // below, the whole scale-scan, and (further down) the entire BlockFreeSpace
  // model (mapOffsetX/mapOffsetY/blockYMinAt/resolveBlockOffset) - is
  // auto/flow-mode-only machinery, computed EXACTLY as if the block were
  // still in flow whether or not it actually is. This is deliberate, not an
  // oversight: it's what keeps "the flow case renders byte-identically when
  // mapPosition is absent" trivially true (nothing above this comment or
  // below it, other than the two things named above, ever reads
  // overrides.mapPosition or isFreeMap), and it's what lets a mission fall
  // straight back to a valid, fully-solved flow layout the instant
  // mapPosition is cleared (ResetLayoutButton, or a hand-edited export) with
  // no separate "re-derive the flow position" step needed - it was never
  // stopped being derived. MissionPage is the one place that actually acts
  // on mapPlacement, by choosing which of the flow value (mapOffsetX/Y) or
  // the free value (mapPosition) to render from.
  const isFreeMap = overrides.mapPosition != null;
  // The page's own PRINTABLE MARGIN BOX (EditionTheme.pageMargins, sourced
  // per campaign edition - see editionThemes.ts/side-strip-ribbon.md - NOT
  // a hardcoded constant) - the sole constraint on a freely-placed diagram
  // or map(+legend) block. Deliberately NOT built from contentWidth (W) or
  // availableHeight (H): those measure the in-flow TEXT COLUMN budget, an
  // auto-mode-only concept a freely-placed block has already detached from
  // - a free block may overlap the mission text/columns freely (that's the
  // whole point of dragging it free), the margin box (which also keeps it
  // clear of the side ribbon on the right) is the only thing that still
  // bounds it.
  const marginBox = {
    left: input.pageMargins.left,
    top: input.pageMargins.top,
    right: pageWidth - input.pageMargins.right,
    bottom: pageHeight - input.pageMargins.bottom,
  };
  const marginBoxWidth = Math.max(0, marginBox.right - marginBox.left);
  const marginBoxHeight = Math.max(0, marginBox.bottom - marginBox.top);

  // PINNING (bug: "resizing/moving the map auto-resizes the legend"). Once
  // the caller has an explicit legend size override in play (written by
  // MissionLayoutEditor's legend resize grip directly, or captured by its
  // map-resize handler at the start of a gesture - see legendGridWidth's
  // own doc comment), the legend becomes a FIXED-size box: its footprint no
  // longer depends on mapScale AT ALL, computed once here from the page's
  // own along-axis budget (legendPageAlong) rather than the edge-flush span
  // x mapScale (legendAlongCap's usual formula). This is threaded into
  // `evaluate()` below so the scale-scan itself - and therefore
  // maxMapScale, the resize grip's own ceiling - always reserves room for
  // this FIXED footprint, never a footprint that would itself shrink to
  // make more room the way an auto legend does. Un-pinned (no override at
  // all) missions are entirely unaffected - `pinnedLegendBox` stays null
  // and every computation below falls through to the pre-existing
  // fitLegend-based auto sizing.
  // SCAN vs RENDER split (do not "unify" these back together): `pinnedLegendBox`
  // below is deliberately a FIXED box, resolved from the page's own along-axis
  // budget (legendPageAlong) and the override values ALONE, with no
  // dependence on mapScale or the edge-flush span whatsoever - this is what
  // `evaluate()` (a few lines down) feeds into the scale-SCAN in place of the
  // usual fitLegend call. The scan must never use a span-capped (and
  // therefore mapScale-dependent) box: that dependency is exactly the
  // cap -> legend size -> block size -> scan -> mapScale -> cap feedback loop
  // that used to make a pinned legend flash/shrink/re-column infinitely while
  // the map was being dragged or resized (the original bug report was
  // literally "the legend tries to automatically resize and starts flashing
  // and resizing and shrinking infinitely with the map" - see
  // legend-layout-editor.md). The span cap is instead re-applied ONLY as a
  // POST-SOLVE clamp, once, after the final mapScale is already known - see
  // `legendAlongCap` further down, which every pinned AND un-pinned legend's
  // `legendMinWidth`/`legendMaxWidthBound`/`legendMinHeight`/
  // `legendMaxHeightBound` derive from. Evaluated only once (not inside the
  // scan), that post-solve clamp closes no loop - it's a plain function of
  // the scan's own final output, never fed back into it. Accepted, deliberate
  // consequence: the scan may therefore reserve room for a marginally LARGER
  // legend (the fixed, un-capped pinnedLegendBox) than what finally renders
  // (the span-capped post-solve bound) - that's conservative and safe (the
  // map never ends up smaller than it needs to be); the reverse (scan
  // assumes a smaller legend than actually renders) would not be, and is
  // exactly the failure mode this split avoids.
  const legendPinned = hasLegend && (overrides.legendWidth != null || overrides.legendHeight != null);
  const legendPageAlong = legendIsSide ? H : W;
  // The pinned footprint is now simply the raw override value(s) themselves,
  // one axis at a time - free (continuous) sizing means there is no grid to
  // quantize into any more (see resolveLegendGrid's own rewrite for the
  // render-time counterpart of this same simplification; this used to call
  // resolveLegendGrid directly, which folded BOTH override values through
  // the column-count math even for an axis that had no override at all).
  //
  // The axis that carries NO override still needs a FILL value for the scan
  // - and it can't come from a plain, override-blind
  // `resolveLegendGrid(entryCount, legendPageAlong, isSide, null, null)`
  // call whenever the OTHER axis DOES carry an override. legendPageAlong is
  // a deliberately GENEROUS budget (the page's own full along-axis extent),
  // so an override-blind auto column count against it always picks the
  // FEWEST possible columns (often exactly 1) - correct for a genuinely
  // un-pinned legend (which uses the much smaller, span-derived
  // legendAlongCap everywhere else in this file, never legendPageAlong),
  // but WRONG here: a lone `legendHeight` override (the side-legend half of
  // handleMapResizePointerDown's `pinLegend`, MissionLayoutEditor.tsx - the
  // only override combination actually reachable in the app without also
  // setting legendWidth) would otherwise get its missing WIDTH filled from
  // a 1-column auto box while the pinned HEIGHT is whatever was requested -
  // two numbers that don't describe the same box (1 column of, say, 8
  // entries needs 8 rows/608px, not a requested 304px). That's the exact
  // "scan assumes a SMALLER legend than what actually renders" failure mode
  // the SCAN vs RENDER split's own history warns is unsafe (see
  // legend-layout-editor.md) - the RENDER path (resolveLegendGrid, much
  // further down, at the FINAL mapScale) would then floor the mismatched
  // height back up past whatever room the scan ever reserved, reopening the
  // exact "flashing/re-columning" bug class this whole pinning feature
  // exists to prevent. Reproduced live while building this feature: a
  // side-legend `legendHeight: 304` pin with no `legendWidth` inflated
  // mapScale from an expected ~0.475 all the way to 2.89 - the SAME
  // magnitude "1 -> 2.89" inflation legend-layout-editor.md's `sFloor`
  // history already documents for a DIFFERENT bug, reopened here for a new
  // reason.
  //
  // The fix: whichever axis IS known decides how many columns the grid
  // actually needs FIRST, and the missing axis is filled from THAT column
  // count, never from legendPageAlong's own unrelated minimum:
  // - WIDTH known: resolveLegendGrid already derives columns from a width
  //   correctly (`colsW`) regardless of legendPageAlong (colsW/auto.columns
  //   are combined with Math.max for a side legend, Math.min for a
  //   horizontal one - either way the WIDTH-driven figure wins over
  //   legendPageAlong's own generous-but-irrelevant one whenever a real,
  //   narrower width is what's actually known), so a plain fill call is
  //   safe as-is.
  // - HEIGHT known, WIDTH missing: resolveLegendGrid can no longer derive
  //   columns from height at all (colsH dropped, on purpose - see its own
  //   doc comment for why: a free-dragged height must not reflow columns
  //   under the pointer). Back-derive the column count the requested height
  //   alone implies instead, mirroring resolveLegendGrid's own now-dropped
  //   colsH formula - kept alive ONLY here, a SCAN-time reservation
  //   heuristic that itself never renders, not a reintroduction of the
  //   render-time "height drag reflows columns" bug dropping colsH fixed.
  function fillPinnedLegendBox(): LegendBox {
    if (entryCount === 0) return { columns: 0, rows: 0, width: 0, height: 0 };
    if (overrides.legendWidth != null) {
      // Pass the HEIGHT override through too, rather than `null`. It matters
      // for the AWAY axis of a horizontal legend specifically: resolveLegendGrid
      // floors the returned height at the resolved grid's own content
      // (`rows * ITEM_ROW_HEIGHT + chrome`), and that floor is exactly what the
      // scan has to reserve room for. Passing `null` here made this box report
      // only the auto height while the RENDER (same function, same arguments
      // plus the override) floored it up to the real content height - the scan
      // then sized the map against a legend far shorter than what actually
      // drew. Measured on a 5-entry `bottom` legend dragged to one column: the
      // scan reserved 110px, the render drew 410px, and the map stayed at
      // scale 0.998 for a block 1059px tall in a 760px budget - straight off
      // the bottom of the page. This is the "scan assumes a SMALLER legend
      // than what actually renders" direction this file's SCAN vs RENDER split
      // calls out as the unsafe one; the opposite (reserving slightly too
      // much) is the deliberate, safe bias.
      return resolveLegendGrid(entryCount, legendPageAlong, legendIsSide, overrides.legendWidth, overrides.legendHeight ?? null);
    }
    if (overrides.legendHeight != null) {
      const chromeHeight = legendIsSide ? 0 : LEGEND_CHROME_HEIGHT;
      const rowsAllowed = Math.max(1, Math.floor((overrides.legendHeight - chromeHeight) / ITEM_ROW_HEIGHT));
      const columns = Math.max(1, Math.ceil(entryCount / rowsAllowed));
      const rows = Math.ceil(entryCount / columns);
      return legendIsSide
        ? { columns, rows, width: columns * COLUMN_WIDTH + LEGEND_CHROME_WIDTH, height: rows * ITEM_ROW_HEIGHT }
        : {
            columns,
            rows,
            width: columns * H_LEGEND_ITEM + H_LEGEND_PADDING,
            height: rows * ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT,
          };
    }
    // Neither axis overridden - unreachable when legendPinned is true (the
    // condition that gates whether pinnedLegendBox below even uses this),
    // kept only so this function always returns a defined LegendBox.
    return resolveLegendGrid(entryCount, legendPageAlong, legendIsSide, null, null);
  }
  const filledLegendBox: LegendBox = fillPinnedLegendBox();
  // The ALONG axis's raw override (height for a side legend, width for a
  // horizontal one) is capped at `legendPageAlong` before it becomes part
  // of the fixed pinnedLegendBox the SCAN reserves room for - still a
  // plain, mapScale-INDEPENDENT constant (not span-derived, not
  // scale-derived - satisfies the same "fixed box" requirement
  // pinnedLegendBox always had), so this closes no feedback loop and adds
  // no new dependency the scan didn't already have. Without this, an
  // absurd/stale ALONG-axis override (hand-edited JSON, or a value left
  // over from a mission that has since lost most of its edge span) would
  // have the scan reserve however much room was literally requested - no
  // matter how much larger than the entire page that is - crushing mapScale
  // to MIN_MAP_RENDER_SIZE trying to satisfy it, EVEN THOUGH the render-side
  // clamp (legendAlongCap, computed after the scan) was always going to
  // clamp the along axis back down to something reasonable anyway. That's
  // the "1 -> 2.89" class of bug documented in legend-layout-editor.md,
  // reopened here for a new reason: reproduced live with a lone
  // legendHeight: 100000 override on a map whose attached span is only
  // 128px native, which crushed mapScale to 0.1875 (a 120x72 postage stamp)
  // for a value that was always going to render clamped to ~128px anyway.
  // The AWAY axis (width for a side legend, height for a horizontal one)
  // gets NO such cap, on purpose - "no size limitation growing away from
  // the map" is the user's own explicit ask for that axis, and the AWAY
  // axis was never self-limiting even in the pre-free-sizing code (a large
  // requested side-legend WIDTH always reconstructed almost verbatim
  // through the old column math too - only the ALONG axis was ever
  // implicitly bounded, via a mechanism this rewrite had to make explicit
  // once resolveLegendGrid's own colsH-based self-limiting went away).
  // Each axis is the LARGER of the raw override and what the resolved grid's
  // own content actually needs (`filledLegendBox`, which already carries the
  // identical floor `resolveLegendGrid` applies on the render side) - never the
  // raw override alone. Taking the override alone is what let the scan
  // under-reserve: the render floors a too-small requested height up to its
  // content, so a box the scan believed was 110px tall drew at 410px and ran
  // off the page (see fillPinnedLegendBox's own comment for the measured case).
  // Reserving slightly MORE than what renders is the safe direction and is
  // already this file's deliberate bias; reserving less never is.
  const pinnedW = Math.max(filledLegendBox.width, overrides.legendWidth ?? 0);
  const pinnedH = Math.max(filledLegendBox.height, overrides.legendHeight ?? 0);
  const pinnedLegendBox: LegendBox | null = legendPinned
    ? {
        columns: filledLegendBox.columns,
        rows: filledLegendBox.rows,
        // ALONG axis (height for a side legend, width for a horizontal one)
        // additionally capped at the page's own budget - see the comment above
        // for why an absurd/stale along override must not crush mapScale. The
        // AWAY axis is deliberately uncapped ("no size limitation growing away
        // from the map").
        width: legendIsSide ? pinnedW : Math.min(pinnedW, legendPageAlong),
        height: legendIsSide ? Math.min(pinnedH, legendPageAlong) : pinnedH,
      }
    : null;

  // MAP-SIDE OF THE INVARIANT (new: "the map may never be dragged shorter
  // than the legend on that axis"). `pinnedAlong` is the along-axis extent a
  // PINNED legend occupies - fixed and mapScale-INDEPENDENT by construction
  // (it's the exact same box the scale-scan above already reserves room
  // for), so dividing it by the map's own NATIVE along-axis span gives the
  // scale at which the attached edge's SCALED span would exactly equal that
  // extent. Below that scale, legendAlongCap (further down, computed from the
  // SCALED span) would re-clamp the pinned legend smaller than what it was
  // pinned to - which is exactly the "legend visibly reflows while you're
  // resizing the map" bug this floor exists to stop. `legendAlongCap`'s own
  // candidate-search walks its candidates in ASCENDING order and always
  // returns >= its first (smallest) candidate, spanAlong - so
  // `mapScale >= legendFloorScale` is PROVABLY sufficient to guarantee
  // `legendAlongCap >= pinnedAlong` (see this file's own history/
  // legend-layout-editor.md for the full proof); no new feedback loop is
  // introduced because pinnedAlong never depends on mapScale to begin with.
  // 0 for an un-pinned legend (pinnedLegendBox null) - the floor is then a
  // guaranteed no-op below (legendFloorScale 0 never raises sFloor above
  // sMin/whatever maxMapScale already allows).
  const pinnedAlong = pinnedLegendBox ? (legendIsSide ? pinnedLegendBox.height : pinnedLegendBox.width) : 0;
  const legendFloorScale = pinnedAlong > 0 ? pinnedAlong / alongSpanNative : 0;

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
  // can also be re-run against a WIDENED budget (H + upwardShift, or -
  // AUTO-MODE-ONLY GEOMETRY GUARD: H/W themselves are never widened, only
  // this parameter defaults away from them - marginBoxHeight/marginBoxWidth
  // when the block is freely placed, see isFreeMap) to compute an extended
  // manual-resize ceiling further down, without a second, parallel fitting
  // routine that could drift from this one. `widthBudget` is the exact same
  // idea on the horizontal axis - it defaults to W (every pre-existing call
  // site) and is ONLY ever passed as something else for that same free-
  // placement ceiling (marginBoxWidth), never for the ordinary auto-fit scan
  // or the two-pass page-escalation search above, both of which always want
  // the real in-flow content-width budget.
  function evaluate(
    s: number,
    placement: DiagramPlacement,
    allowPageEscalation: boolean,
    budget: number = H,
    widthBudget: number = W,
  ): { width: number; height: number } {
    const mapW = nativeW * s;
    const mapH = nativeH * s;
    const besideExtra = placement === 'beside' ? MAP_LEGEND_GAP + diagW : 0;

    let width = mapW + besideExtra;
    let height = mapH;

    if (hasLegend) {
      if (legendIsSide) {
        const awayRoom = widthBudget - mapW - MAP_LEGEND_GAP - besideExtra;
        const legend = legendPinned
          ? pinnedLegendBox!
          : fitLegend(entryCount, alongSpanNative * s, nativeH * s, budget, awayRoom, true, allowPageEscalation).box;
        width = mapW + MAP_LEGEND_GAP + legend.width + besideExtra;
        height = Math.max(mapH, legend.height);
      } else {
        const awayRoom = budget - mapH - MAP_LEGEND_GAP - (placement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
        const legend = legendPinned
          ? pinnedLegendBox!
          : fitLegend(entryCount, alongSpanNative * s, nativeW * s, widthBudget, awayRoom, false, allowPageEscalation).box;
        width = mapW + besideExtra;
        height = mapH + MAP_LEGEND_GAP + legend.height;
      }
    }

    if (placement === 'above') {
      height += MAP_LEGEND_GAP + diagH;
    }

    return { width, height };
  }

  function fitsAt(
    s: number,
    placement: DiagramPlacement,
    allowPageEscalation: boolean,
    budget: number = H,
    widthBudget: number = W,
  ): boolean {
    if (placement === 'inline' && !inlineValid(s)) return false;
    const { width, height } = evaluate(s, placement, allowPageEscalation, budget, widthBudget);
    return width <= widthBudget + EPS && height <= budget + EPS;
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
  function bestScaleFor(
    placement: DiagramPlacement,
    allowPageEscalation: boolean,
    budget: number = H,
    widthBudget: number = W,
  ): number {
    // scanMax mirrors sMax's own formula but against `budget`/`widthBudget`
    // instead of the fixed H/W - reuses the precomputed sMax for the
    // (overwhelmingly common) unwidened case rather than recomputing an
    // identical value. A widened budget also has to widen the scan's own
    // starting point, not just the fitsAt check below it - without this the
    // scan would still cap out at the un-widened sMax and never reach a
    // scale the wider budget allows.
    const scanMax = budget === H && widthBudget === W ? sMax : Math.min(widthBudget / nativeW, budget / nativeH);
    if (scanMax <= sMin) return sMin; // page already overfull - nothing to search
    const STEPS = 100;
    for (let i = 0; i <= STEPS; i++) {
      const s = scanMax - ((scanMax - sMin) * i) / STEPS;
      if (fitsAt(s, placement, allowPageEscalation, budget, widthBudget)) return s;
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

  // The MANUAL-resize ceiling - re-solved against a WIDENED budget in either
  // of two mutually-exclusive cases, reusing bestScaleFor rather than a
  // second fitting routine: (1) `isFreeMap` - the block has been dragged
  // free of the flow entirely, so the ceiling is solved against the page's
  // own printable MARGIN BOX (marginBoxHeight/marginBoxWidth - see
  // isFreeMap's own comment above; a freely-placed map may be grown to use
  // the whole page, not just .mission-map-section's own budget), or (2)
  // `upwardShift > 0` - the block is still in flow but has been dragged up
  // into empty column-gap space. isFreeMap takes priority: once free, the
  // block's position is governed entirely by the margin box, so a stale
  // upwardShift (leftover mapOffsetY from before the block went free) must
  // not also apply - see solveMissionLayout's auto-mode-only geometry note.
  // Both cases pass the SAME `usedPageEscalation` flag the winning auto pass
  // used so every ceiling stays consistent with the legend's own tier
  // decision. Equals autoCeiling in neither case (the overwhelming majority
  // of missions - never freed, never dragged up) - a pure no-op then. This
  // is the exported LayoutResult.maxMapScale AND what a mapScale override
  // clamps against - it is NOT what the auto (no-override) mapScale uses.
  let maxMapScale = isFreeMap
    ? bestScaleFor(chosen, usedPageEscalation, marginBoxHeight, marginBoxWidth)
    : upwardShift > 0
      ? bestScaleFor(chosen, usedPageEscalation, H + upwardShift)
      : autoCeiling;
  // The legend-driven floor (see pinnedAlong/legendFloorScale above): the map
  // may not be resized (manually OR via the auto/no-override path) below the
  // scale at which the attached edge's own span would shrink the pinned
  // legend smaller than it was pinned to - UNLESS the page genuinely cannot
  // hold a map that big, in which case the floor is dropped ENTIRELY rather
  // than clamped down to maxMapScale.
  //
  // ALL-OR-NOTHING, NOT a clamp-to-ceiling valve - this is the one subtlety
  // in this fix that's easy to get backwards, and an earlier version of this
  // very function got it wrong: `Math.min(legendFloorScale, maxMapScale)`
  // looks like a safety valve, but when `legendFloorScale > maxMapScale` it
  // makes `sFloor` EQUAL to `maxMapScale`, and clamp()'s lower and upper
  // bounds then coincide - so `mapScale` gets FORCED to exactly `maxMapScale`
  // regardless of what was requested, turning a lower bound into a forced
  // MAXIMUM. Reproduced live: a legend pinned to a size its tiny attached
  // span could never satisfy even at the page's own ceiling took an
  // explicitly-requested `mapScale: 1` and inflated it all the way to 2.89 -
  // a huge, unrequested map size change, and the squeezed-away-room side
  // effect of that inflation ALSO defeated the legend's own span cap via the
  // pre-existing tier-2 escalation (resolvedLegendAlongLimit), producing a
  // legend that overshot its span anyway. Strictly worse than both
  // alternatives: the map moved when nothing asked it to, and the legend
  // still didn't stay within its span. The fix: when `legendFloorScale`
  // exceeds `maxMapScale`, drop the floor entirely (fall back to plain
  // `sMin`) rather than clamping it - `mapScale` then resolves exactly as it
  // did before this whole feature existed (the requested/auto scale, honored
  // verbatim), and `legendAlongCap` re-clamps the pinned legend post-solve
  // exactly as it always has. The page staying physically valid still
  // outranks the pin, same stance `handleLegendCornerResizePointerDown`'s own
  // doc comment already takes for the mirror-image (legend-resizes-the-map)
  // case - it just means "don't touch the map" here, not "push it to the
  // ceiling."
  //
  // Provably a no-op for every un-pinned mission (legendFloorScale 0 is
  // never > maxMapScale, so sFloor === sMin always), so this only ever
  // changes behavior once a legend has actually been pinned.
  let sFloor = legendFloorScale <= maxMapScale ? Math.max(sMin, legendFloorScale) : sMin;
  let mapScale = clamp(overrides.mapScale ?? autoCeiling, sFloor, maxMapScale);

  // A manual shrink can invalidate an 'inline' placement that used to fit -
  // fall back the same way the auto-placement search would have. Both
  // ceilings need re-solving here too, for the exact same reason as above -
  // forgetting the extended one would silently re-clamp a manual resize back
  // down to the smaller, un-widened ceiling after an inline->beside/above
  // fallback, even though the block is still dragged up (or free).
  if (chosen === 'inline' && !inlineValid(mapScale)) {
    chosen = candidates.includes('beside') ? 'beside' : 'above';
    const fallbackAutoCeiling = bestScaleFor(chosen, usedPageEscalation);
    maxMapScale = isFreeMap
      ? bestScaleFor(chosen, usedPageEscalation, marginBoxHeight, marginBoxWidth)
      : upwardShift > 0
        ? bestScaleFor(chosen, usedPageEscalation, H + upwardShift)
        : fallbackAutoCeiling;
    // EASY TO MISS: `sFloor` has to be re-derived against THIS branch's own
    // (re-solved) `maxMapScale` too, exactly like the ceiling itself just
    // above - otherwise a pinned legend would silently lose its floor the
    // moment an inline diagram gets kicked out to 'beside'/'above' mid-resize.
    // Same all-or-nothing rule as above, not a clamp-to-ceiling one - see
    // that block's own comment for why.
    sFloor = legendFloorScale <= maxMapScale ? Math.max(sMin, legendFloorScale) : sMin;
    mapScale = clamp(overrides.mapScale ?? fallbackAutoCeiling, sFloor, maxMapScale);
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
  //
  // A PINNED legend does NOT skip any of that (a past version of this file
  // let it jump straight to legendPageAlong here, unconditionally - i.e.
  // legitimately overhang the map along its attached edge once pinned. That
  // was a deliberate design that was itself later reverted: the user's own
  // report was "legend movement and sizing should always be limited to the
  // map edges," pinned or not, so a pinned legend's along-axis cap goes
  // through the exact same resolvedLegendAlongLimit span -> full -> page
  // escalation chain as an un-pinned one - see LayoutResult.legendMaxWidthBound's
  // own doc comment for the fuller history). This is SAFE to compute here,
  // post-solve at the final mapScale, precisely because it's a POST-SOLVE
  // clamp, not something the scale-scan itself depends on - see the
  // SCAN vs RENDER comment above pinnedLegendBox for why the scan must keep
  // using the fixed, span-independent pinnedLegendBox instead of this value:
  // computing THIS along-axis cap here, after mapScale is already fixed,
  // creates no feedback loop (mapScale doesn't change again below), while
  // feeding it into the scan would recreate exactly the "flashing/shrinking
  // infinitely" bug this file's pinning machinery exists to prevent.
  const legendAwayRoom = legendIsSide
    ? W - mapW - MAP_LEGEND_GAP - besideExtra
    : H - mapH - MAP_LEGEND_GAP - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);
  const legendFullAlong = legendIsSide ? mapH : mapW;
  const legendAlongCap = hasLegend
    ? resolvedLegendAlongLimit(entryCount, spanLen, legendFullAlong, legendPageAlong, legendAwayRoom, legendIsSide, usedPageEscalation)
    : spanLen;

  // Free-placement counterpart of legendAwayRoom, feeding ONLY the legend's
  // own away-axis MAX bound below (legendMaxWidthBound for a side legend,
  // legendMaxHeightBound for a horizontal one) - deliberately NOT fed into
  // legendAlongCap/resolvedLegendAlongLimit just above (that stays on plain
  // W/H, unchanged, exactly like every other along-axis escalation decision
  // in this file) and NOT into evaluate()/fitsAt (the scan already has its
  // own budget/widthBudget parameters for this - see isFreeMap's own header
  // comment). "No size limitation growing away from the map" was the user's
  // own ask, bounded only by the page's printable margin - once the block is
  // free (isFreeMap), that's marginBoxWidth/marginBoxHeight (the exact same
  // room maxMapScale itself already grows into once free), not the in-flow
  // text-column budget the legend has already detached from. In flow this is
  // a byte-identical no-op: awayBudgetW/H equal W/H exactly, so
  // legendAwayBoundRoom equals legendAwayRoom.
  const awayBudgetW = isFreeMap ? marginBoxWidth : W;
  const awayBudgetH = isFreeMap ? marginBoxHeight : H;
  const legendAwayBoundRoom = legendIsSide
    ? awayBudgetW - mapW - MAP_LEGEND_GAP - besideExtra
    : awayBudgetH - mapH - MAP_LEGEND_GAP - (finalPlacement === 'above' ? diagH + MAP_LEGEND_GAP : 0);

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
      // `requiredWidth` (the width the along-cap-derived column count needs)
      // still contributes to the MAX bound - a legend is always allowed to be
      // at least as wide as its own auto grid - but it is deliberately NOT the
      // FLOOR any more. THE WIDTH FLOOR IS ONE ITEM COLUMN, FULL STOP.
      //
      // The bug this fixes, reported as "once the legend is resized it clips to
      // the corner and does not allow to shrink it to 1 item column or row":
      // `requiredWidth` is derived from `legendAlongCap`, which is derived from
      // the map's CURRENT scaled edge span - and the map shrinks precisely
      // BECAUSE the legend was dragged wider. So the floor rose as a direct
      // consequence of the user's own drag and never came back down, stranding
      // the legend at a column count it could not retreat from. Measured on a
      // 5-entry `right` legend: dragging to 304px wide took mapScale 0.793 ->
      // 0.515, which took the floor 124 -> 202, permanently blocking the way
      // back to one column. The mirror case on a `bottom` legend was worse
      // still - its `requiredWidth` came from the VERTICAL room left below an
      // auto-sized map, which is only ever ~one row tall, pinning the floor at
      // all-entries-in-one-row (410px for 5 entries) so the legend could not be
      // narrowed by even a single pixel at any point in its range.
      //
      // A floor may only ever be a fact about the legend's own content (one
      // column is the least that can render), never a fact about how much room
      // the map is currently occupying - the map yields instead, exactly as
      // `resolveLegendGrid`'s own "a width override wins outright" comment
      // describes.
      const rowsAllowed = Math.max(1, Math.floor(legendAlongCap / ITEM_ROW_HEIGHT));
      const requiredWidth = Math.ceil(entryCount / rowsAllowed) * COLUMN_WIDTH + LEGEND_CHROME_WIDTH;
      legendMaxWidthBound = Math.max(MIN_SIDE_LEGEND_WIDTH, requiredWidth, legendAwayBoundRoom);
      legendMinWidth = Math.min(MIN_SIDE_LEGEND_WIDTH, legendMaxWidthBound);
    } else {
      legendMaxWidthBound = legendAlongCap;
      // One item column, for the same reason as the side branch above - see
      // its comment for the "floor rises because the map took the room"
      // trap, whose bottom/top-legend form was the flagrant one.
      legendMinWidth = Math.min(MIN_H_LEGEND_WIDTH, legendMaxWidthBound);
      const oneRow = ITEM_ROW_HEIGHT + LEGEND_CHROME_HEIGHT;
      legendMaxHeightBound = Math.max(oneRow, legendAwayBoundRoom);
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
  // The TokenLegendBox-facing counterpart of legendWidth, for the axis
  // legendWidth doesn't already cover: undefined for an un-overridden
  // legend (CSS content sizing, exactly as before this field existed),
  // exactly the height override's resolved value (already free/continuous,
  // never grid-quantized - see resolveLegendGrid) once one is in play. Set
  // the SAME way for both orientations (unlike legendWidth's isSide branch)
  // because height is always a "sized or not" question, never
  // always-explicit the way a horizontal legend's width already is.
  const legendRenderHeight: number | undefined = !hasLegend ? undefined : wantH != null ? grid.height : undefined;

  // How far the legend can slide along the map's edge it's attached to
  // (MissionLayoutEditor's legend move handle) - measured from the
  // attached span's own start (spanStart), not the map's bounding-box
  // origin (see legendAlongOffset's doc comment on LayoutResult). Built from
  // the RAW edge-flush span (spanLen), NOT legendAlongCap - a REVERSAL of
  // this field's earlier behavior. legendAlongCap can legitimately exceed
  // spanLen once the escalation chain reaches tier 2/3 (the map's own full
  // extent, or the page's own budget - see fitLegend's doc comment), and
  // using it here let the legend slide past the far end of the tiles it's
  // actually attached to - the legend would visibly detach from the map's
  // own silhouette while still reporting itself as "within bounds". The
  // slide range must stay tied to the tiles themselves, not to whatever
  // limit the legend's SIZE happened to escalate to.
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
  const legendAlongOffsetMax = hasLegend ? Math.max(spanStart, spanStart + spanLen - clampAlong) : 0;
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
    // .map-and-legend uses align-items: flex-start (print.css), so the row's
    // real rendered height is whichever of the two is taller, not the map's
    // alone - matters more now that a PINNED legend can hold a fixed height
    // that no longer shrinks alongside the map (see evaluate()'s own use of
    // pinnedLegendBox above, which already sizes height this same way for
    // the scale-scan itself).
    blockHeight = hasLegend ? Math.max(mapH, legendHeight) : mapH;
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
  const mapOffsetXMax = leftoverW;
  const mapOffsetYMax = Math.max(0, blockAvailableH - blockHeight);

  // --- 2D free-space model (BlockObstacle/BlockElement/BlockFreeSpace) ----
  // Obstacles: one per text column that's been measured, plus (for 'above'
  // placement only) the required-tiles diagram. All in the SAME coordinate
  // space as mapOffsetX (.mission-map-section's own content-box left edge -
  // see useColumnGaps.ts's originOf) / mapOffsetY (0 = natural top-of-flow).
  //
  // Tests against each column's real TEXT edge (columnTextRightOfLeft/
  // columnTextLeftOfRight), not the raw column BOX edge a plain 50/50 split
  // line would give: `.page .column` has 10px of padding (see print.css), so
  // the first 10px inside a column's own box holds no text at all. A block
  // that overlaps a column's box by less than that padding overlaps no
  // content - treating that as a collision with the column was a knife-edge
  // bug (a real block sitting 377..692 against a column split at 382
  // overlapped the left column's BOX by only 5px, well within its 10px
  // padding, yet was charged the left column's tiny gap instead of the
  // empty right column's) that cost the whole upward drag. A null
  // columnTextRightOfLeft/columnTextLeftOfRight (pre-measurement)
  // conservatively means "the block overlaps this column" - modeled here by
  // widening the obstacle's OTHER edge to +-Infinity so it spans the whole
  // number line, guaranteeing an overlap against any element. A null
  // columnGapLeft/columnGapRight counts as 0 (no room at all on that side).
  const leftColumnObstacle: BlockObstacle = {
    left: -Infinity,
    right: columnTextRightOfLeft ?? Infinity,
    bottom: Math.min(0, -((columnGapLeft ?? 0) - COLUMN_GAP_SAFETY)),
  };
  const rightColumnObstacle: BlockObstacle = {
    left: columnTextLeftOfRight ?? -Infinity,
    right: Infinity,
    bottom: Math.min(0, -((columnGapRight ?? 0) - COLUMN_GAP_SAFETY)),
  };
  const obstacles: BlockObstacle[] = [leftColumnObstacle, rightColumnObstacle];
  if (finalPlacement === 'above') {
    // The required-tiles diagram (.tile-diagram, print.css) is a SIBLING of
    // .map-and-legend inside .mission-map-section, not a child of the block
    // itself - it's centered via `margin: 10px auto` within the SAME
    // content-box width (W) this whole function sizes against, and does NOT
    // move when the block is dragged up (mapOffsetY is a marginTop on
    // .map-and-legend alone). Its horizontal span is therefore EXACT and
    // independent of mapOffsetX/blockWidth: (W - diagW) / 2 .. + diagW,
    // where diagW is the diagram's fixed NATIVE width (diagramCols *
    // TILE_DIAGRAM_CHIP_PX - see evaluate()'s own use of it above, never
    // scaled by mapScale), so this span doesn't shift as the map resizes
    // either. `bottom: -MAP_LEGEND_GAP` (no COLUMN_GAP_SAFETY inset, unlike
    // the column obstacles - this is a fixed page element, not a
    // stale-frame-behind DOM measurement) matches the block's own 10px
    // marginTop meeting the diagram's own 10px marginBottom: dragging the
    // block up by more than MAP_LEGEND_GAP while it overlaps the diagram's
    // span would slide it under the diagram, which never happened before
    // because the block previously had no way to know the diagram was
    // there at all.
    obstacles.push({ left: (W - diagW) / 2, right: (W - diagW) / 2 + diagW, bottom: -MAP_LEGEND_GAP });
  }

  // Elements: the block's own top profile, up to two of them (the map
  // always, the legend when present), each with a span RELATIVE to the
  // block's own left edge (independent of mapOffsetX - a caller adds the
  // candidate x itself, see blockYMinAt) and a TOP OFFSET within the block
  // (how far down from the block's own top edge that element's own top edge
  // sits). Dragging the block up by T only pulls a given element into the
  // columns' genuinely-empty space once T exceeds that element's own top
  // offset.
  //
  // History: this replaced an earlier version that used only the WHOLE
  // block's horizontal span for every position, which broke down for
  // 'top' - 'top' stacks the legend ABOVE the map (column-reverse), and
  // the legend is very often narrower than the map beneath it, so a
  // legend sitting entirely under a short, near-empty column still got
  // stuck with whatever tiny gap the wider map below it had under a long,
  // busy column, even though only the legend itself intrudes into the
  // columns' area for the first stretch of upward travel. That was first
  // fixed with a 'top'-only two-tier special case, then generalized to every
  // position via per-element topOffset (this array).
  //
  // A side ('left'/'right') legend's "along" axis - the one
  // legendAlongOffset slides it on - is VERTICAL, so for those two
  // positions legendAlongOffset directly IS the legend's own top-within-
  // block offset, not a horizontal position (see TokenLegendBox.tsx's
  // marginTop, used for side legends, vs. marginLeft, used for top/bottom
  // ones, for the same alongOffset prop).
  //
  // Horizontal spans are now EXACT for every position, not just
  // 'left'/'right': .map-and-legend uses align-items: flex-start (print.css)
  // for every pos-* variant, so the map and legend are always flush at the
  // block's own cross-axis start, and their individual spans are exactly
  // what blockWidth itself is already built from. 'top'/'bottom' used to
  // reuse the WHOLE block's span (blockL/blockR) for the map element as a
  // conservative fallback - that's what let bug (i) happen (see
  // BlockFreeSpace's own header comment): a block dragged up under an empty
  // right column, whose "room" was computed against the whole block's span
  // rather than the map's own narrower one, could then be slid left over
  // the left column's live text with mapOffsetX's old X-independent clamp
  // never noticing. The exact map span here is `mapW + besideExtra`, NOT
  // `blockWidth` - the two only differ when the legend renders wider than
  // the map (blockWidth = max of the two), which is exactly the case the
  // whole-block fallback got wrong.
  const elements: BlockElement[] = [];
  if (legendIsSide && hasLegend) {
    const renderedLegendWidth = legendWidth ?? grid.width;
    if (legendPosition === 'right') {
      elements.push({ relLeft: 0, relRight: mapW, topOffset: 0 });
      elements.push({
        relLeft: mapW + MAP_LEGEND_GAP,
        relRight: mapW + MAP_LEGEND_GAP + renderedLegendWidth,
        topOffset: legendAlongOffset,
      });
    } else {
      // 'left': row-reverse - the legend (last JSX child) renders first
      // (flush at the block's own left edge) and the map follows it.
      elements.push({ relLeft: 0, relRight: renderedLegendWidth, topOffset: legendAlongOffset });
      elements.push({
        relLeft: renderedLegendWidth + MAP_LEGEND_GAP,
        relRight: renderedLegendWidth + MAP_LEGEND_GAP + mapW,
        topOffset: 0,
      });
    }
  } else if (legendPosition === 'top' && hasLegend) {
    elements.push({ relLeft: legendAlongOffset, relRight: legendAlongOffset + renderedAlong, topOffset: 0 });
    elements.push({ relLeft: 0, relRight: mapW + besideExtra, topOffset: legendHeight + MAP_LEGEND_GAP });
  } else if (legendPosition === 'bottom' && hasLegend) {
    elements.push({ relLeft: 0, relRight: mapW + besideExtra, topOffset: 0 });
    elements.push({ relLeft: legendAlongOffset, relRight: legendAlongOffset + renderedAlong, topOffset: mapH + MAP_LEGEND_GAP });
  } else {
    // No legend - the map is the block's only top-edge element (its span
    // equals the whole block's, since blockWidth reduces to just mapW/
    // mapW+besideExtra with no legend term).
    elements.push({ relLeft: 0, relRight: blockWidth, topOffset: 0 });
  }

  // Note: H and blockAvailableH (the SIZING budget above) are deliberately
  // NOT extended by any of this - dragging the block up can never grow the
  // map or the legend, only reposition the already-solved sizes into
  // otherwise-empty space (see LayoutResult.mapOffsetYMin's doc comment).
  // Don't confuse this with `upwardShift` (computed near the top of this
  // function, from the raw stored override rather than this obstacle/
  // element model) - that one DOES widen a budget, but only maxMapScale's
  // own separate ceiling budget, never H/blockAvailableH here. The two
  // figures answer different questions: this model bounds how far the block
  // may be DRAGGED; upwardShift bounds how much a manual RESIZE's ceiling
  // may grow once it has been.
  const blockFreeSpace: BlockFreeSpace = {
    obstacles,
    elements,
    xMin: 0,
    xMax: leftoverW,
    yMax: mapOffsetYMax,
    // Even in the inter-column gutter (overlapping NEITHER column's text),
    // the block must never rise past whichever column's own gap is
    // roomiest, minus the same safety inset every obstacle-driven bound
    // uses - this is the deliberate conservative cap that replaces the old
    // gapAbove's accidental "0 room when overlapping neither column" (bug
    // ii): clearing both columns should mean MORE room, not none, but
    // unbounded "more" would send the block flying up over the page's own
    // header, which no obstacle here represents.
    yFloor: Math.min(0, -(Math.max(columnGapLeft ?? 0, columnGapRight ?? 0) - COLUMN_GAP_SAFETY)),
  };

  // X and Y are resolved JOINTLY now (resolveBlockOffset), not as two
  // independent scalar clamps - see BlockFreeSpace/resolveBlockOffset's own
  // doc comments for the bug this fixes (a block dragged up under an empty
  // column could previously be slid sideways, at that same negative Y,
  // straight over the OTHER column's live text, because mapOffsetX's old
  // clamp had no dependence on Y at all).
  const resolvedOffset = resolveBlockOffset(blockFreeSpace, overrides.mapOffsetX ?? leftoverW / 2, overrides.mapOffsetY ?? 0);
  const mapOffsetX = resolvedOffset.x;
  const mapOffsetY = resolvedOffset.y;
  // The exported bound is a snapshot AT the block's own final resolved X -
  // see this field's own doc comment on LayoutResult for why a caller that
  // needs the bound at some OTHER candidate X (mid-drag) must call
  // blockYMinAt/resolveBlockOffset itself rather than treating this as an
  // X-independent constant.
  const mapOffsetYMin = blockYMinAt(blockFreeSpace, mapOffsetX);

  // Both free-drag positions below (diagram, map+legend) clamp into the
  // SAME page MARGIN BOX (marginBox, computed near the top of this
  // function from LayoutInput.pageMargins) - not raw pageWidth/pageHeight
  // any more, and not CONTENT_WIDTH/availableHeight either (auto-mode-only
  // budgets a freely-placed element has detached from - see isFreeMap's own
  // comment). Clamping happens on READ, like every other override in this
  // function, so a position stored before this change (when diagramPosition
  // clamped only to raw PAGE_PX) is pulled inward harmlessly on the very
  // next render - no migration needed.
  let diagramPosition: { x: number; y: number } | null = null;
  if (finalPlacement === 'free' && overrides.diagramPosition) {
    const maxX = Math.max(marginBox.left, marginBox.right - diagW);
    const maxY = Math.max(marginBox.top, marginBox.bottom - diagH);
    diagramPosition = {
      x: clamp(overrides.diagramPosition.x, marginBox.left, maxX),
      y: clamp(overrides.diagramPosition.y, marginBox.top, maxY),
    };
  }

  // The map(+legend) block's own free placement - mirrors diagramPosition
  // exactly, one block later since it needs blockWidth/blockHeight (solved
  // above). Deliberately NOT collision-checked against blockFreeSpace/the
  // mission text (see mapPlacement's own doc comment) - the margin box
  // (which also keeps it clear of the side ribbon) is the only constraint.
  let mapPosition: { x: number; y: number } | null = null;
  if (isFreeMap) {
    const maxX = Math.max(marginBox.left, marginBox.right - blockWidth);
    const maxY = Math.max(marginBox.top, marginBox.bottom - blockHeight);
    mapPosition = {
      x: clamp(overrides.mapPosition!.x, marginBox.left, maxX),
      y: clamp(overrides.mapPosition!.y, marginBox.top, maxY),
    };
  }
  const mapPlacement: 'flow' | 'free' = mapPosition ? 'free' : 'flow';

  return {
    mapScale,
    mapWidth: Math.round(mapW),
    mapHeight: Math.round(mapH),
    minMapScale: sFloor,
    maxMapScale,
    diagramPlacement: finalPlacement,
    inlineRect: finalPlacement === 'inline' ? inlineRectNative : null,
    diagramPosition,
    edgeSpans,
    legendColumns,
    legendWidth,
    legendHeight,
    legendRenderHeight,
    legendGridWidth: hasLegend ? grid.width : 0,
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
    legendPinned,
    blockFreeSpace,
    mapPlacement,
    mapPosition,
  };
}
