import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { mapById } from '../../data/extraMaps';
import { useFabricCanvas, MAP_CANVAS_SIZE, EDITOR_ZOOM } from './useFabricCanvas';
import { clampPointToTiles, tileOverlaps } from './tileDiagram';
import { brushCellAt, sectorContainsCell, sectorLabelPoint } from './sectorGeometry';
import { SectorOverlay } from './SectorOverlay';
import { SectorPanel } from './SectorPanel';
import { useAppSettingsStore } from '../../store/appSettingsStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { snapGridCoord } from '../../data/mapGeometry';
import type { MapSector, PlacedTile, SectorRect } from '../../data/types';
import { TilePicker, PICKER_DRAG_MIME, type PickerDragPayload } from './TilePicker';
import { GameSelectorRow } from './GameSelectorRow';
import { gameAndExpansionForTile, useGameSelector } from './useGameSelector';
import { useContainerSize } from './useContainerSize';

interface ActiveSelection {
  zcbId: string;
  zcbKind: 'tile' | 'token';
}

export interface MapEditorHandle {
  clear: () => void;
  deleteSelected: () => void;
}

// The canvas's own backing resolution (see EDITOR_ZOOM's doc comment) -
// fixed regardless of viewport size, so it never blurs. The *displayed*
// size is fit to the modal's canvas column via a CSS transform on Fabric's
// own wrapper div (see the scale-box below), never upscaled past this
// native size since that's already the sharpest it renders.
const NATIVE_CANVAS_SIZE = MAP_CANVAS_SIZE * EDITOR_ZOOM;
// Not a "don't shrink further than usable" UX floor - the canvas column is
// flex: 1 with min-height: 0 (see .map-canvas-viewport), so it always
// reports the modal's true remaining space and the canvas should always
// fully fit it. This is only a divide-by-zero/degenerate-box safety net
// for the one frame before the first ResizeObserver measurement, or an
// absurdly small window - a real UX floor would make the scale-box bigger
// than its flex container and get silently clipped by overflow: hidden
// instead of visibly shrinking, which was caught by a throwaway Playwright
// measurement showing exactly this at a 900x600 window.
const MIN_CANVAS_SCALE = 0.05;

const NO_SECTORS: MapSector[] = [];
const cellKey = (c: SectorRect) => `${c.x},${c.y},${c.w},${c.h}`;

