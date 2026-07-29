import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import type { LegendPosition } from '../../data/types';
import { TILE_DIAGRAM_CHIP_PX, type EdgeSpan, type MapSide } from '../map/tileDiagram';
import type { LayoutInput, LayoutResult } from './missionLayout';

// Drag-to-slot thickness/gap for the legend's drop zones around the map -
// matches nothing in print.css (this chrome never prints), so these are
// free-standing tuned values rather than derived from any existing
// constant. The required-tiles diagram has no drop zones (see
// handleDiagramMovePointerDown below) - it's a free drag, like a blood
// stain, not a slot-snap.
const ZONE_THICKNESS = 56;
const ZONE_GAP = 10;

type LegendSide = Exclude<LegendPosition, 'auto'>;

/** One of the four corners a resize handle can be grabbed from. */
type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** The corner diagonally opposite a given one - the map-resize anchor is
 * always the corner the user did NOT grab (see handleMapResizePointerDown). */
const OPPOSITE_CORNER: Record<Corner, Corner> = { tl: 'br', tr: 'bl', bl: 'tr', br: 'tl' };

/** All four map-resize grips render unconditionally (unlike the legend's
 * two, which depend on legendPosition) - the map can always be grown from
 * any of its own corners regardless of where the legend sits. */
const MAP_RESIZE_CORNERS: readonly Corner[] = ['tl', 'tr', 'bl', 'br'];

/** Which two corners sit on the edge that faces away from the map for a
 * given legend position - e.g. a right-side legend's far edge is its own
 * right edge, so its two resize grips live at 'tr'/'br'. Mirrors the
 * row/column pos-* symmetry documented in CLAUDE.md's Legend section: the
 * "away edge" is always perpendicular to the map/legend flex-direction. */
function legendResizeCorners(position: LegendSide): [Corner, Corner] {
  switch (position) {
    case 'right':
      return ['tr', 'br'];
    case 'left':
      return ['tl', 'bl'];
    case 'top':
      return ['tl', 'tr'];
    case 'bottom':
      return ['bl', 'br'];
  }
}

/** Of a legend position's two resize corners, the one nearer the along-axis
 * START (the edge legendAlongOffset is measured from - top for a side
 * legend, left for a top/bottom one). Dragging THIS corner grows the legend
 * backward along that axis, which would otherwise silently push the whole
 * box forward (see handleLegendCornerResizePointerDown) unless
 * legendAlongOffset is compensated by the same amount the box grew. The
 * other corner of the pair grows forward, which needs no compensation - the
 * box's start edge never moves. */
function legendCompensatingCorner(position: LegendSide): Corner {
  switch (position) {
    case 'right':
      return 'tr';
    case 'left':
      return 'tl';
    case 'top':
      return 'tl';
    case 'bottom':
      return 'bl';
  }
}

/**
 * Per-corner drag sign for the legend corner-resize handle, feeding the
 * existing `start + (clientNow - clientStart) * sign` formulas unchanged.
 * For left/right (side) legends the AWAY axis is X (width) and its sign is
 * constant for both corners of a pair (both sit on the same left/right
 * edge) - only the ALONG axis (Y/height) sign differs between the pair's
 * top vs. bottom corner. For top/bottom legends it's the mirror image: the
 * away axis is Y (height, constant per pair), the along axis is X (width,
 * differs by the pair's left vs. right corner).
 */
