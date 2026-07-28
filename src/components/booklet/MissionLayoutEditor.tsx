import { useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import type { LegendPosition } from '../../data/types';
import { TILE_DIAGRAM_CHIP_PX } from '../map/tileDiagram';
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

function legendZones(mapRect: Rect): DropZone<LegendSide>[] {
  return [
    {
      kind: 'right',
      rect: { left: mapRect.left + mapRect.width + ZONE_GAP, top: mapRect.top, width: ZONE_THICKNESS, height: mapRect.height },
    },
    {
      kind: 'left',
      rect: { left: mapRect.left - ZONE_GAP - ZONE_THICKNESS, top: mapRect.top, width: ZONE_THICKNESS, height: mapRect.height },
    },
    {
      kind: 'bottom',
      rect: { left: mapRect.left, top: mapRect.top + mapRect.height + ZONE_GAP, width: mapRect.width, height: ZONE_THICKNESS },
    },
    {
      kind: 'top',
      rect: { left: mapRect.left, top: mapRect.top - ZONE_GAP - ZONE_THICKNESS, width: mapRect.width, height: ZONE_THICKNESS },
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

  function handleMapResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pageEl = pageRef.current;
    const mapRect = getMapRect(pageEl);
    if (!pageEl || !mapRect) return;
    target.setPointerCapture(e.pointerId);
    const pageBox = pageEl.getBoundingClientRect();
    // Radial resize pivoted on the map's own top-left corner (where
    // MapDiagramView anchors it), not its center - the map grows down-right
    // from that fixed point, same reasoning StainSelectionHandles applies
    // to a stain's center.
    const corner = { x: pageBox.left + mapRect.left, y: pageBox.top + mapRect.top };
    const startDist = Math.hypot(e.clientX - corner.x, e.clientY - corner.y) || 1;
    const startScale = layout.mapScale;
    const throttled = createFrameThrottled((scale: number) => updateMissionLayout(missionId, { mapScale: scale }));

    function scaleFor(moveEvent: PointerEvent) {
      const dist = Math.hypot(moveEvent.clientX - corner.x, moveEvent.clientY - corner.y);
      return round3(clamp(startScale * (dist / startDist), layout.minMapScale, layout.maxMapScale));
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(scaleFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(scaleFor(upEvent));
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
   * mapOffsetXMax/YMax) - stays within .mission-map-section the whole time
   * (never a free page-relative drag like the diagram's), since the block's
   * own leftover space is already exactly "however much room is unused
   * there." Meaningful for every legendPosition now, not just 'top' - for
   * 'top' specifically, the horizontal component also feeds
   * legendColumnGapSide's proximity check (see missionLayout.ts), so
   * dragging toward a column's edge can dock the legend into that column's
   * gap.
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
    const maxOffsetX = layout.mapOffsetXMax;
    const maxOffsetY = layout.mapOffsetYMax;
    const throttled = createFrameThrottled((offsetX: number, offsetY: number) =>
      updateMissionLayout(missionId, { mapOffsetX: offsetX, mapOffsetY: offsetY }),
    );

    function offsetFor(moveEvent: PointerEvent): [number, number] {
      const x = Math.round(clamp(startOffsetX + (moveEvent.clientX - startClientX), 0, maxOffsetX));
      const y = Math.round(clamp(startOffsetY + (moveEvent.clientY - startClientY), 0, maxOffsetY));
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
   * Single diagonal drag setting legendWidth+legendHeight together (see
   * missionLayout.ts's legendHeightOverride) - width alone already picks
   * the fewest rows possible for a given width (columns capped only by
   * width budget, not entry count), so height is the only lever that can
   * ask for fewer, narrower columns (more rows) than width alone would; the
   * corner sits at whichever edge pair faces away from the map, matching
   * handleLegendWidthPointerDown's width sign for that axis and adding the
   * same idea for height - it always grows away from the map (down for
   * every position except 'top', whose legend sits above the map instead of
   * beside/below it).
   */
  function handleLegendCornerResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const legendRect = target.closest('.token-legend')?.getBoundingClientRect();
    const startWidth = legendRect?.width ?? layout.legendMaxWidth ?? layout.legendMinWidth;
    const startHeight = legendRect?.height ?? layout.legendMinHeight;
    const startX = e.clientX;
    const startY = e.clientY;
    const signX = legendPosition === 'left' ? -1 : 1;
    const signY = legendPosition === 'top' ? -1 : 1;
    const throttled = createFrameThrottled((width: number, height: number) =>
      updateMissionLayout(missionId, { legendWidth: width, legendHeight: height }),
    );

    function sizeFor(moveEvent: PointerEvent): [number, number] {
      const width = Math.round(
        clamp(startWidth + (moveEvent.clientX - startX) * signX, layout.legendMinWidth, layout.legendMaxWidthBound),
      );
      const height = Math.round(
        clamp(startHeight + (moveEvent.clientY - startY) * signY, layout.legendMinHeight, layout.legendMaxHeightBound),
      );
      return [width, height];
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(...sizeFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(...sizeFor(upEvent));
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
    const zones = legendZones(mapRect);
    setActiveDrag({ zones, activeZone: legendPosition });

    const isHorizontal = legendPosition === 'top' || legendPosition === 'bottom';
    const startAlongOffset = layout.legendAlongOffset;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const alongMax = layout.legendAlongOffsetMax;
    const throttled = createFrameThrottled((alongOffset: number) =>
      updateMissionLayout(missionId, { legendAlongOffset: alongOffset }),
    );

    function alongOffsetFor(moveEvent: PointerEvent): number {
      const delta = isHorizontal ? moveEvent.clientX - startClientX : moveEvent.clientY - startClientY;
      return Math.round(clamp(startAlongOffset + delta, 0, alongMax));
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
        updateMissionLayout(missionId, { legendAlongOffset: undefined });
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

  const mapResizeHandle: ReactNode = (
    <span
      className="layout-handle map-resize-handle no-print"
      onPointerDown={handleMapResizePointerDown}
      onClick={(e) => e.stopPropagation()}
    />
  );

  // Only shown where dragging it can do anything: some leftover space in
  // at least one axis to move into (see missionLayout.ts's
  // mapOffsetXMax/mapOffsetYMax) - a block already filling the available
  // space in both axes has nowhere to go. Centered hover icon (matching
  // TileDiagramView's own drag affordance) rather than a corner grip - a
  // small dedicated element, not the whole .map-diagram, since that's
  // already the click-to-edit-map target.
  const mapMoveHandle: ReactNode =
    layout.mapOffsetXMax > 0 || layout.mapOffsetYMax > 0 ? (
      <span
        className="layout-handle map-move-handle-center no-print"
        onPointerDown={handleMapMovePointerDown}
        onClick={(e) => e.stopPropagation()}
        title="Drag to reposition the map"
      />
    ) : null;

  const legendCornerClass =
    legendPosition === 'left' ? 'corner-bl' : legendPosition === 'top' ? 'corner-tr' : 'corner-br';

  const legendEditHandles: ReactNode = hasLegend ? (
    <>
      <span
        className={`layout-handle legend-corner-resize-handle no-print ${legendCornerClass}`}
        onPointerDown={handleLegendCornerResizePointerDown}
        onClick={(e) => e.stopPropagation()}
        title="Drag to resize the legend"
      />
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