export const MapEditor = forwardRef<MapEditorHandle, { missionId: string; sectorMode: boolean; mapId?: string | null }>(function MapEditor(
  { missionId, sectorMode, mapId = null },
  ref,
) {
  const { t } = useTranslation();
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  // sectorMode (toggled from MapEditModal's footer button) puts
  // SectorOverlay on top of the canvas in capture mode and turns Fabric's
  // hit testing off (see useFabricCanvas's `interactive`).
  const [activeSectorId, setActiveSectorId] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<SectorRect | null>(null);
  const [labelDrag, setLabelDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  // Gesture state lives in refs: it changes on every pointermove and must
  // not re-render (or be stale inside the handlers).
  const paintRef = useRef<{ mode: 'add' | 'remove'; seen: Set<string> } | null>(null);
  const labelDragRef = useRef<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const sectorGridDivisions = useAppSettingsStore((s) => s.sectorGridDivisions);
  const { activeGame, setActiveGame, activeExpansion, setActiveExpansion, selectGameAndExpansion } =
    useGameSelector();
  // Clicking a placed tile on the canvas jumps the browser column to that
  // tile's own source game/expansion tabs, so its neighbors/replacements
  // are immediately browsable instead of needing to be hunted down by hand
  // across 7 games' worth of tabs.
  const handleTileSelected = useCallback(
    (tileName: string) => {
      const location = gameAndExpansionForTile(tileName);
      if (location) selectGameAndExpansion(location.game, location.expansion);
    },
    [selectGameAndExpansion],
  );
  const canvasRef = useFabricCanvas(canvasEl, missionId, handleTileSelected, !sectorMode, mapId);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scaleBoxRef = useRef<HTMLDivElement | null>(null);
  const viewportSize = useContainerSize(viewportRef);
  // Shrink-to-fit only - never grows past the canvas's own native
  // resolution (scale 1) even if the modal has room to spare, and never
  // shrinks below a usable floor. Fabric's pointer math already accounts
  // for a CSS-scaled canvas element (Canvas._getPointerImpl multiplies by
  // canvas.width / boundingClientRect.width), so drag/rotate/click stay
  // accurate at any scale - no changes needed in useFabricCanvas.ts.
  const rawScale = viewportSize
    ? Math.min(1, viewportSize.width / NATIVE_CANVAS_SIZE, viewportSize.height / NATIVE_CANVAS_SIZE)
    : 1;
  const canvasScale = Math.max(rawScale, MIN_CANVAS_SCALE);
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const clearMap = useCampaignStore((s) => s.clearMap);
  const removeTile = useCampaignStore((s) => s.removeTile);
  const removeToken = useCampaignStore((s) => s.removeToken);
  const addTile = useCampaignStore((s) => s.addTile);
  const addToken = useCampaignStore((s) => s.addToken);
  const addSector = useCampaignStore((s) => s.addSector);
  const paintSectorCell = useCampaignStore((s) => s.paintSectorCell);
  const setSectorLabelPosition = useCampaignStore((s) => s.setSectorLabelPosition);
  // The map being edited (null = main map) - see extra-maps.md.
  const map = mission ? mapById(mission, mapId) : undefined;
  const sectors = map?.sectors ?? NO_SECTORS;
  // Deleted/never-set active id falls back to the first sector.
  const effectiveActiveId = sectors.some((sec) => sec.id === activeSectorId) ? activeSectorId : (sectors[0]?.id ?? null);
  const [isDragOver, setIsDragOver] = useState(false);

  const deleteSelected = useCallback(() => {
    const active = canvasRef.current?.getActiveObject() as unknown as Partial<ActiveSelection> | undefined;
    if (!active?.zcbId || !active.zcbKind) return;
    if (active.zcbKind === 'tile') removeTile(missionId, active.zcbId, mapId);
    else removeToken(missionId, active.zcbId, mapId);
    canvasRef.current?.discardActiveObject();
  }, [missionId, mapId, removeTile, removeToken, canvasRef]);

  useImperativeHandle(
    ref,
    () => ({
      clear: () => clearMap(missionId, mapId),
      deleteSelected,
    }),
    [missionId, mapId, clearMap, deleteSelected],
  );

  // Del/Backspace (labeled "Supr" on Spanish keyboards - same key, same
  // KeyboardEvent.key value regardless of layout) deletes whatever's
  // selected on the canvas, mirroring the Delete-key handling FloatingToolbars
  // already has for blood stains/artwork - same INPUT/TEXTAREA/SELECT guard
  // so it doesn't fire while e.g. the Legend Position <select> has focus.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      // Sector mode: the canvas is inert (and its selection was discarded),
      // so Delete must not remove a tile the user can't even see selected.
      if (sectorMode) return;
      e.preventDefault();
      deleteSelected();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteSelected, sectorMode]);

  // Pointer position -> world px, via the scale-box's rendered footprint
  // (same conversion as handleDrop).
  function pointerToWorld(e: ReactPointerEvent<Element>) {
    const rect = scaleBoxRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const totalZoom = EDITOR_ZOOM * canvasScale;
    return { x: (e.clientX - rect.left) / totalZoom, y: (e.clientY - rect.top) / totalZoom };
  }

  function paintAt(world: { x: number; y: number }, sectorId: string) {
    const gesture = paintRef.current;
    if (!gesture || !map) return;
    const cell = brushCellAt(map.tiles, world.x, world.y, sectorGridDivisions);
    if (!cell) return;
    const key = cellKey(cell);
    if (gesture.seen.has(key)) return;
    gesture.seen.add(key);
    paintSectorCell(missionId, sectorId, cell, gesture.mode, mapId);
  }

  function handleSectorPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || !map) return;
    const world = pointerToWorld(e);
    if (!world) return;
    // Dragging the ACTIVE sector's label grip moves its label (store written
    // on pointerup). closest(): the hit target is the grip's circle or glyph.
    const labelId = (e.target as Element).closest?.('[data-sector-id]')?.getAttribute('data-sector-id');
    const labelSector = labelId && labelId === effectiveActiveId ? sectors.find((sec) => sec.id === labelId) : null;
    const labelPoint = labelSector ? sectorLabelPoint(labelSector) : null;
    if (labelSector && labelPoint) {
      e.currentTarget.setPointerCapture(e.pointerId);
      labelDragRef.current = { id: labelSector.id, dx: labelPoint.x - world.x, dy: labelPoint.y - world.y, ...labelPoint };
      setLabelDrag({ id: labelSector.id, ...labelPoint });
      return;
    }
    const cell = brushCellAt(map.tiles, world.x, world.y, sectorGridDivisions);
    if (!cell) return;
    // No sector yet: the first paint creates one.
    let sectorId = effectiveActiveId;
    if (!sectorId) {
      sectorId = addSector(missionId, t('sectors.defaultPrefix'), mapId);
      setActiveSectorId(sectorId);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    // Read the store fresh: the sector may have just been created.
    const current = (() => { const st = useCampaignStore.getState().campaign; const m = st.missions.find((x) => x.id === missionId); return m ? mapById(m, mapId) : undefined; })()?.sectors?.find((sec) => sec.id === sectorId);
    paintRef.current = { mode: current && sectorContainsCell(current.rects, cell) ? 'remove' : 'add', seen: new Set() };
    paintAt(world, sectorId);
  }

  function handleSectorPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const world = pointerToWorld(e);
    if (!world || !map) return;
    const drag = labelDragRef.current;
    if (drag) {
      drag.x = world.x + drag.dx;
      drag.y = world.y + drag.dy;
      setLabelDrag({ id: drag.id, x: drag.x, y: drag.y });
      return;
    }
    setHoverCell(brushCellAt(map.tiles, world.x, world.y, sectorGridDivisions));
    if (paintRef.current && effectiveActiveId) paintAt(world, effectiveActiveId);
  }

  function handleSectorPointerUp() {
    const drag = labelDragRef.current;
    if (drag) setSectorLabelPosition(missionId, drag.id, drag.x, drag.y, mapId);
    labelDragRef.current = null;
    paintRef.current = null;
    setLabelDrag(null);
  }

  function handleSectorPointerLeave() {
    setHoverCell(null);
  }

  function handleAddSector() {
    setActiveSectorId(addSector(missionId, t('sectors.defaultPrefix'), mapId));
  }

  // Tiles/tokens are added by dragging a thumbnail from TilePicker onto the
  // canvas, not by clicking it (see TilePicker's doc comment) - dragover
  // must call preventDefault or the browser never fires 'drop' at all.
  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }

  function handleDragEnter(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    // dragenter/dragleave fire on every child boundary crossing, not just
    // the viewport's own edge - only clear the highlight once the pointer
    // has actually left the viewport's subtree (relatedTarget is where the
    // pointer is going), or hovering over the canvas itself would flicker
    // the highlight on and off.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData(PICKER_DRAG_MIME);
    const scaleBox = scaleBoxRef.current;
    if (!raw || !map || !scaleBox) return;
    let payload: PickerDragPayload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }

    // Screen pixels -> "world" coordinates (the same unzoomed, unscaled
    // space tile.gridX/gridY and token.x/y are stored in - see
    // useFabricCanvas.ts's EDITOR_ZOOM comment). The scale-box's own
    // rendered box is exactly the canvas's footprint (no extra centering
    // offset to account for), and its total on-screen magnification versus
    // that world space is EDITOR_ZOOM (Fabric's own viewport zoom) times
    // canvasScale (this component's CSS fit-to-viewport shrink).
    const rect = scaleBox.getBoundingClientRect();
    const totalZoom = EDITOR_ZOOM * canvasScale;
    const worldX = (e.clientX - rect.left) / totalZoom;
    const worldY = (e.clientY - rect.top) / totalZoom;

    if (payload.kind === 'tile') {
      // Same half-cell snap as the canvas's own drag-move
      // snapping (useFabricCanvas's object:moving handler), so a dropped
      // tile lands exactly where a dragged-and-released one would.
      const gridX = snapGridCoord(worldX);
      const gridY = snapGridCoord(worldY);
      // Rejected drop: dropping onto an occupied spot does nothing (the new
      // tile would be at rotation 0 with no lane, i.e. a full cell square or
      // a lane-0 strip for a narrow tile).
      const newTile: PlacedTile = { id: '', tileName: payload.name, gridX, gridY, rotation: 0 };
      if (tileOverlaps(map.tiles, newTile)) return;
      addTile(missionId, payload.name, gridX, gridY, mapId);
    } else {
      // Tokens aren't grid-snapped, but must still land on an actual placed
      // tile - same clamp the canvas's own token drag uses.
      const { x, y } = clampPointToTiles(map.tiles, worldX, worldY);
      addToken(missionId, payload.name, x, y, mapId);
    }
  }

  return (
    <div className="map-editor-body">
      {!sectorMode && <GameSelectorRow activeGame={activeGame} onChange={setActiveGame} />}
      <div className="map-editor-columns">
        {sectorMode ? (
          <SectorPanel
            missionId={missionId}
            mapId={mapId}
            sectors={sectors}
            activeId={effectiveActiveId}
            onActiveChange={setActiveSectorId}
            onAdd={handleAddSector}
            onResetLabel={(id) => setSectorLabelPosition(missionId, id, null, null, mapId)}
          />
        ) : (
          <TilePicker
            canvasScale={canvasScale}
            activeGame={activeGame}
            activeExpansion={activeExpansion}
            onExpansionChange={setActiveExpansion}
          />
        )}
        <div
          className={isDragOver ? 'map-canvas-viewport drag-over' : 'map-canvas-viewport'}
          ref={viewportRef}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div
            className="map-canvas-scale-box"
            ref={scaleBoxRef}
            style={
              {
                width: NATIVE_CANVAS_SIZE * canvasScale,
                height: NATIVE_CANVAS_SIZE * canvasScale,
                '--zcb-canvas-scale': canvasScale,
              } as CSSProperties
            }
          >
            <canvas ref={setCanvasEl} width={NATIVE_CANVAS_SIZE} height={NATIVE_CANVAS_SIZE} />
            {/* Sector NAMES only (plus grip/brush hover) - the shapes are drawn
               inside the Fabric canvas between tiles and tokens (see
               useFabricCanvas), so tokens cover the dashes but not the names.
               Visible in tile mode (pointer-events: none via CSS), captures
               the pointer in sector mode. */}
            <SectorOverlay
              layer="labels"
              sectors={sectors}
              originX={0}
              originY={0}
              width={MAP_CANVAS_SIZE}
              height={MAP_CANVAS_SIZE}
              activeId={sectorMode ? effectiveActiveId : null}
              editing={sectorMode}
              hoverCell={sectorMode ? hoverCell : null}
              labelOverride={labelDrag}
              onPointerDown={sectorMode ? handleSectorPointerDown : undefined}
              onPointerMove={sectorMode ? handleSectorPointerMove : undefined}
              onPointerUp={sectorMode ? handleSectorPointerUp : undefined}
              onPointerLeave={sectorMode ? handleSectorPointerLeave : undefined}
            />
          </div>
        </div>
      </div>
    </div>
  );
});