function legendSignX(position: LegendSide, corner: Corner): number {
  if (position === 'left') return -1;
  if (position === 'right') return 1;
  return corner === 'tl' || corner === 'bl' ? -1 : 1;
}
function legendSignY(position: LegendSide, corner: Corner): number {
  if (position === 'top') return -1;
  if (position === 'bottom') return 1;
  return corner === 'tl' || corner === 'tr' ? -1 : 1;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface DropZone<K extends string> {
  kind: K;
  rect: Rect;
}

interface ActiveDrag {
  zones: DropZone<string>[];
  activeZone: string | null;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Coalesces a live-drag callback to at most once per animation frame. A
 * mouse/trackpad fires `pointermove` far faster than the display repaints
 * (especially high-poll-rate mice - 250-1000Hz is common), and every one of
 * these drags writes straight to the campaign store on each move, which
 * re-runs solveMissionLayout's 100-step scale scan and re-renders the whole
 * mission page - doing that on every raw event visibly lagged the drag
 * (reported for the required-tiles diagram, which is the heaviest of the
 * three: it flips diagramPlacement to 'free' and remounts into a new DOM
 * position on the very first move). `call` always keeps only the latest
 * pointer position and applies it on the next frame; `flush` (used on
 * pointerup) drops any pending frame and applies the final position
 * immediately, so a fast release can never leave the visible state one
 * frame stale.
 */
function createFrameThrottled<A extends unknown[]>(fn: (...args: A) => void) {
  let rafId: number | null = null;
  let pending: A | null = null;
  function run() {
    rafId = null;
    if (pending) {
      const args = pending;
      pending = null;
      fn(...args);
    }
  }
  return {
    call(...args: A) {
      pending = args;
      if (rafId == null) rafId = requestAnimationFrame(run);
    },
    flush(...args: A) {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      pending = null;
      fn(...args);
    },
  };
}

function pointInRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
}

function nearestZone<K extends string>(zones: DropZone<K>[], x: number, y: number): DropZone<K> {
  let best = zones[0];
  let bestDist = Infinity;
  for (const zone of zones) {
    const cx = zone.rect.left + zone.rect.width / 2;
    const cy = zone.rect.top + zone.rect.height / 2;
    const dist = Math.hypot(cx - x, cy - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = zone;
    }
  }
  return best;
}

function pickZone<K extends string>(zones: DropZone<K>[], x: number, y: number): DropZone<K> {
  return zones.find((zone) => pointInRect(x, y, zone.rect)) ?? nearestZone(zones, x, y);
}

/** `.map-diagram-scale`'s box, in page-relative coordinates - there's
 * exactly one per page (see MapDiagramView), so this is the one stable
 * reference point every drop zone is measured from. */
function getMapRect(pageEl: HTMLElement | null): Rect | null {
  if (!pageEl) return null;
  const mapEl = pageEl.querySelector('.map-diagram-scale');
  if (!mapEl) return null;
  const pageBox = pageEl.getBoundingClientRect();
  const mapBox = mapEl.getBoundingClientRect();
  return { left: mapBox.left - pageBox.left, top: mapBox.top - pageBox.top, width: mapBox.width, height: mapBox.height };
}

/** One corner of a rect, in whatever coordinate space the rect is already
 * expressed in - used both for the map-resize anchor (absolute client
 * coords) and could equally be used page-relative; it's purely arithmetic. */
function cornerPoint(rect: Rect, corner: Corner): { x: number; y: number } {
  return {
    x: rect.left + (corner === 'tr' || corner === 'br' ? rect.width : 0),
    y: rect.top + (corner === 'bl' || corner === 'br' ? rect.height : 0),
  };
}

/**
 * Each drop zone hugs the attached side's real edge-flush span
 * (missionLayout.ts's edgeSpans, already in SCALED px) instead of the map's
 * full rect, so the preview visibly shows the same along-axis constraint
 * the solver enforces (an irregular map's legend can't run past the tiles
 * that actually reach that edge). pickZone/nearestZone need no change -
 * centroid distance now naturally biases against a side with a tiny span,
 * which is desirable (a sliver of edge-flush tiles is a worse drop target
 * than a side with a long one).
 */
function legendZones(mapRect: Rect, spans: Record<MapSide, EdgeSpan>): DropZone<LegendSide>[] {
  return [
    {
      kind: 'right',
      rect: {
        left: mapRect.left + mapRect.width + ZONE_GAP,
        top: mapRect.top + spans.right.start,
        width: ZONE_THICKNESS,
        height: spans.right.length,
      },
    },
    {
      kind: 'left',
      rect: {
        left: mapRect.left - ZONE_GAP - ZONE_THICKNESS,
        top: mapRect.top + spans.left.start,
        width: ZONE_THICKNESS,
        height: spans.left.length,
      },
    },
    {
      kind: 'bottom',
      rect: {
        left: mapRect.left + spans.bottom.start,
        top: mapRect.top + mapRect.height + ZONE_GAP,
        width: spans.bottom.length,
        height: ZONE_THICKNESS,
      },
    },
    {
      kind: 'top',
      rect: {
        left: mapRect.left + spans.top.start,
        top: mapRect.top - ZONE_GAP - ZONE_THICKNESS,
        width: spans.top.length,
        height: ZONE_THICKNESS,
      },
    },
  ];
}

/**
 * Owns every mission-page layout drag interaction (map resize, legend
 * width/move, diagram move) behind one hook so MissionPage only has to
 * splice the returned handles/overlay into the right spots. Every pointer
 * handler below follows the StainSelectionHandles idiom exactly: button-0
 * guard, preventDefault+stopPropagation on pointerdown, setPointerCapture,
 * move/up listeners on the capture target, and an onClick stopPropagation
 * on the handle element itself - without that last one, the synthetic
 * click that follows a mouse-type pointerup bubbles to the page's
 * click-to-add/deselect handler (see StainSelectionHandles' header comment
 * for why preventDefault alone doesn't suppress it).
 *
 * Store writes happen live on every pointermove, not just on pointerup -
 * this is booklet-chrome dragging (like blood stains/artwork), not the
 * Fabric.js map editor, where write-on-mouseup is a canvas-reconciliation
 * requirement that doesn't apply here.
 */
export function useMissionLayoutEditor({
  missionId,
  pageRef,
  layout,
  layoutInput,
  legendPosition,
  hasLegend,
  hasDiagram,
}: {
  missionId: string;
  pageRef: RefObject<HTMLDivElement | null>;
  layout: LayoutResult;
  layoutInput: LayoutInput;
  legendPosition: Exclude<LegendPosition, 'auto'>;
  hasLegend: boolean;
  hasDiagram: boolean;
}): {
  mapResizeHandle: ReactNode;
  mapMoveHandle: ReactNode;
  legendEditHandles: ReactNode;
  onDiagramMovePointerDown: ((e: ReactPointerEvent<HTMLDivElement>) => void) | undefined;
  dropZoneOverlay: ReactNode;
} {
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);

  // Every drag handler below reads its CLAMP BOUNDS (mapOffsetXMax,
  // legendMinWidth, etc.) from this ref instead of a value captured at
  // pointerdown. The solver recomputes those bounds every frame from
  // whatever the previous frame's store write produced, so a bound
  // captured once at pointerdown goes stale mid-drag - reported as: start
  // dragging the map from the left column and the upward/rightward bound
  // stays frozen at what the pre-drag position allowed, so reaching
  // newly-freed space takes two separate drags instead of one continuous
  // gesture. Reading the ref is safe rather than an oscillating feedback
  // loop because only the BOUNDS are live - every `start*` anchor and the
  // raw pointer delta are still captured once at pointerdown (see each
  // handler's `offsetFor`/`sizeFor`/`scaleFor`/`valuesFor`), so the desired
  // value is always `start + fullAccumulatedDelta`; widening a bound just
  // lets more of that already-computed delta through, it never feeds back
  // into the anchor itself.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  /**
   * Radial resize pivoted on the map's OWN corner diagonally opposite
   * whichever one was grabbed (all four now render - see mapResizeHandle
   * below), not always the top-left: the map grows away from that fixed
   * anchor corner, same reasoning StainSelectionHandles applies to a
   * stain's center. Dragging from 'br' with a 'tl' anchor is exactly the
   * single handle this used to be; the other three corners are the mirror
   * image.
   *
   * The map always grows down-and-right from its OWN top-left in every
   * pos-* layout (see CLAUDE.md's Legend section: pos-top is
   * column-reverse so the map's top edge is pinned below the legend,
   * pos-left is row-reverse so the map's left edge is pinned right of the
   * legend) - so keeping the grabbed corner's opposite corner visually
   * fixed always means compensating mapOffsetX/Y by the map's own size
   * delta when the anchor is on the left/top: growing the map bigger while
   * holding its bottom-right fixed requires sliding its top-left origin up
   * and/or left by exactly how much the map's native art grew, which is
   * what deltaW/deltaH below do. mapScale + both offsets are written
   * together in one throttled call, never as separate writes, so a
   * mid-drag frame's map position and size are never observed out of sync.
   *
   * Known drift, both accepted rather than fought: offsets are re-clamped
   * every solve, so at a bound the anchored corner can visibly slide
   * instead of the drag hard-stopping; and the legend may re-column
   * mid-resize (its along limit is span x scale), so this deliberately
   * compensates using the MAP's own size delta, not the whole block's -
   * matching what actually needs to stay visually anchored.
   */
  function handleMapResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>, corner: Corner) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pageEl = pageRef.current;
    const mapRect = getMapRect(pageEl);
    if (!pageEl || !mapRect) return;
    target.setPointerCapture(e.pointerId);
    const pageBox = pageEl.getBoundingClientRect();
    const anchor = cornerPoint(
      { left: pageBox.left + mapRect.left, top: pageBox.top + mapRect.top, width: mapRect.width, height: mapRect.height },
      OPPOSITE_CORNER[corner],
    );
    const startDist = Math.hypot(e.clientX - anchor.x, e.clientY - anchor.y) || 1;
    const startScale = layout.mapScale;
    const startOffsetX = layout.mapOffsetX;
    const startOffsetY = layout.mapOffsetY;
    const growsLeft = corner === 'tl' || corner === 'bl';
    const growsUp = corner === 'tl' || corner === 'tr';
    const throttled = createFrameThrottled((patch: { mapScale: number; mapOffsetX: number; mapOffsetY: number }) =>
      updateMissionLayout(missionId, patch),
    );

    function valuesFor(moveEvent: PointerEvent) {
      const bounds = layoutRef.current;
      const dist = Math.hypot(moveEvent.clientX - anchor.x, moveEvent.clientY - anchor.y);
      const scale = round3(clamp(startScale * (dist / startDist), bounds.minMapScale, bounds.maxMapScale));
      const deltaW = layoutInput.mapNativeWidth * (scale - startScale);
      const deltaH = layoutInput.mapNativeHeight * (scale - startScale);
      const rawX = growsLeft ? startOffsetX - deltaW : startOffsetX;
      const rawY = growsUp ? startOffsetY - deltaH : startOffsetY;
      const mapOffsetX = Math.round(clamp(rawX, 0, bounds.mapOffsetXMax));
      const mapOffsetY = Math.round(clamp(rawY, bounds.mapOffsetYMin, bounds.mapOffsetYMax));
      return { mapScale: scale, mapOffsetX, mapOffsetY };
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(valuesFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(valuesFor(upEvent));
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  /**
   * 2D drag repositioning the solved map(+legend) block within its own
   * leftover space (see missionLayout.ts's mapOffsetX/Y and
   * mapOffsetXMax/mapOffsetYMin/mapOffsetYMax) - stays within
   * .mission-map-section horizontally and vertically downward the whole
   * time (never a free page-relative drag like the diagram's), but may be
   * dragged UP by up to mapOffsetYMin (negative) into genuinely-empty
   * mission-text-column space directly above the block - the legend stays
   * attached to the map and simply travels with it. This is what replaced
   * the old opportunistic column-gap-docking mode: there's no separate
   * "dock into a column" decision any more, dragging up is the only way
   * unused column space gets reclaimed now.
   */
  function handleMapMovePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startOffsetX = layout.mapOffsetX;
    const startOffsetY = layout.mapOffsetY;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const throttled = createFrameThrottled((offsetX: number, offsetY: number) =>
      updateMissionLayout(missionId, { mapOffsetX: offsetX, mapOffsetY: offsetY }),
    );

    function offsetFor(moveEvent: PointerEvent): [number, number] {
      const bounds = layoutRef.current;
      const x = Math.round(clamp(startOffsetX + (moveEvent.clientX - startClientX), 0, bounds.mapOffsetXMax));
      const y = Math.round(clamp(startOffsetY + (moveEvent.clientY - startClientY), bounds.mapOffsetYMin, bounds.mapOffsetYMax));
      return [x, y];
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(...offsetFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(...offsetFor(upEvent));
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  /**
   * Diagonal drag setting legendWidth+legendHeight together (see
   * missionLayout.ts's resolveLegendGrid) - width alone already picks the
   * fewest rows possible for a given width (columns capped only by width
   * budget, not entry count), so height is the only lever that can ask for
   * fewer, narrower columns (more rows) than width alone would. BOTH
   * corners on whichever edge pair faces away from the map are draggable
   * (legendResizeCorners) - grabbing either one always grows the box, but
   * only one of the pair (legendCompensatingCorner) sits nearer the
   * along-axis START (top for a side legend, left for a top/bottom one):
   * dragging THAT corner backward along that axis would otherwise silently
   * grow the box forward instead (since legendAlongOffset anchors the
   * box's start edge, not whichever corner the user happens to be
   * dragging), so that corner also writes a compensated legendAlongOffset
   * in the same store update, shifting the anchored start edge back by
   * exactly how much the along-axis size grew. The other corner needs no
   * compensation - its drag direction already agrees with which way the
   * box's start edge stays fixed, so legendAlongOffset is left out of that
   * patch entirely (not written as undefined - updateMissionLayout deletes
   * any key present in the patch even when its value is undefined, so
   * omitting the key is what "don't touch this" means here, not passing
   * undefined for it).
   *
   * Which axis is actually the hard-capped one differs by orientation: for
   * a SIDE legend (left/right) it's the HEIGHT (capped by legendMaxHeightBound,
   * the attached edge's own span - see missionLayout.ts), width is free to
   * grow into the page's leftover space; for a TOP/BOTTOM legend it's the
   * WIDTH (capped by the span) and height is the free axis. Both bounds
   * still come from layout.legendM{in,ax}{Width,Height}{,Bound} either way -
   * this comment is about which of the two actually constrains real-world
   * dragging, not a code branch. Bounds (including the along-offset clamp)
   * are read live from layoutRef every frame - see its doc comment above.
   */
  function handleLegendCornerResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>, corner: Corner) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const legendEl = target.closest('.token-legend');
    const legendRect = legendEl?.getBoundingClientRect();
    const startWidth = legendRect?.width ?? layout.legendWidth ?? layout.legendMinWidth;
    const startHeight = legendRect?.height ?? layout.legendMinHeight;
    const startX = e.clientX;
    const startY = e.clientY;
    const signX = legendSignX(legendPosition, corner);
    const signY = legendSignY(legendPosition, corner);
    const isSideLegend = legendPosition === 'left' || legendPosition === 'right';
    const startAlongSize = isSideLegend ? startHeight : startWidth;
    const startAlongOffset = layout.legendAlongOffset;
    const compensates = corner === legendCompensatingCorner(legendPosition);
    const throttled = createFrameThrottled(
      (patch: { legendWidth: number; legendHeight: number; legendAlongOffset?: number }) =>
        updateMissionLayout(missionId, patch),
    );

    function valuesFor(moveEvent: PointerEvent): { legendWidth: number; legendHeight: number; legendAlongOffset?: number } {
      const bounds = layoutRef.current;
      const width = Math.round(
        clamp(startWidth + (moveEvent.clientX - startX) * signX, bounds.legendMinWidth, bounds.legendMaxWidthBound),
      );
      const height = Math.round(
        clamp(startHeight + (moveEvent.clientY - startY) * signY, bounds.legendMinHeight, bounds.legendMaxHeightBound),
      );
      const patch: { legendWidth: number; legendHeight: number; legendAlongOffset?: number } = {
        legendWidth: width,
        legendHeight: height,
      };
      if (compensates) {
        // Compensate by how much the legend's RENDERED along-size actually
        // changed, not the requested override - the override is quantized
        // to whole columns/rows by resolveLegendGrid (missionLayout.ts), so
        // a requested size the grid can't honor must move the anchored far
        // edge by zero, not by the requested delta. Re-measuring legendEl
        // here means this read reflects the previous frame's solve (one
        // frame lagged, same as every other layoutRef-derived bound in this
        // file), which is fine: it converges the same way. Reproduced
        // without this fix - a `right` legend, 5 entries in 1 column, real
        // height 316px, legendAlongOffset 120: dragging corner-tr up 120px
        // requested legendHeight 436 (still 5 entries/1 column, so the
        // rendered height stayed 316), and the old requested-size
        // compensation (120 - (436-316) = 0) left the legend's top edge to
        // just slide up 120px with it - top 674->554, bottom 990->870 -
        // instead of holding the bottom edge fixed while nothing grew.
        const rect = legendEl?.getBoundingClientRect();
        const renderedAlong = rect ? (isSideLegend ? rect.height : rect.width) : isSideLegend ? height : width;
        patch.legendAlongOffset = Math.round(
          clamp(
            startAlongOffset - (renderedAlong - startAlongSize),
            bounds.legendAlongOffsetMin,
            bounds.legendAlongOffsetMax,
          ),
        );
      }
      return patch;
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(valuesFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(valuesFor(upEvent));
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  /**
   * Combines the legend's two "move" behaviors into one center-icon drag:
   * dropping near a different side's zone still snaps legendPosition there
   * on release (same drop-zone mechanic as before), but as long as the
   * pointer stays near the CURRENT side, the along-axis component of the
   * drag instead live-writes legendAlongOffset (missionLayout.ts) - sliding
   * the legend along whichever edge of the map it's already attached to
   * (vertically for a side legend, horizontally for a top/bottom one).
   * legendAlongOffset resets to undefined the moment the side actually
   * changes on release, since a value measured along the old axis has no
   * valid meaning on the new one.
   */
  function handleLegendMovePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pageEl = pageRef.current;
    const mapRect = getMapRect(pageEl);
    if (!pageEl || !mapRect) return;
    target.setPointerCapture(e.pointerId);
    const pageBox = pageEl.getBoundingClientRect();
    const zones = legendZones(mapRect, layout.edgeSpans);
    setActiveDrag({ zones, activeZone: legendPosition });

    const isHorizontal = legendPosition === 'top' || legendPosition === 'bottom';
    const startAlongOffset = layout.legendAlongOffset;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    // layout.legendAlongOffsetMax is now itself derived from a real DOM
    // measurement (MissionPage's useMeasuredLegendAlong feeds
    // missionLayout.ts's `measuredLegendAlong`, see that field's own doc
    // comment) rather than the solver's deliberately-conservative SIZING
    // estimate (ITEM_ROW_HEIGHT etc. - still used for map-fit purposes, see
    // missionLayout.ts's LEGEND_CHROME_HEIGHT comment), so it should already
    // reach the map's own bottom/right edge without any extra help here.
    // This local re-derivation (matching handleLegendCornerResizePointerDown's
    // own getBoundingClientRect() use) is kept as a belt-and-braces
    // fallback only - it stays correct even for the one render before
    // useMeasuredLegendAlong's first measurement has landed, or the rare
    // case the legend element can't be found mid-remount (which falls back
    // to layout.legendAlongOffsetMax directly, below).
    const legendRect = target.closest('.token-legend')?.getBoundingClientRect();
    const realAlong = legendRect ? (isHorizontal ? legendRect.width : legendRect.height) : 0;
    const throttled = createFrameThrottled((alongOffset: number) =>
      updateMissionLayout(missionId, { legendAlongOffset: alongOffset }),
    );

    // alongMin/alongMax are recomputed here (live from layoutRef) rather
    // than once at pointerdown, same reasoning as every other bound in this
    // file (see layoutRef's doc comment) - only realAlong (the one-time DOM
    // measurement above) stays fixed for the whole gesture.
    function alongOffsetFor(moveEvent: PointerEvent): number {
      const bounds = layoutRef.current;
      const alongMin = bounds.legendAlongOffsetMin;
      const alongMax =
        realAlong > 0 ? Math.max(alongMin, alongMin + bounds.legendAlongExtent - realAlong) : bounds.legendAlongOffsetMax;
      const delta = isHorizontal ? moveEvent.clientX - startClientX : moveEvent.clientY - startClientY;
      return Math.round(clamp(startAlongOffset + delta, alongMin, alongMax));
    }
    function handleMove(moveEvent: PointerEvent) {
      const x = moveEvent.clientX - pageBox.left;
      const y = moveEvent.clientY - pageBox.top;
      setActiveDrag({ zones, activeZone: pickZone(zones, x, y).kind });
      throttled.call(alongOffsetFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      const x = upEvent.clientX - pageBox.left;
      const y = upEvent.clientY - pageBox.top;
      const zone = pickZone(zones, x, y);
      throttled.flush(alongOffsetFor(upEvent));
      if (zone.kind !== legendPosition) {
        updateMissionMeta(missionId, { legendPosition: zone.kind });
        // A width/height measured on the old side's axis is meaningless on
        // the new one - a side legend's width and a horizontal legend's
        // width mean different things (COLUMN_WIDTH-based vs.
        // H_LEGEND_ITEM-based), and under the new hard along-axis cap a
        // stale override could actively overflow the new side's span
        // instead of just looking a little off. legendAlongOffset resets
        // for the same reason: it's measured from the newly-attached
        // side's own span start, which the old side's offset has no
        // relationship to.
        updateMissionLayout(missionId, { legendAlongOffset: undefined, legendWidth: undefined, legendHeight: undefined });
      }
      setActiveDrag(null);
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  /**
   * Free drag (delta-based, like BloodStainOverlay), not a slot-snap - the
   * diagram detaches from the flow the instant this starts (see
   * missionLayout.ts: overrides.diagramPosition always wins once set) and
   * follows the pointer 1:1 from then on, live on every pointermove.
   *
   * Attached directly to `.tile-diagram` itself (see TileDiagramView),
   * not a small dedicated grip element - the whole diagram is the drag
   * target, discoverable via the hover-revealed drag icon + grab cursor
   * (see .tile-diagram-draggable in editor.css) rather than a tiny corner
   * dot that used to get lost/covered on some placements.
   *
   * Unlike every other handler in this file, this one deliberately does
   * NOT attach its move/up listeners to `target` (the diagram element) or
   * rely on setPointerCapture to keep receiving events. The first
   * pointermove's store write flips layout.diagramPlacement to 'free' (see
   * above), which makes MissionPage render the diagram (and this same
   * handler's element) inside a brand-new `.tile-diagram-free` wrapper
   * instead of its previous above/beside/inline spot - a different
   * position in the React tree, so React unmounts the old diagram DOM node
   * and mounts a new one. The old node's pointer capture is silently
   * released the instant it's removed from the document (per the Pointer
   * Capture spec), and target-scoped listeners on that now-detached node
   * never fire again - the drag would visibly stop following the cursor
   * after the very first move, only to work again on a fresh pointerdown
   * (which now starts already-'free', so no further remount happens
   * mid-gesture). Listening on `window` instead survives the remount
   * because it was never tied to the specific node in the first place.
   */
  function handleDiagramMovePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pageEl = pageRef.current;
    if (!pageEl) return;
    const pageBox = pageEl.getBoundingClientRect();

    // Already free: its stored position is the authoritative start point.
    // Still in flow (above/beside/inline): read the diagram's current
    // page-relative rect straight from the DOM so it detaches from under
    // the cursor without jumping to some other start point first.
    let startX: number;
    let startY: number;
    if (layout.diagramPlacement === 'free' && layout.diagramPosition) {
      startX = layout.diagramPosition.x;
      startY = layout.diagramPosition.y;
    } else {
      const diagramBox = target.getBoundingClientRect();
      startX = diagramBox.left - pageBox.left;
      startY = diagramBox.top - pageBox.top;
    }
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const diagW = layoutInput.diagramCols * TILE_DIAGRAM_CHIP_PX;
    const diagH = layoutInput.diagramRows * TILE_DIAGRAM_CHIP_PX;
    const maxX = Math.max(0, layoutInput.pageWidth - diagW);
    const maxY = Math.max(0, layoutInput.pageHeight - diagH);
    const throttled = createFrameThrottled((x: number, y: number) =>
      updateMissionLayout(missionId, { diagramPosition: { x, y } }),
    );

    function positionFor(moveEvent: PointerEvent): [number, number] {
      const x = Math.round(clamp(startX + (moveEvent.clientX - startClientX), 0, maxX));
      const y = Math.round(clamp(startY + (moveEvent.clientY - startClientY), 0, maxY));
      return [x, y];
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(...positionFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(...positionFor(upEvent));
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    }
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }

  // All four corners are draggable (see handleMapResizePointerDown) - each
  // one resizes radially from its own opposite corner, so any corner can
  // grow the map toward whichever direction has room, not just down-right.
  const mapResizeHandle: ReactNode = (
    <>
      {MAP_RESIZE_CORNERS.map((corner) => (
        <span
          key={corner}
          className={`layout-handle layout-corner-handle map-resize-handle corner-${corner} no-print`}
          onPointerDown={(e) => handleMapResizePointerDown(e, corner)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize the map"
        />
      ))}
    </>
  );

  // Only shown where dragging it can do anything: some leftover space in
  // at least one axis to move into (see missionLayout.ts's
  // mapOffsetXMax/mapOffsetYMax, or upward room via mapOffsetYMin < 0) - a
  // block already filling the available space in every direction has
  // nowhere to go. Centered hover icon (matching TileDiagramView's own drag
  // affordance) rather than a corner grip - a small dedicated element, not
  // the whole .map-diagram, since that's already the click-to-edit-map
  // target.
  const mapMoveHandle: ReactNode =
    layout.mapOffsetXMax > 0 || layout.mapOffsetYMax > layout.mapOffsetYMin ? (
      <span
        className="layout-handle map-move-handle-center no-print"
        onPointerDown={handleMapMovePointerDown}
        onClick={(e) => e.stopPropagation()}
        title="Drag to reposition the map"
      />
    ) : null;

  // Both corners on the edge facing away from the map are draggable (see
  // legendResizeCorners/handleLegendCornerResizePointerDown) - e.g. a
  // right-side legend gets grips at 'tr' and 'br', either of which can grow
  // the box.
  const legendEditHandles: ReactNode = hasLegend ? (
    <>
      {legendResizeCorners(legendPosition).map((corner) => (
        <span
          key={corner}
          className={`layout-handle layout-corner-handle legend-corner-resize-handle corner-${corner} no-print`}
          onPointerDown={(e) => handleLegendCornerResizePointerDown(e, corner)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize the legend"
        />
      ))}
      <span
        className="layout-handle legend-move-handle-center no-print"
        onPointerDown={handleLegendMovePointerDown}
        onClick={(e) => e.stopPropagation()}
        title="Drag to move or reattach the legend"
      />
    </>
  ) : null;

  const onDiagramMovePointerDown = hasDiagram ? handleDiagramMovePointerDown : undefined;

  const dropZoneOverlay: ReactNode = activeDrag
    ? activeDrag.zones.map((zone) => (
        <div
          key={zone.kind}
          className={`layout-drop-zone no-print${zone.kind === activeDrag.activeZone ? ' active' : ''}`}
          style={{ left: zone.rect.left, top: zone.rect.top, width: zone.rect.width, height: zone.rect.height }}
        />
      ))
    : null;

  return { mapResizeHandle, mapMoveHandle, legendEditHandles, onDiagramMovePointerDown, dropZoneOverlay };
}
