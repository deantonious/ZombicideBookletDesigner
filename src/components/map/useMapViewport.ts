import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Point, type Canvas } from 'fabric';
import { GRID_SIZE, MAP_CANVAS_SIZE } from '../../data/mapGeometry';
import type { MapState } from '../../data/types';

/** Zoom (world px -> screen px) used as "100%" and as the cap when fitting. */
export const DEFAULT_EDITOR_ZOOM = 1.5;
export const MIN_EDITOR_ZOOM = 0.15;
export const MAX_EDITOR_ZOOM = 3;
const FIT_PADDING_CELLS = 0.5;
const BUTTON_ZOOM_STEP = 1.25;

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
}

interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** World-px bounding box of what the map shows (tile cells + token points);
 * the old 5x5 board area when the map is empty. */
export function mapContentBounds(map: MapState | undefined): WorldBounds {
  const tiles = map?.tiles ?? [];
  if (tiles.length === 0) return { minX: 0, minY: 0, maxX: MAP_CANVAS_SIZE, maxY: MAP_CANVAS_SIZE };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of tiles) {
    minX = Math.min(minX, t.gridX * GRID_SIZE);
    minY = Math.min(minY, t.gridY * GRID_SIZE);
    maxX = Math.max(maxX, (t.gridX + 1) * GRID_SIZE);
    maxY = Math.max(maxY, (t.gridY + 1) * GRID_SIZE);
  }
  for (const tok of map?.tokens ?? []) {
    minX = Math.min(minX, tok.x);
    minY = Math.min(minY, tok.y);
    maxX = Math.max(maxX, tok.x);
    maxY = Math.max(maxY, tok.y);
  }
  return { minX, minY, maxX, maxY };
}

const clampZoom = (z: number) => Math.min(MAX_EDITOR_ZOOM, Math.max(MIN_EDITOR_ZOOM, z));

// Plain background fill behind the tiles (no grid lines - removed at the
// user's request; the whole viewport is placeable, so no hint is needed).
function drawBackground(canvas: Canvas, ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = '#f2f0ea';
  ctx.fillRect(0, 0, canvas.getWidth(), canvas.getHeight());
  ctx.restore();
}

/**
 * Pan / zoom / fit for the editor's Fabric canvas (see map-editor.md,
 * "Viewport"). The canvas element fills the viewport div; the view is Fabric's
 * viewportTransform, always changed through zoomToPoint/setViewportTransform
 * (they refresh object coords) and mirrored into React state for the HTML
 * overlays, the picker's drag ghost and the zoom label. Reads of the CURRENT
 * view for coordinate math should use `getView()` (straight from Fabric).
 */
