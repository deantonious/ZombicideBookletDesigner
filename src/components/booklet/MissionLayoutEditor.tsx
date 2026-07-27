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
   * Horizontal-only drag repositioning the map+legend row within its own
   * leftover width (see missionLayout.ts's mapOffsetX/mapOffsetXMax) -
   * unlike the diagram's free drag, this never leaves the row's flow or
   * touches vertical position, since the only thing dragging the map is
   * *for* is nudging it toward the left/right bound so a 'top' legend can
   * dock against that same edge (legendColumnGapSide) - a 2D free
   * position wouldn't add anything a 1D one doesn't already give here, and
   * would reopen the "does this overlap the text columns" question the
   * diagram's free placement had to solve for.
   */
  function handleMapMovePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startOffsetX = layout.mapOffsetX;
    const startClientX = e.clientX;
    const maxOffsetX = layout.mapOffsetXMax;
    const throttled = createFrameThrottled((offsetX: number) => updateMissionLayout(missionId, { mapOffsetX: offsetX }));

    function offsetFor(moveEvent: PointerEvent) {
      return Math.round(clamp(startOffsetX + (moveEvent.clientX - startClientX), 0, maxOffsetX));
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(offsetFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(offsetFor(upEvent));
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  function handleLegendWidthPointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const legendEl = target.closest('.token-legend');
    const startWidth = legendEl?.getBoundingClientRect().width ?? layout.legendMaxWidth ?? layout.legendMinWidth;
    const startX = e.clientX;
    // pos-left's outer (draggable) edge is the legend's left edge - dragging
    // left widens it there, the opposite sign from every other position,
    // where the outer edge is on the right.
    const sign = legendPosition === 'left' ? -1 : 1;
    const throttled = createFrameThrottled((width: number) => updateMissionLayout(missionId, { legendWidth: width }));

    function widthFor(moveEvent: PointerEvent) {
      const dx = (moveEvent.clientX - startX) * sign;
      return Math.round(clamp(startWidth + dx, layout.legendMinWidth, layout.legendMaxWidthBound));
    }
    function handleMove(moveEvent: PointerEvent) {
      throttled.call(widthFor(moveEvent));
    }
    function handleUp(upEvent: PointerEvent) {
      throttled.flush(widthFor(upEvent));
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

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

    function handleMove(moveEvent: PointerEvent) {
      const x = moveEvent.clientX - pageBox.left;
      const y = moveEvent.clientY - pageBox.top;
      setActiveDrag({ zones, activeZone: pickZone(zones, x, y).kind });
    }
    function handleUp(upEvent: PointerEvent) {
      const x = upEvent.clientX - pageBox.left;
      const y = upEvent.clientY - pageBox.top;
      const zone = pickZone(zones, x, y);
      updateMissionMeta(missionId, { legendPosition: zone.kind });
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

  // Only shown where dragging it can do anything: legendPosition 'top' (see
  // missionLayout.ts's mapOffsetX gate) with actual leftover row width to
  // move into - a map already filling the row has nowhere to go.
  const mapMoveHandle: ReactNode =
    legendPosition === 'top' && layout.mapOffsetXMax > 0 ? (
      <span
        className="layout-handle move-handle map-move-handle no-print"
        onPointerDown={handleMapMovePointerDown}
        onClick={(e) => e.stopPropagation()}
      />
    ) : null;

  const legendEditHandles: ReactNode = hasLegend ? (
    <>
      <span
        className={`layout-handle legend-width-handle no-print ${legendPosition === 'left' ? 'edge-left' : 'edge-right'}`}
        onPointerDown={handleLegendWidthPointerDown}
        onClick={(e) => e.stopPropagation()}
      />
      <span
        className="layout-handle move-handle no-print"
        onPointerDown={handleLegendMovePointerDown}
        onClick={(e) => e.stopPropagation()}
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
