import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useFabricCanvas, MAP_CANVAS_SIZE, MAP_GRID_CELLS, GRID_SIZE, EDITOR_ZOOM } from './useFabricCanvas';
import { clampPointToTiles } from './tileDiagram';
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export const MapEditor = forwardRef<MapEditorHandle, { missionId: string }>(function MapEditor(
  { missionId },
  ref,
) {
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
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
  const canvasRef = useFabricCanvas(canvasEl, missionId, handleTileSelected);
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
  const [isDragOver, setIsDragOver] = useState(false);

  const deleteSelected = useCallback(() => {
    const active = canvasRef.current?.getActiveObject() as unknown as Partial<ActiveSelection> | undefined;
    if (!active?.zcbId || !active.zcbKind) return;
    if (active.zcbKind === 'tile') removeTile(missionId, active.zcbId);
    else removeToken(missionId, active.zcbId);
    canvasRef.current?.discardActiveObject();
  }, [missionId, removeTile, removeToken, canvasRef]);

  useImperativeHandle(
    ref,
    () => ({
      clear: () => clearMap(missionId),
      deleteSelected,
    }),
    [missionId, clearMap, deleteSelected],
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
      e.preventDefault();
      deleteSelected();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteSelected]);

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
    if (!raw || !mission || !scaleBox) return;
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
      // Same round-to-nearest-cell math as the canvas's own drag-move
      // snapping (useFabricCanvas's object:moving handler), so a dropped
      // tile lands exactly where a dragged-and-released one would.
      const gridX = clamp(Math.round((worldX - GRID_SIZE / 2) / GRID_SIZE), 0, MAP_GRID_CELLS - 1);
      const gridY = clamp(Math.round((worldY - GRID_SIZE / 2) / GRID_SIZE), 0, MAP_GRID_CELLS - 1);
      addTile(missionId, payload.name, gridX, gridY);
    } else {
      // Tokens aren't grid-snapped, but must still land on an actual placed
      // tile - same clamp the canvas's own token drag uses.
      const { x, y } = clampPointToTiles(mission.map.tiles, worldX, worldY);
      addToken(missionId, payload.name, x, y);
    }
  }

  return (
    <div className="map-editor-body">
      <GameSelectorRow activeGame={activeGame} onChange={setActiveGame} />
      <div className="map-editor-columns">
        <TilePicker
          canvasScale={canvasScale}
          activeGame={activeGame}
          activeExpansion={activeExpansion}
          onExpansionChange={setActiveExpansion}
        />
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
          </div>
        </div>
      </div>
    </div>
  );
});