export function useMapViewport(
  canvasRef: RefObject<Canvas | null>,
  canvasEl: HTMLCanvasElement | null,
  viewportRef: RefObject<HTMLDivElement | null>,
  viewportSize: { width: number; height: number } | null,
  map: MapState | undefined,
) {
  const [view, setView] = useState<ViewState>({ zoom: DEFAULT_EDITOR_ZOOM, panX: 0, panY: 0 });
  const mapRef = useRef(map);
  mapRef.current = map;
  const sizeRef = useRef(viewportSize);
  sizeRef.current = viewportSize;
  const fittedSizeRef = useRef<{ width: number; height: number } | null>(null);

  const sync = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const v = canvas.viewportTransform;
    setView((prev) => (prev.zoom === v[0] && prev.panX === v[4] && prev.panY === v[5] ? prev : { zoom: v[0], panX: v[4], panY: v[5] }));
  }, [canvasRef]);

  const viewRef = useRef(view);
  viewRef.current = view;
  const getView = useCallback((): ViewState => {
    const v = canvasRef.current?.viewportTransform;
    return v ? { zoom: v[0], panX: v[4], panY: v[5] } : viewRef.current;
  }, [canvasRef]);

  const zoomAt = useCallback(
    (x: number, y: number, factor: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.zoomToPoint(new Point(x, y), clampZoom(canvas.viewportTransform[0] * factor));
      sync();
    },
    [canvasRef, sync],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const size = sizeRef.current;
      if (size) zoomAt(size.width / 2, size.height / 2, factor);
    },
    [zoomAt],
  );

  const fit = useCallback(() => {
    const canvas = canvasRef.current;
    const size = sizeRef.current;
    if (!canvas || !size) return;
    const b = mapContentBounds(mapRef.current);
    const pad = FIT_PADDING_CELLS * GRID_SIZE;
    const bw = b.maxX - b.minX + pad * 2;
    const bh = b.maxY - b.minY + pad * 2;
    const z = clampZoom(Math.min(size.width / bw, size.height / bh, DEFAULT_EDITOR_ZOOM));
    const panX = (size.width - (b.maxX - b.minX) * z) / 2 - b.minX * z;
    const panY = (size.height - (b.maxY - b.minY) * z) / 2 - b.minY * z;
    canvas.setViewportTransform([z, 0, 0, z, panX, panY]);
    sync();
  }, [canvasRef, sync]);

  // Canvas size follows the viewport; the first measurement fits, later ones
  // keep the world point at the viewport centre fixed. Its own effect - the
  // creation/reconcile effects in useFabricCanvas must not depend on size.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !viewportSize) return;
    canvas.setDimensions({ width: viewportSize.width, height: viewportSize.height });
    const prev = fittedSizeRef.current;
    fittedSizeRef.current = viewportSize;
    if (!prev) {
      fit();
      return;
    }
    const v = [...canvas.viewportTransform] as typeof canvas.viewportTransform;
    v[4] += (viewportSize.width - prev.width) / 2;
    v[5] += (viewportSize.height - prev.height) / 2;
    canvas.setViewportTransform(v);
    sync();
  }, [canvasRef, canvasEl, viewportSize, fit, sync]);

  // Background fill + panning cursor/drag on empty canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.defaultCursor = 'grab';
    let panning: { x: number; y: number } | null = null;
    const setCursor = (grabbing: boolean) => {
      canvas.defaultCursor = grabbing ? 'grabbing' : 'grab';
      canvas.upperCanvasEl.style.cursor = canvas.defaultCursor;
    };
    const onBefore = ({ ctx }: { ctx: CanvasRenderingContext2D }) => drawBackground(canvas, ctx);
    const onDown = (opt: { target?: unknown; e: Event }) => {
      if (opt.target) return;
      const e = opt.e as MouseEvent;
      if (e.button !== undefined && e.button !== 0) return;
      panning = { x: e.clientX, y: e.clientY };
      setCursor(true);
    };
    const onMove = (opt: { e: Event }) => {
      if (!panning) return;
      const e = opt.e as MouseEvent;
      canvas.relativePan(new Point(e.clientX - panning.x, e.clientY - panning.y));
      panning = { x: e.clientX, y: e.clientY };
      sync();
    };
    const onUp = () => {
      if (!panning) return;
      panning = null;
      setCursor(false);
    };
    canvas.on('before:render', onBefore);
    canvas.on('mouse:down', onDown);
    canvas.on('mouse:move', onMove);
    canvas.on('mouse:up', onUp);
    canvas.requestRenderAll();
    return () => {
      canvas.off('before:render', onBefore);
      canvas.off('mouse:down', onDown);
      canvas.off('mouse:move', onMove);
      canvas.off('mouse:up', onUp);
    };
  }, [canvasRef, canvasEl, sync]);

  // Wheel zoom around the cursor + middle-button pan, at DOM level on the
  // viewport so they also work over the sector overlay.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, 0.999 ** e.deltaY);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault(); // no browser autoscroll
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      let last = { x: e.clientX, y: e.clientY };
      const canvas = canvasRef.current;
      if (canvas) canvas.upperCanvasEl.style.cursor = 'grabbing';
      const move = (ev: PointerEvent) => {
        canvasRef.current?.relativePan(new Point(ev.clientX - last.x, ev.clientY - last.y));
        last = { x: ev.clientX, y: ev.clientY };
        sync();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        const c = canvasRef.current;
        if (c) c.upperCanvasEl.style.cursor = c.defaultCursor;
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('mousedown', onMouseDown, true);
    el.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('mousedown', onMouseDown, true);
      el.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [viewportRef, canvasRef, zoomAt, sync]);

  // Keyboard: + / = zoom in, - zoom out, 0 fit.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === '+' || e.key === '=') zoomBy(BUTTON_ZOOM_STEP);
      else if (e.key === '-') zoomBy(1 / BUTTON_ZOOM_STEP);
      else if (e.key === '0') fit();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomBy, fit]);

  return {
    view,
    getView,
    fit,
    zoomIn: () => zoomBy(BUTTON_ZOOM_STEP),
    zoomOut: () => zoomBy(1 / BUTTON_ZOOM_STEP),
  };
}
