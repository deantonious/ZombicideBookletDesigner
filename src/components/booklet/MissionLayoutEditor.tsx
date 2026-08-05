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
 * existing `start + (clientNow - clientStart) * sign` formula. `legendWidth`
 * is always the box's real CSS width for EITHER orientation ("always hug"
 * dropped the height axis entirely - see handleLegendCornerResizePointerDown's
 * own doc comment), so this is the only sign function left: for left/right
 * (side) legends the width IS the AWAY axis and its sign is constant for
 * both corners of a pair (both sit on the same left/right edge); for
 * top/bottom legends the width IS the ALONG axis and its sign differs by the
 * pair's left vs. right corner. A `legendSignY` counterpart used to exist
 * alongside this for the now-removed height drag - deleted along with the
 * height write itself, not merely unused.
 */
function legendSignX(position: LegendSide, corner: Corner): number {
  if (position === 'left') return -1;
  if (position === 'right') return 1;
  return corner === 'tl' || corner === 'bl' ? -1 : 1;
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
 *
 * Restricted to `legalSides` (tileDiagram.ts's `legalLegendSides`) - a side
 * whose edge-flush span is shorter than one tile (the Western "train car"
 * case) offers no drop zone at all, so pickZone/nearestZone can never snap
 * the legend onto a side resolveLegendPosition itself would never choose.
 * If only one side ends up legal, this still returns a one-element array -
 * the along-slide (handleLegendMovePointerDown) works exactly as before,
 * the drop just never changes which side the legend is attached to.
 */
function legendZones(mapRect: Rect, spans: Record<MapSide, EdgeSpan>, legalSides: MapSide[]): DropZone<LegendSide>[] {
  const zones: Record<LegendSide, DropZone<LegendSide>> = {
    right: {
      kind: 'right',
      rect: {
        left: mapRect.left + mapRect.width + ZONE_GAP,
        top: mapRect.top + spans.right.start,
        width: ZONE_THICKNESS,
        height: spans.right.length,
      },
    },
    left: {
      kind: 'left',
      rect: {
        left: mapRect.left - ZONE_GAP - ZONE_THICKNESS,
        top: mapRect.top + spans.left.start,
        width: ZONE_THICKNESS,
        height: spans.left.length,
      },
    },
    bottom: {
      kind: 'bottom',
      rect: {
        left: mapRect.left + spans.bottom.start,
        top: mapRect.top + mapRect.height + ZONE_GAP,
        width: spans.bottom.length,
        height: ZONE_THICKNESS,
      },
    },
    top: {
      kind: 'top',
      rect: {
        left: mapRect.left + spans.top.start,
        top: mapRect.top - ZONE_GAP - ZONE_THICKNESS,
        width: spans.top.length,
        height: ZONE_THICKNESS,
      },
    },
  };
  return legalSides.map((side) => zones[side]);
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
  legalSides,
}: {
  missionId: string;
  pageRef: RefObject<HTMLDivElement | null>;
  layout: LayoutResult;
  layoutInput: LayoutInput;
  legendPosition: Exclude<LegendPosition, 'auto'>;
  hasLegend: boolean;
  hasDiagram: boolean;
  /** tileDiagram.ts's legalLegendSides(tiles) - the sides the legend's own
   * drop zones (legendZones, below) are restricted to. Computed by the
   * caller (MissionPage's own useMemo, alongside its existing edgeSpansNative
   * one) rather than re-derived here, since it's a pure function of the same
   * tiles array the caller already has - no reason for this hook to import
   * tileDiagram.ts's tile-scanning machinery just to recompute it. */
  legalSides: MapSide[];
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
   * instead of the drag hard-stopping; and (absent the pin below) the
   * legend may re-column mid-resize (its along limit is span x scale), so
   * this deliberately compensates using the MAP's own size delta, not the
   * whole block's - matching what actually needs to stay visually anchored.
   *
   * INVARIANT (the legend holds its ABSOLUTE position while the map
   * resizes): legendAlongOffset (missionLayout.ts) is applied by
   * TokenLegendBox as a raw marginTop (side legend) / marginLeft (top/bottom
   * legend) - i.e. the legend's rendered position is `blockStart +
   * legendAlongOffset` on the along axis. Whenever this handler's grip moves
   * the block's along-axis START edge - mapOffsetY for a side legend (the
   * 'tl'/'tr' grips grow up, pulling the top edge with them), mapOffsetX for
   * a top/bottom legend (the 'tl'/'bl' grips grow left) - the legend would
   * otherwise be dragged along with it, purely as a side effect of which
   * corner the map happened to be resized from. The compensation below
   * cancels exactly that: it measures how much the ACTUALLY APPLIED
   * (already-clamped) offset moved, not the raw uncompensated deltaW/deltaH,
   * so it stays correct even when the resize hits a clamp bound partway
   * through the gesture, and adds the same amount back to legendAlongOffset
   * so the legend's rendered position (blockStart + legendAlongOffset) is
   * unchanged. Worked examples (matching MAP_RESIZE_CORNERS' four grips): a
   * 'right' legend resized from 'bl' anchors the map's top-right corner, so
   * growsUp is false and mapOffsetY never changes - shift is 0, the legend
   * correctly needs no compensation and is left alone. The same legend
   * resized from 'tr' anchors the bottom-left corner instead, so mapOffsetY
   * DECREASES by deltaH (growsUp true) - the legend needs +deltaH added to
   * legendAlongOffset to hold its absolute position, which is exactly what
   * `shift = startOffsetY - mapOffsetY` (positive here) produces. The other
   * two grips ('tl' compensates like 'tr' since it also grows up; 'br'
   * behaves like 'bl' since it never grows up) follow the same reasoning,
   * and the mirror-image logic applies to a top/bottom legend's X axis via
   * 'tl'/'bl' (grow left) vs. 'tr'/'br' (don't).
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
    // Part B: hold the legend's ABSOLUTE position while the map resizes -
    // see this function's own doc comment for the worked examples. Captured
    // once at pointerdown: which axis the legend's along-offset lives on
    // (side legend slides vertically, top/bottom slides horizontally) and
    // its starting value, so the compensation each frame is always
    // `startAlongOffset + (how much the along-axis START edge actually
    // moved)`, never a running accumulation that could drift.
    const startAlongOffset = layout.legendAlongOffset;
    const isSideLegend = legendPosition === 'left' || legendPosition === 'right';
    // PIN the legend's current auto-sized grid for the whole gesture (bug:
    // "resizing the map auto-resizes the legend") - captured ONCE here, at
    // pointerdown, not re-derived live, so the pinned size stays exactly
    // what the legend rendered the instant the resize started. Only fires
    // when there's a legend AND it doesn't already carry an explicit size
    // override (a user who already hand-resized the legend keeps whatever
    // they set - this only pins what was previously an AUTO grid). See
    // missionLayout.ts's `legendPinned` for the read side: once a
    // `legendWidth` override exists, the legend becomes a fixed-size box
    // that no longer tracks mapScale, and the map's own resize/move ceiling
    // is solved to always leave room for that fixed footprint instead.
    //
    // Pins `legendWidth` for BOTH orientations now (never `legendHeight` -
    // see missionLayout.ts's `legendPinned`, which no longer reads
    // `legendHeight` as an override at all: "always hug" means a corner drag
    // only ever picks a COLUMN count, and the row count/height simply falls
    // out of that). This USED TO pin only `legendHeight` for a side legend,
    // deliberately never `legendWidth` - the old `COLUMN_WIDTH`/
    // `LEGEND_CHROME_WIDTH` constants over-estimated the real CSS width by
    // ~12-15px, so writing `legendWidth` as an override would have forced
    // that over-estimate on as an inline width, visibly jumping the legend
    // wider the instant a map resize started. That rule is obsolete on BOTH
    // counts now: those constants are exact, not estimates (see their own
    // comments in missionLayout.ts), AND `TokenLegendBox` never receives an
    // inline `width` at all any more regardless - the box always hugs its
    // content structurally, so there is no "forces an inline width" failure
    // mode left to avoid in the first place.
    const pinLegend = hasLegend && layoutInput.overrides.legendWidth == null ? { legendWidth: layout.legendWidth } : null;
    // FRAME-ONE FLOOR (see missionLayout.ts's pinnedAlong/legendFloorScale/
    // minMapScale): on the very first pointermove, `layoutRef.current` (what
    // `valuesFor` below reads its bounds from) is still the PRE-pin solve -
    // the pin above only takes effect once the throttled patch has actually
    // reached the store and the page re-solved - so `bounds.minMapScale`
    // reports the plain sMin floor, not the legend-driven one, even though
    // this gesture is ABOUT to pin the legend. Deriving the floor locally
    // here from values already on `layout` (this gesture's own pointerdown
    // snapshot) closes that one-frame gap without a new solver field:
    // `layout.edgeSpans` is SCALED, so dividing by the CURRENT mapScale
    // recovers the native span, and dividing the (about-to-be-pinned) legend
    // size by that native span reproduces exactly the same
    // pinnedAlong/alongSpanNative ratio missionLayout.ts computes
    // internally, just one render early. Without this, frame one of a
    // map-resize-that-pins-the-legend gesture could undershoot the floor and
    // visibly snap back up on frame two's re-solve - exactly the kind of
    // flash pinning-on-frame-one (see pinLegend's own comment above) exists
    // to prevent. 0 when this gesture isn't pinning anything (pinLegend
    // null, e.g. the legend already carries its own override) or the map
    // has zero scale (defensive only) - `valuesFor`'s own all-or-nothing
    // `floor` computation below then leaves the live bound untouched,
    // exactly like today (0 is never > bounds.maxMapScale, so it always
    // takes the Math.max(bounds.minMapScale, 0) branch).
    const nativeSpan = layout.mapScale > 0 ? layout.edgeSpans[legendPosition].length / layout.mapScale : 0;
    const pinnedFloor = pinLegend && nativeSpan > 0 ? (isSideLegend ? layout.legendHeight : layout.legendWidth) / nativeSpan : 0;
    const throttled = createFrameThrottled(
      (patch: {
        mapScale: number;
        mapOffsetX: number;
        mapOffsetY: number;
        legendWidth?: number;
        legendAlongOffset?: number;
      }) => updateMissionLayout(missionId, patch),
    );

    function valuesFor(moveEvent: PointerEvent) {
      const bounds = layoutRef.current;
      // All-or-nothing, mirroring solveMissionLayout's own `sFloor` exactly
      // (see missionLayout.ts): a floor the ceiling can't accommodate is
      // DROPPED, not clamped down to the ceiling. Without the `<=` guard
      // this would both write an above-ceiling scale (this file's own
      // `clamp()` returns `min` when `max < min`, so a `pinnedFloor` above
      // `bounds.maxMapScale` would pass the ceiling straight through as the
      // written value) and enforce a floor the solver has already decided to
      // drop for being unsatisfiable - so the live drag and the next re-solve
      // would disagree about the very same gesture. Computed here (live,
      // every frame, off the live `bounds`) rather than once at pointerdown -
      // `pinnedFloor` itself stays a pointerdown constant, same as every
      // other `start*`-style anchor in this file.
      const floor = pinnedFloor <= bounds.maxMapScale ? Math.max(bounds.minMapScale, pinnedFloor) : bounds.minMapScale;
      const dist = Math.hypot(moveEvent.clientX - anchor.x, moveEvent.clientY - anchor.y);
      const scale = round3(clamp(startScale * (dist / startDist), floor, bounds.maxMapScale));
      const deltaW = layoutInput.mapNativeWidth * (scale - startScale);
      const deltaH = layoutInput.mapNativeHeight * (scale - startScale);
      const rawX = growsLeft ? startOffsetX - deltaW : startOffsetX;
      const rawY = growsUp ? startOffsetY - deltaH : startOffsetY;
      const mapOffsetX = Math.round(clamp(rawX, 0, bounds.mapOffsetXMax));
      const mapOffsetY = Math.round(clamp(rawY, bounds.mapOffsetYMin, bounds.mapOffsetYMax));
      const patch: {
        mapScale: number;
        mapOffsetX: number;
        mapOffsetY: number;
        legendWidth?: number;
        legendAlongOffset?: number;
      } = { mapScale: scale, mapOffsetX, mapOffsetY, ...pinLegend };
      // Derived from the ACTUALLY APPLIED (already-clamped) offset delta,
      // not the raw deltaW/deltaH - this is what keeps the compensation
      // correct even once the resize hits a clamp bound (mapOffsetXMax/
      // mapOffsetYMin/Max), where the raw delta and the applied delta
      // diverge. Omitting the key (rather than writing it as 0/undefined)
      // when shift === 0 is deliberate - updateMissionLayout deletes any key
      // present in a patch even when its value is undefined, so leaving it
      // out entirely is what "don't touch this" means here (same idiom
      // handleLegendCornerResizePointerDown's own non-compensating corner
      // already relies on).
      const shift = isSideLegend ? startOffsetY - mapOffsetY : startOffsetX - mapOffsetX;
      if (hasLegend && shift !== 0) {
        patch.legendAlongOffset = Math.round(clamp(startAlongOffset + shift, bounds.legendAlongOffsetMin, bounds.legendAlongOffsetMax));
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
   * Free drag (delta-based) repositioning the WHOLE map(+legend) block
   * anywhere on the page - mirrors handleDiagramMovePointerDown below
   * EXACTLY (same free-drag model, same window-listener gotcha, see that
   * function's own doc comment for the full rationale), now that the user
   * has asked for "full free placement as with the tile diagram" instead of
   * the old bounded-within-.mission-map-section drag. Writes
   * `overrides.mapPosition` (missionLayout.ts), which wins over
   * mapOffsetX/mapOffsetY and flips `layout.mapPlacement` to 'free' the
   * instant the first pointermove fires - mapOffsetX/mapOffsetY themselves
   * are untouched by this handler and keep governing the FLOW case only
   * (see missionLayout.ts's `isFreeMap` comment); there is no way back to a
   * bounded in-flow drag from the UI any more once a mission's map has been
   * moved at all (ResetLayoutButton is still the only way back to fully
   * auto/flow).
   *
   * Unlike every OTHER handler in this file (and exactly like
   * handleDiagramMovePointerDown), this one does NOT call
   * target.setPointerCapture, and attaches its move/up listeners to
   * `window` rather than the drag target - because the very first
   * pointermove's store write flips `mapPlacement` to 'free', which makes
   * MissionPage render this same handle inside a brand-new
   * `.map-and-legend-free` wrapper (a sibling of `.mission-map-section`)
   * instead of its previous in-flow spot. That's a different position in
   * the React tree, so React unmounts the old handle DOM node and mounts a
   * new one - the old node's pointer capture is silently released the
   * instant it leaves the document, and target-scoped listeners on that
   * now-detached node never fire again, so the drag would visibly stop
   * following the cursor after the very first move. Listening on `window`
   * survives the remount because it was never tied to the specific node.
   *
   * PIN mapScale for the whole gesture (bug: "the map visibly jumps the
   * instant it goes free, because the size budget changes" - once free,
   * maxMapScale is solved against the page's own margin box instead of
   * .mission-map-section's budget, see missionLayout.ts's `isFreeMap` -
   * without pinning, an un-overridden auto mapScale could re-solve against
   * that different ceiling the moment the block detaches). Same
   * never-override-an-existing-override idiom as pinLegend/pinMap above:
   * only fires when the map has never been manually resized.
   */
  function handleMapMovePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pageEl = pageRef.current;
    if (!pageEl) return;
    const pageBox = pageEl.getBoundingClientRect();

    // Already free: its stored position is the authoritative start point.
    // Still in flow: read the block's current page-relative rect straight
    // from the DOM (via the handle's own closest .map-and-legend ancestor -
    // the handle itself is a small overlay nested inside MapDiagramView,
    // not the block itself) so it detaches from under the cursor without
    // jumping to some other start point first.
    let startX: number;
    let startY: number;
    if (layout.mapPlacement === 'free' && layout.mapPosition) {
      startX = layout.mapPosition.x;
      startY = layout.mapPosition.y;
    } else {
      const blockBox = target.closest('.map-and-legend')?.getBoundingClientRect();
      startX = blockBox ? blockBox.left - pageBox.left : 0;
      startY = blockBox ? blockBox.top - pageBox.top : 0;
    }
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const pinScale = layoutInput.overrides.mapScale == null ? { mapScale: layout.mapScale } : null;
    const throttled = createFrameThrottled((x: number, y: number) =>
      updateMissionLayout(missionId, { mapPosition: { x, y }, ...pinScale }),
    );

    // Deliberately NOT locally clamped to the page's margin box the way
    // handleDiagramMovePointerDown clamps against diagW/diagH (trivial to
    // compute for the diagram; the block's own blockWidth/blockHeight are
    // not available here without re-deriving significant solver math) -
    // missionLayout.ts's solveMissionLayout already clamps overrides.mapPosition
    // into the margin box on every read (see its own `marginBox`), and this
    // handler's store write re-runs that solve on every throttled frame, so
    // the RENDERED position is always valid regardless - matching the
    // "overrides are desired values, clamped on read" philosophy this whole
    // file already follows for mapOffsetX/mapOffsetY.
    function positionFor(moveEvent: PointerEvent): [number, number] {
      const x = Math.round(startX + (moveEvent.clientX - startClientX));
      const y = Math.round(startY + (moveEvent.clientY - startClientY));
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

  /**
   * Diagonal drag setting `legendWidth` alone (see missionLayout.ts's
   * "always hug" rewrite of `resolveLegendGrid`) - there is no `legendHeight`
   * write any more, anywhere in this file. The drag picks a COLUMN count
   * (from the horizontal component of the pointer delta - `legendSignX`
   * already accounts for which physical direction "wider" is, for either
   * orientation, since `legendWidth` is always the box's real CSS width
   * regardless of side vs. top/bottom), and the box then hugs exactly that
   * grid's content on BOTH axes - the row count, and therefore the
   * rendered height, simply falls out of `entryCount`/`columns`. **A
   * purely VERTICAL component of the drag does nothing by itself, for
   * either orientation** - accepted, deliberate: there is no height input
   * left to drive with it. The user drags wider/narrower to change the row
   * count instead (fewer columns -> more rows -> taller; more columns ->
   * fewer rows -> shorter).
   *
   * BOTH corners on whichever edge pair faces away from the map are
   * draggable (legendResizeCorners) - grabbing either one always grows the
   * box, but only one of the pair (legendCompensatingCorner) sits nearer
   * the along-axis START (top for a side legend, left for a top/bottom
   * one): a width drag that changes the row count can shrink or grow the
   * box's ALONG-axis extent as a side effect, which would otherwise
   * silently move that corner's own start edge (since legendAlongOffset
   * anchors the box's start edge, not whichever corner the user happens to
   * be dragging), so that corner also writes a compensated
   * legendAlongOffset in the same store update, shifting the anchored
   * start edge back by exactly how much the along-axis size changed. The
   * other corner needs no compensation - its drag direction already agrees
   * with which way the box's start edge stays fixed, so legendAlongOffset
   * is left out of that patch entirely (not written as undefined -
   * updateMissionLayout deletes any key present in the patch even when its
   * value is undefined, so omitting the key is what "don't touch this"
   * means here, not passing undefined for it).
   *
   * Bounds (`legendMinWidth`/`legendMaxWidthBound`, and the along-offset
   * clamp) are read live from layoutRef every frame - see its doc comment
   * above.
   *
   * Part C: resizing the LEGEND must not resize or re-centre the MAP. The
   * pin was previously one-directional (map resize pins the legend, see
   * pinLegend above) - resizing the legend still (a) shrank an un-overridden
   * auto mapScale to make room for the now-pinned legend, since evaluate()
   * (missionLayout.ts) sizes around whatever legend footprint is in force,
   * and (b) re-centred the map, since an unset overrides.mapOffsetX defaults
   * to leftoverW / 2 and leftoverW changes the instant the legend's width
   * changes. `pinMap` below mirrors the existing pinLegend idiom in the
   * other direction: capture the map's CURRENT mapScale/mapOffsetX/
   * mapOffsetY once at pointerdown (only for whichever of the three don't
   * already carry an override - a user who already hand-positioned/sized the
   * map keeps whatever they set) and spread it into every throttled patch of
   * this gesture, so the very first frame is already pinned. The post-solve
   * safety clamps (`mapScale = clamp(overrides.mapScale, sMin, maxMapScale)`,
   * mapOffsetX clamped to [0, leftoverW] - see solveMissionLayout) are left
   * exactly as they are: they're the never-produce-an-overflowing-page net,
   * and the user's "don't resize the map" rule does not override the page
   * having to stay physically valid - a legend grown enormous enough to
   * violate that will still, as a last resort, perturb the pinned map rather
   * than render off the page. Deliberately NOT added to
   * handleLegendMovePointerDown (the along-slide, below) - legendAlongOffset
   * feeds no sizing decision at all, and a side-change drop on release
   * already deliberately resets legendWidth/legendAlongOffset.
   */
  function handleLegendCornerResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>, corner: Corner) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const legendEl = target.closest('.token-legend');
    const legendRect = legendEl?.getBoundingClientRect();
    // The TRUE rendered width now (the box always hugs its content, so a
    // freshly-measured rect and layout.legendWidth already agree except for
    // the one frame before the very first measurement lands) - falls back to
    // layout.legendWidth alone, no longer a legendMinWidth chain, since
    // legendWidth is always a real number now (never undefined - see its own
    // doc comment on LayoutResult). Re-anchoring from the live rect each
    // gesture is what lets successive drags re-anchor exactly instead of
    // drifting from a stale start point.
    const startWidth = legendRect?.width ?? layout.legendWidth;
    // Still needed as `startAlongSize` below for a SIDE legend (height is no
    // longer a drag input, but the compensation math still needs to know
    // what the along-extent WAS before this drag, to compare against what it
    // becomes after). layout.legendHeight is always exact now ("always hug"),
    // so it's a fine fallback for the one frame before legendRect exists.
    const startHeight = legendRect?.height ?? layout.legendHeight;
    const startX = e.clientX;
    // Only the horizontal (X) component of the drag is used - see this
    // function's own doc comment: legendWidth is always the box's real CSS
    // width for EITHER orientation, so a purely vertical drag has no input
    // left to feed at all now that there is no legendHeight write.
    const signX = legendSignX(legendPosition, corner);
    const isSideLegend = legendPosition === 'left' || legendPosition === 'right';
    const startAlongSize = isSideLegend ? startHeight : startWidth;
    const startAlongOffset = layout.legendAlongOffset;
    const compensates = corner === legendCompensatingCorner(legendPosition);
    // PIN the map for the whole gesture (see this function's own doc
    // comment) - only for whatever isn't already manually set, same
    // never-override-an-existing-override rule pinLegend (above) follows.
    const pinMap = {
      ...(layoutInput.overrides.mapScale == null ? { mapScale: layout.mapScale } : {}),
      ...(layoutInput.overrides.mapOffsetX == null ? { mapOffsetX: layout.mapOffsetX } : {}),
      ...(layoutInput.overrides.mapOffsetY == null ? { mapOffsetY: layout.mapOffsetY } : {}),
    };
    const throttled = createFrameThrottled(
      (patch: {
        legendWidth: number;
        legendAlongOffset?: number;
        mapScale?: number;
        mapOffsetX?: number;
        mapOffsetY?: number;
      }) => updateMissionLayout(missionId, patch),
    );

    function valuesFor(moveEvent: PointerEvent): {
      legendWidth: number;
      legendAlongOffset?: number;
      mapScale?: number;
      mapOffsetX?: number;
      mapOffsetY?: number;
    } {
      const bounds = layoutRef.current;
      const width = Math.round(
        clamp(startWidth + (moveEvent.clientX - startX) * signX, bounds.legendMinWidth, bounds.legendMaxWidthBound),
      );
      const patch: {
        legendWidth: number;
        legendAlongOffset?: number;
        mapScale?: number;
        mapOffsetX?: number;
        mapOffsetY?: number;
      } = {
        ...pinMap,
        legendWidth: width,
      };
      if (compensates) {
        // Compensate by how much the legend's RENDERED along-size actually
        // changed as a SIDE EFFECT of the width/column change, not a
        // requested along-size delta (there is none any more - see this
        // function's own doc comment). The box always hugs its content now
        // ("always hug, both axes"), so the along-extent (height for a side
        // legend, width for a horizontal one) can only change when the width
        // drag actually crosses a column-count boundary - re-measuring here
        // (rather than trying to predict the new row count inline) is what
        // stays correct across that snap without duplicating
        // resolveLegendGrid's own column math in this file. Re-measuring
        // legendEl here means this read reflects the previous frame's solve
        // (one frame lagged, same as every other layoutRef-derived bound in
        // this file), which is fine: it converges the same way.
        const rect = legendEl?.getBoundingClientRect();
        // Fallback (rect unavailable, e.g. the very first frame before this
        // gesture's legendEl is found): for a horizontal legend `width` IS
        // the along axis, so the just-requested value is the best available
        // guess; a side legend no longer has any requested along value at
        // all (height isn't dragged), so "no change yet" (startAlongSize) is
        // the only honest fallback there.
        const renderedAlong = rect ? (isSideLegend ? rect.height : rect.width) : isSideLegend ? startAlongSize : width;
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
    const zones = legendZones(mapRect, layout.edgeSpans, legalSides);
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
    // Clamped to the page's own printable MARGIN BOX (LayoutInput.pageMargins,
    // sourced per campaign edition - see missionLayout.ts's own `marginBox`),
    // not raw pageWidth/pageHeight any more - matches the solver's own
    // read-time clamp of diagramPosition exactly, so this handler's local
    // (redundant, immediate-feedback) clamp can never disagree with what the
    // next re-solve renders. Also keeps the diagram clear of the side ribbon,
    // the same as the map(+legend) block's own free drag.
    const { top: marginTop, right: marginRight, bottom: marginBottom, left: marginLeft } = layoutInput.pageMargins;
    const minX = marginLeft;
    const minY = marginTop;
    const maxX = Math.max(minX, layoutInput.pageWidth - marginRight - diagW);
    const maxY = Math.max(minY, layoutInput.pageHeight - marginBottom - diagH);
    const throttled = createFrameThrottled((x: number, y: number) =>
      updateMissionLayout(missionId, { diagramPosition: { x, y } }),
    );

    function positionFor(moveEvent: PointerEvent): [number, number] {
      const x = Math.round(clamp(startX + (moveEvent.clientX - startClientX), minX, maxX));
      const y = Math.round(clamp(startY + (moveEvent.clientY - startClientY), minY, maxY));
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

  // Unconditional now (unlike the old in-flow-only drag, which hid this
  // when the block already filled its leftover .mission-map-section space
  // in every direction) - now that dragging is a free page-relative move
  // (see handleMapMovePointerDown), there's always somewhere new to drag
  // the block to, even one already filling its in-flow budget. Mirrors
  // onDiagramMovePointerDown's own unconditional-whenever-present handle
  // below. Centered hover icon (matching TileDiagramView's own drag
  // affordance) rather than a corner grip - a small dedicated element, not
  // the whole .map-diagram, since that's already the click-to-edit-map
  // target.
  const mapMoveHandle: ReactNode = (
    <span
      className="layout-handle map-move-handle-center no-print"
      onPointerDown={handleMapMovePointerDown}
      onClick={(e) => e.stopPropagation()}
      title="Drag to reposition the map"
    />
  );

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
