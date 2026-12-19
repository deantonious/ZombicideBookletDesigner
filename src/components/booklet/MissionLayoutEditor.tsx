import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import type { LegendPosition } from '../../data/types';
import { MAP_LEGEND_GAP } from './missionLayout';
import { TILE_DIAGRAM_CHIP_PX, type EdgeSpan, type MapSide } from '../map/tileDiagram';
import type { LayoutInput, LayoutResult } from './missionLayout';
import { scaleOf, unscaledRect } from './previewScale';

// Drag-to-slot thickness/gap for the legend's drop zones around the map -
// matches nothing in print.css (this chrome never prints), so these are
// free-standing tuned values rather than derived from any existing
// constant. The required-tiles diagram has no drop zones (see
// handleDiagramMovePointerDown below) - it's a free drag, like a blood
// stain, not a slot-snap.
const ZONE_THICKNESS = 56;
const ZONE_GAP = 10;

/** How far past a side's band (legend thickness + this) the pointer may stray before the legend unsnaps. */
const SNAP_DISTANCE = 60;
/** Another side must beat the current target's pointer distance by this much to take over (anti-flicker). */
const SWITCH_HYSTERESIS = 24;

/** All four corners carry a legend resize grip, attached or free. */
const LEGEND_RESIZE_CORNERS: readonly Corner[] = ['tl', 'tr', 'bl', 'br'];

type LegendTarget = LegendSide | 'free';

const OPPOSITE_SIDE: Record<LegendSide, LegendSide> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

function isHorizontalSide(side: LegendSide): boolean {
  return side === 'top' || side === 'bottom';
}

type LegendSide = Exclude<LegendPosition, 'auto'>;

/** One of the four corners a resize handle can be grabbed from. */
type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** The corner diagonally opposite a given one - the map-resize anchor is
 * always the corner the user did NOT grab (see handleMapResizePointerDown). */
const OPPOSITE_CORNER: Record<Corner, Corner> = {
  tl: 'br',
  tr: 'bl',
  bl: 'tr',
  br: 'tl',
};

/** All four map-resize grips render unconditionally (unlike the legend's
 * two, which depend on legendPosition) - the map can always be grown from
 * any of its own corners regardless of where the legend sits. */
const MAP_RESIZE_CORNERS: readonly Corner[] = ['tl', 'tr', 'bl', 'br'];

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
  activeZone: LegendTarget;
  /** Where the legend would land if released now (page-relative); null when the real legend is the preview. */
  ghost: Rect | null;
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

/** `.map-diagram-scale`'s box, in page-relative coordinates - there's
 * exactly one per page (see MapDiagramView), so this is the one stable
 * reference point every drop zone is measured from. */
function getMapRect(pageEl: HTMLElement | null): Rect | null {
  if (!pageEl) return null;
  const mapEl = pageEl.querySelector('.map-diagram-scale');
  if (!mapEl) return null;
  const s = scaleOf(pageEl);
  const pageBox = unscaledRect(pageEl, s);
  const mapBox = unscaledRect(mapEl, s);
  return {
    left: mapBox.left - pageBox.left,
    top: mapBox.top - pageBox.top,
    width: mapBox.width,
    height: mapBox.height,
  };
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
 * Drop-zone strips for the legal sides, each hugging that side's edge-flush span (missionLayout.ts's edgeSpans,
 * already scaled px) so the preview shows the same along-axis constraint the solver enforces. Rebuilt from a
 * fresh map rect on every pointermove. Sides outside `legalSides` get no zone.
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
  mapId,
  pageRef,
  layout,
  layoutInput,
  legendPosition,
  hasLegend,
  hasDiagram,
  legalSides,
}: {
  missionId: string;
  /** null/undefined = the mission's main map, else an ExtraMap id (layout + legend side are per map). */
  mapId?: string | null;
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
  const setLegendPosition = useCampaignStore((s) => s.setLegendPosition);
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
    const s = scaleOf(pageEl);
    const pageBox = unscaledRect(pageEl, s);
    const anchor = cornerPoint(
      {
        left: pageBox.left + mapRect.left,
        top: pageBox.top + mapRect.top,
        width: mapRect.width,
        height: mapRect.height,
      },
      OPPOSITE_CORNER[corner],
    );
    const startDist = Math.hypot(e.clientX / s - anchor.x, e.clientY / s - anchor.y) || 1;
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
    const ovr = layoutInput.overrides;
    const pinLegend =
      hasLegend && ovr.legendWidth == null && ovr.legendSize == null && ovr.legendFreePosition == null
        ? { legendWidth: layout.legendWidth }
        : null;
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
    const pinnedFloor =
      pinLegend && nativeSpan > 0 ? (isSideLegend ? layout.legendHeight : layout.legendWidth) / nativeSpan : 0;
    const throttled = createFrameThrottled(
      (patch: {
        mapScale: number;
        mapOffsetX: number;
        mapOffsetY: number;
        legendWidth?: number;
        legendAlongOffset?: number;
      }) => updateMissionLayout(missionId, patch, mapId),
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
      const dist = Math.hypot(moveEvent.clientX / s - anchor.x, moveEvent.clientY / s - anchor.y);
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
      if (hasLegend && shift !== 0 && layout.legendPlacement !== 'free') {
        patch.legendAlongOffset = Math.round(
          clamp(startAlongOffset + shift, bounds.legendAlongOffsetMin, bounds.legendAlongOffsetMax),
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
    const s = scaleOf(pageEl);
    const pageBox = unscaledRect(pageEl, s);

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
      const blockEl = target.closest('.map-and-legend');
      const blockBox = blockEl ? unscaledRect(blockEl, s) : null;
      startX = blockBox ? blockBox.left - pageBox.left : 0;
      startY = blockBox ? blockBox.top - pageBox.top : 0;
    }
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const pinScale = layoutInput.overrides.mapScale == null ? { mapScale: layout.mapScale } : null;
    const throttled = createFrameThrottled((x: number, y: number) =>
      updateMissionLayout(missionId, { mapPosition: { x, y }, ...pinScale }, mapId),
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
      const x = Math.round(startX + (moveEvent.clientX - startClientX) / s);
      const y = Math.round(startY + (moveEvent.clientY - startClientY) / s);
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

  /** Freezes the map's current scale/offsets (only the ones not already overridden) so a legend change can't
   * resize or re-centre it. */
  function pinMapOverrides() {
    const ov = layoutInput.overrides;
    const l = layoutRef.current;
    return {
      ...(ov.mapScale == null ? { mapScale: l.mapScale } : {}),
      ...(ov.mapPosition == null && ov.mapOffsetX == null ? { mapOffsetX: l.mapOffsetX } : {}),
      ...(ov.mapPosition == null && ov.mapOffsetY == null ? { mapOffsetY: l.mapOffsetY } : {}),
    };
  }

  /**
   * 2-D corner resize of the legend box (attached or free): writes `legendSize` {w, h} from the legend's live
   * rect, bounds read live from layoutRef. The corner opposite the grabbed one stays put: growing left/up
   * compensates legendAlongOffset (attached) or legendFreePosition (free) by the amount the box grew. An
   * attached legend's near edge stays flush against the map, so for a side legend the horizontal drag grows the
   * box away from the map regardless of which side's corner is held. The map is pinned so it doesn't resize or
   * re-centre. Pointer capture is fine here: nothing remounts when an unsized legend becomes sized.
   */
  function handleLegendCornerResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>, corner: Corner) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startLayout = layoutRef.current;
    const s = scaleOf(pageRef.current ?? target);
    const legendEl = target.closest('.token-legend');
    const legendRect = legendEl ? unscaledRect(legendEl, s) : null;
    const startW = legendRect?.width ?? startLayout.legendWidth;
    const startH = legendRect?.height ?? startLayout.legendHeight;
    const startX = e.clientX;
    const startY = e.clientY;
    const sx = corner === 'tl' || corner === 'bl' ? -1 : 1;
    const sy = corner === 'tl' || corner === 'tr' ? -1 : 1;
    const isFree = startLayout.legendPlacement === 'free' && startLayout.legendFreePosition != null;
    const startFreePos = startLayout.legendFreePosition;
    const startAlongOffset = startLayout.legendAlongOffset;
    const horizontal = isHorizontalSide(legendPosition);
    const pins = pinMapOverrides();
    const throttled = createFrameThrottled((patch: Record<string, unknown>) =>
      updateMissionLayout(missionId, patch, mapId),
    );

    function valuesFor(moveEvent: PointerEvent) {
      const b = layoutRef.current;
      const w = Math.round(
        clamp(
          startW + ((moveEvent.clientX - startX) / s) * sx,
          Math.min(b.legendMinWidth, startW),
          Math.max(b.legendMaxWidthBound, startW),
        ),
      );
      const h = Math.round(
        clamp(
          startH + ((moveEvent.clientY - startY) / s) * sy,
          Math.min(b.legendMinHeight, startH),
          Math.max(b.legendMaxHeightBound, startH),
        ),
      );
      const patch: Record<string, unknown> = { ...pins, legendSize: { w, h } };
      if (isFree && startFreePos) {
        patch.legendFreePosition = {
          x: sx < 0 ? startFreePos.x - (w - startW) : startFreePos.x,
          y: sy < 0 ? startFreePos.y - (h - startH) : startFreePos.y,
        };
      } else if (horizontal ? sx < 0 : sy < 0) {
        patch.legendAlongOffset = Math.round(startAlongOffset - (horizontal ? w - startW : h - startH));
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
   * Move / re-attach / unsnap the legend with one drag. The target is decided from the POINTER relative to the
   * map's current rect (not zone centroids): each legal side scores the pointer's distance beyond its edge
   * (negative inside the map) and the legend targets the best side whose band (legend thickness + SNAP_DISTANCE)
   * the pointer is in, with SWITCH_HYSTERESIS to avoid flicker; outside every band the target is 'free'.
   * - Target = where the legend started (its own side, or free): the real legend follows live (along-offset
   *   slide / free position).
   * - Any other target: nothing is written mid-drag; a dashed ghost previews the landing spot and the drop writes
   *   once (side + along offset from the ghost, or legendFreePosition), pinning the map so it doesn't jump.
   * - A press-release without movement changes nothing.
   * Window listeners, no pointer capture: the legend remounts into a different wrapper when it goes free or
   * attached (same gotcha as handleMapMovePointerDown).
   */
  function handleLegendMovePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const pageEl = pageRef.current;
    const legendEl = e.currentTarget.closest('.token-legend');
    if (!pageEl || !legendEl || !getMapRect(pageEl)) return;
    const startLayout = layoutRef.current;
    const startSide: LegendSide | null = startLayout.legendPlacement === 'free' ? null : legendPosition;
    const startTarget: LegendTarget = startSide ?? 'free';
    const s = scaleOf(pageEl);
    const lb = unscaledRect(legendEl, s);
    const startW = lb.width;
    const startH = lb.height;
    const grabFx = startW > 0 ? (e.clientX / s - lb.left) / startW : 0.5;
    const grabFy = startH > 0 ? (e.clientY / s - lb.top) / startH : 0.5;
    const startHorizontal = startSide ? isHorizontalSide(startSide) : startW > startH;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startAlongOffset = startLayout.legendAlongOffset;
    const hadBoxSize = startLayout.legendBoxSize;
    const pins = pinMapOverrides();
    const sides = [...new Set<LegendSide>([...(startSide ? [startSide] : []), ...(legalSides as LegendSide[])])];
    let target: LegendTarget = startTarget;
    let moved = false;
    const throttled = createFrameThrottled((patch: Record<string, unknown>) => {
      if (target === startTarget) updateMissionLayout(missionId, patch, mapId);
    });

    /** Legend box dimensions if it lands on `t` (w/h swap when the orientation changes). */
    function dimsFor(t: LegendTarget) {
      const horizontal = t === 'free' ? startHorizontal : isHorizontalSide(t);
      return horizontal === startHorizontal ? { w: startW, h: startH } : { w: startH, h: startW };
    }

    function evaluate(ev: PointerEvent) {
      const el = pageRef.current;
      const mr = el ? getMapRect(el) : null;
      if (!el || !mr) return null;
      const curScale = scaleOf(el);
      const pb = unscaledRect(el, curScale);
      const px = ev.clientX / curScale - pb.left;
      const py = ev.clientY / curScale - pb.top;
      const right = mr.left + mr.width;
      const bottom = mr.top + mr.height;
      const dist: Record<LegendSide, number> = {
        right: px - right,
        left: mr.left - px,
        bottom: py - bottom,
        top: mr.top - py,
      };
      const inBand = sides.filter((s) => {
        const d = dimsFor(s);
        const horizontal = isHorizontalSide(s);
        const alongOutside = horizontal ? Math.max(0, mr.left - px, px - right) : Math.max(0, mr.top - py, py - bottom);
        // The pointer must not be beyond the map's opposite edge either (far on the wrong side of the map).
        if (dist[OPPOSITE_SIDE[s]] > 0) return false;
        return (
          dist[s] <= (horizontal ? d.h : d.w) + SNAP_DISTANCE &&
          alongOutside <= SNAP_DISTANCE + (s === startSide ? (horizontal ? d.w : d.h) : 0)
        );
      });
      let next: LegendTarget = 'free';
      if (inBand.length > 0) {
        const best = inBand.reduce((a, c) => (dist[c] > dist[a] ? c : a));
        next =
          target !== 'free' && inBand.includes(target) && dist[best] <= dist[target] + SWITCH_HYSTERESIS
            ? target
            : best;
      }
      const d = dimsFor(next);
      const gx = grabFx * d.w;
      const gy = grabFy * d.h;
      let ghost: Rect;
      if (next === 'free') ghost = { left: px - gx, top: py - gy, width: d.w, height: d.h };
      else if (next === 'right')
        ghost = {
          left: right + MAP_LEGEND_GAP,
          top: py - gy,
          width: d.w,
          height: d.h,
        };
      else if (next === 'left')
        ghost = {
          left: mr.left - MAP_LEGEND_GAP - d.w,
          top: py - gy,
          width: d.w,
          height: d.h,
        };
      else if (next === 'bottom')
        ghost = {
          left: px - gx,
          top: bottom + MAP_LEGEND_GAP,
          width: d.w,
          height: d.h,
        };
      else
        ghost = {
          left: px - gx,
          top: mr.top - MAP_LEGEND_GAP - d.h,
          width: d.w,
          height: d.h,
        };
      return { next, ghost, mapRect: mr, px, py, gx, gy };
    }

    /** The live (non-ghost) write for the start target: along slide, or free-position follow. */
    function liveValuesFor(ev: PointerEvent, info: { px: number; py: number; gx: number; gy: number }) {
      if (startSide) {
        const b = layoutRef.current;
        const delta = (isHorizontalSide(startSide) ? ev.clientX - startClientX : ev.clientY - startClientY) / s;
        return {
          legendAlongOffset: Math.round(
            clamp(startAlongOffset + delta, b.legendAlongOffsetMin, b.legendAlongOffsetMax),
          ),
        };
      }
      return {
        legendFreePosition: {
          x: Math.round(info.px - info.gx),
          y: Math.round(info.py - info.gy),
        },
      };
    }

    function handleMove(moveEvent: PointerEvent) {
      if (!moved && Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY) < 3) return;
      moved = true;
      const info = evaluate(moveEvent);
      if (!info) return;
      target = info.next;
      const live = target === startTarget;
      setActiveDrag({
        zones: legendZones(info.mapRect, layoutRef.current.edgeSpans, legalSides),
        activeZone: target,
        ghost: live ? null : info.ghost,
      });
      if (live) throttled.call(liveValuesFor(moveEvent, info));
    }
    function handleUp(upEvent: PointerEvent) {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setActiveDrag(null);
      if (!moved) return;
      const info = evaluate(upEvent);
      if (!info) return;
      target = info.next;
      if (target === startTarget) {
        throttled.flush(liveValuesFor(upEvent, info));
        return;
      }
      const { ghost, mapRect } = info;
      if (target === 'free') {
        updateMissionLayout(
          missionId,
          {
            legendFreePosition: {
              x: Math.round(ghost.left),
              y: Math.round(ghost.top),
            },
            legendAlongOffset: undefined,
            // Pin the rendered box so it keeps its size when it detaches.
            ...(hadBoxSize
              ? {}
              : {
                  legendSize: { w: Math.round(startW), h: Math.round(startH) },
                }),
            ...pins,
          },
          mapId,
        );
        return;
      }
      const horizontal = isHorizontalSide(target);
      const swapped = horizontal !== startHorizontal;
      setLegendPosition(missionId, target, mapId);
      updateMissionLayout(
        missionId,
        {
          legendFreePosition: undefined,
          legendAlongOffset: Math.round(horizontal ? ghost.left - mapRect.left : ghost.top - mapRect.top),
          legendWidth: undefined,
          legendHeight: undefined,
          ...(hadBoxSize && swapped
            ? {
                legendSize: {
                  w: Math.round(ghost.width),
                  h: Math.round(ghost.height),
                },
              }
            : {}),
          ...pins,
        },
        mapId,
      );
    }
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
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
    const s = scaleOf(pageEl);
    const pageBox = unscaledRect(pageEl, s);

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
      const diagramBox = unscaledRect(target, s);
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
      updateMissionLayout(missionId, { diagramPosition: { x, y } }, mapId),
    );

    function positionFor(moveEvent: PointerEvent): [number, number] {
      const x = Math.round(clamp(startX + (moveEvent.clientX - startClientX) / s, minX, maxX));
      const y = Math.round(clamp(startY + (moveEvent.clientY - startClientY) / s, minY, maxY));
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

  // Four corner grips (2-D resize) plus the centre move handle, for attached and free legends alike.
  const legendEditHandles: ReactNode = hasLegend ? (
    <>
      {LEGEND_RESIZE_CORNERS.map((corner) => (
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
        title="Drag to move, re-attach or unsnap the legend"
      />
    </>
  ) : null;

  const onDiagramMovePointerDown = hasDiagram ? handleDiagramMovePointerDown : undefined;

  const dropZoneOverlay: ReactNode = activeDrag ? (
    <>
      {activeDrag.zones.map((zone) => (
        <div
          key={zone.kind}
          className={`layout-drop-zone no-print${zone.kind === activeDrag.activeZone ? ' active' : ''}`}
          style={{
            left: zone.rect.left,
            top: zone.rect.top,
            width: zone.rect.width,
            height: zone.rect.height,
          }}
        />
      ))}
      {activeDrag.ghost && (
        <div
          className="layout-legend-ghost no-print"
          style={{
            left: activeDrag.ghost.left,
            top: activeDrag.ghost.top,
            width: activeDrag.ghost.width,
            height: activeDrag.ghost.height,
          }}
        />
      )}
    </>
  ) : null;

  return {
    mapResizeHandle,
    mapMoveHandle,
    legendEditHandles,
    onDiagramMovePointerDown,
    dropZoneOverlay,
  };
}
