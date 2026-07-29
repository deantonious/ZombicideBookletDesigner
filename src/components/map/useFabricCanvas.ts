import { useEffect, useRef } from 'react';
import { Canvas, FabricImage, type FabricObject } from 'fabric';
import { useCampaignStore } from '../../store/campaignStore';
import { tileImageUrl, tokenImageUrl } from '../../data/assetManifest';
import { GRID_SIZE, MAP_CANVAS_SIZE, MAP_GRID_CELLS } from '../../data/mapGeometry';
import { tileSizeRatio, tileLaneOffset, LANE_STEP } from '../../data/tileShapeOverrides';
import { clampPointToTiles } from './tileDiagram';
import type { PlacedTile, TileRotation } from '../../data/types';

export { GRID_SIZE, MAP_CANVAS_SIZE, MAP_GRID_CELLS };

// Visual-only magnification of the editor canvas - every stored coordinate
// (tile.gridX/gridY, token.x/y, GRID_SIZE itself) stays in the original
// MAP_CANVAS_SIZE "world" space that the store/print output share; this
// only scales what's rendered on screen via Fabric's viewport zoom, so
// nothing outside the editor (TilePicker's cascade math, print/diagram
// rendering) needs to know about it. Placed tiles/tokens were hard to work
// with at native 128px/cell - see MapEditor's <canvas> width/height, which
// must be pre-sized to the zoomed dimensions to avoid a flash of the
// smaller canvas before this effect runs.
export const EDITOR_ZOOM = 1.5;

type ObjectKind = 'tile' | 'token';
// zcbName is the placed tile/token's own name (tile.tileName/token.tokenName)
// - only actually consumed for tiles today (see the selection handler
// below, which resolves a clicked tile's game/expansion tab from it), but
// set for tokens too for consistency/future use rather than leaving it
// tile-only.
type ManagedObject = FabricObject & { zcbId: string; zcbKind: ObjectKind; zcbName: string };

const SELECTION_STYLE = {
  borderColor: '#ed1c24',
  cornerStrokeColor: '#ed1c24',
  cornerColor: '#ed1c24',
  cornerStyle: 'square' as const,
  cornerSize: 12,
  transparentCorners: false,
  snapAngle: 90,
  stroke: '#fff',
  strokeWidth: 0,
};

const CONTROL_VISIBILITY = {
  mt: false, mb: false, ml: false, mr: false,
  bl: false, br: false, tl: false, tr: false,
  mtr: true,
};

// Rotation is reachable only through a dedicated icon control, not by
// grabbing the object's center or any edge - two earlier approaches both
// had reachability problems: Fabric's default top-center handle (40px above
// the object's own top edge) renders off-canvas entirely for a tile/token
// near row 0, under the TilePicker panel stacked above the canvas in the
// DOM; moving it to the object's own center fixed reachability but put the
// handle's hit area exactly where a user naturally grabs to *move* the
// object, so dragging from the middle would frequently rotate by accident
// instead (the reported bug). A small drawn icon anchored to a corner
// avoids both: it's never near the object's center, and (being anchored to
// the object's own corner rather than a fixed canvas-space offset) it moves
// with the object instead of ever landing off-canvas. Drawn as a red circle
// with a white circular-arrow glyph (matching SELECTION_STYLE's red/white)
// rather than Fabric's default square/circle corner marker, so it reads as
// a distinct "spin this" button rather than just another resize handle -
// especially important since every other corner/edge control stays hidden
// (see CONTROL_VISIBILITY) and this is the only one left.
const ROTATE_ICON_RADIUS = 11;
const ROTATE_ICON_GLYPH = '↻'; // CLOCKWISE OPEN CIRCLE ARROW

function styleRotationControl(obj: ManagedObject, kind: ObjectKind) {
  const mtr = obj.controls.mtr;
  mtr.render = function (ctx, left, top) {
    ctx.save();
    ctx.translate(left, top);
    ctx.beginPath();
    ctx.arc(0, 0, ROTATE_ICON_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#ed1c24';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.round(ROTATE_ICON_RADIUS * 1.3)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ROTATE_ICON_GLYPH, 0, 1);
    ctx.restore();
  };
  mtr.sizeX = ROTATE_ICON_RADIUS * 2;
  mtr.sizeY = ROTATE_ICON_RADIUS * 2;
  mtr.touchSizeX = ROTATE_ICON_RADIUS * 2.4;
  mtr.touchSizeY = ROTATE_ICON_RADIUS * 2.4;
  // Top-right corner for both kinds - only the offset direction differs.
  mtr.x = 0.5;
  mtr.y = -0.5;
  if (kind === 'tile') {
    // Inset from the corner, inside the tile's own art - it reads as a
    // button sitting on the tile rather than a detached marker, and no
    // leash line is needed since it's visibly part of the tile already.
    mtr.offsetX = -ROTATE_ICON_RADIUS - 4;
    mtr.offsetY = ROTATE_ICON_RADIUS + 4;
    mtr.withConnection = false;
  } else {
    // Tokens are small enough that an inset icon like the tile's would
    // either cover most of the token or land past its own center - placed
    // just outside the corner instead, with a leash line back to the
    // token so the detached icon still reads as belonging to it.
    mtr.offsetX = ROTATE_ICON_RADIUS + 4;
    mtr.offsetY = -ROTATE_ICON_RADIUS - 4;
    mtr.withConnection = true;
  }
}

function normalizeRotation(angle: number): TileRotation {
  const snapped = Math.round(angle / 90) * 90;
  return (((snapped % 360) + 360) % 360) as TileRotation;
}

// Inverse of tileLaneOffset: given a narrow tile's current rotation and its
// raw pixel deviation (left/top minus the cell's own center) mid-drag, finds
// the nearest of the 3 lane positions. The perpendicular axis (which of
// rawDx/rawDy actually carries the lane deviation) and the sign both mirror
// tileLaneOffset's own rotation table exactly, just run in reverse.
function nearestLane(rotation: TileRotation, rawDx: number, rawDy: number): -1 | 0 | 1 {
  const axisValue = rotation === 0 || rotation === 180 ? rawDy : rawDx;
  const sign = rotation === 0 || rotation === 270 ? 1 : -1;
  const snapped = Math.round((axisValue * sign) / LANE_STEP);
  return Math.max(-1, Math.min(1, snapped)) as -1 | 0 | 1;
}

/**
 * Owns the Fabric.js canvas lifecycle and keeps it in sync with the
 * mission's map state in the campaign store. The store is the single
 * source of truth: this hook only writes back to it once per gesture, on
 * `object:modified` (mouse-up), never on every `object:moving` tick — that
 * keeps the store -> canvas reconciliation effect below idempotent instead
 * of fighting an in-progress drag.
 */
export function useFabricCanvas(
  canvasEl: HTMLCanvasElement | null,
  missionId: string,
  onTileSelected?: (tileName: string) => void,
) {
  const canvasRef = useRef<Canvas | null>(null);
  const objectsRef = useRef<Map<string, ManagedObject>>(new Map());
  const missionIdRef = useRef(missionId);
  missionIdRef.current = missionId;
  const tilesRef = useRef<PlacedTile[]>([]);
  // Read via a ref (updated every render, same pattern as missionIdRef)
  // rather than a canvas-creation-effect dependency, so passing a fresh
  // inline callback each render doesn't tear down/recreate the whole
  // Fabric canvas.
  const onTileSelectedRef = useRef(onTileSelected);
  onTileSelectedRef.current = onTileSelected;

  const updateTilePosition = useCampaignStore((s) => s.updateTilePosition);
  const updateTokenTransform = useCampaignStore((s) => s.updateTokenTransform);
  const bringTokenToFront = useCampaignStore((s) => s.bringTokenToFront);
  const tiles = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId)?.map.tiles);
  const tokens = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId)?.map.tokens);
  tilesRef.current = tiles ?? [];

  useEffect(() => {
    if (!canvasEl) return;

    const objects = objectsRef.current;
    const canvas = new Canvas(canvasEl, {
      selection: false,
      width: MAP_CANVAS_SIZE * EDITOR_ZOOM,
      height: MAP_CANVAS_SIZE * EDITOR_ZOOM,
    });
    canvas.setZoom(EDITOR_ZOOM);
    canvasRef.current = canvas;

    canvas.on('object:moving', (e) => {
      const obj = e.target as ManagedObject;
      if (obj.zcbKind === 'tile') {
        const gx = Math.round(((obj.left ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const gy = Math.round(((obj.top ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const clampedX = Math.min(Math.max(gx, 0), MAP_GRID_CELLS - 1);
        const clampedY = Math.min(Math.max(gy, 0), MAP_GRID_CELLS - 1);
        const cellCenterX = clampedX * GRID_SIZE + GRID_SIZE / 2;
        const cellCenterY = clampedY * GRID_SIZE + GRID_SIZE / 2;
        const { widthRatio, heightRatio } = tileSizeRatio(obj.zcbName);
        if (widthRatio === 1 && heightRatio === 1) {
          obj.set({ left: cellCenterX, top: cellCenterY });
          return;
        }
        // Narrow (non-square) tile: instead of forcing dead-center, snap the
        // perpendicular-axis deviation to the nearest of the 3 lane
        // positions for continuous live-preview snapping during the drag.
        // Which axis is "perpendicular" depends on the tile's *current*
        // angle, not its rotation at drag-start (rotation and move are
        // separate gestures, but reconciling against the live angle keeps
        // this correct regardless).
        const rotation = normalizeRotation(obj.angle ?? 0);
        const rawDx = (obj.left ?? 0) - cellCenterX;
        const rawDy = (obj.top ?? 0) - cellCenterY;
        const subLane = nearestLane(rotation, rawDx, rawDy);
        const { dx, dy } = tileLaneOffset(obj.zcbName, rotation, subLane);
        obj.set({ left: cellCenterX + dx, top: cellCenterY + dy });
        return;
      }

      // Tokens don't snap to the grid (they're placed freely, e.g. on a
      // street edge), but they must still stay over an actual placed tile -
      // clamp to the union of tiles' own occupied cells rather than their
      // rectangular bounding box, so an irregular (non-rectangular) layout's
      // unoccupied notches aren't reachable either.
      if (tilesRef.current.length === 0) return;
      const clamped = clampPointToTiles(tilesRef.current, obj.left ?? 0, obj.top ?? 0);
      obj.set({ left: clamped.x, top: clamped.y });
    });

    canvas.on('mouse:down', (opt) => {
      const target = opt.target as ManagedObject | undefined;
      if (!target?.zcbId) return;
      // Tiles have no persisted z-order and must always stay behind every
      // token (see the reconcile effect's tiles.length + token.order
      // offset below) - only tokens get bumped to the front here.
      if (target.zcbKind === 'token') {
        canvas.bringObjectToFront(target);
        canvas.requestRenderAll();
        bringTokenToFront(missionIdRef.current, target.zcbId);
      }
    });

    // Jumps the picker to a clicked tile's own game/expansion tabs (see
    // MapEditor/gameAndExpansionForTile) - selection:created/updated (not
    // mouse:down, which also fires for clicks on empty canvas or tokens)
    // is Fabric's own "the active object changed" signal, covering both a
    // fresh click-to-select and clicking a different object while one was
    // already selected. Also fires for the reconcile effect's auto-select-
    // on-add (setActiveObject on a freshly placed tile) - harmless, since
    // that tile's game/expansion is by definition whatever tab it was just
    // dragged from, so the "jump" is a no-op there.
    function handleSelection(e: { selected?: FabricObject[] }) {
      const obj = e.selected?.[0] as ManagedObject | undefined;
      if (obj?.zcbKind === 'tile' && obj.zcbName) onTileSelectedRef.current?.(obj.zcbName);
    }
    canvas.on('selection:created', handleSelection);
    canvas.on('selection:updated', handleSelection);

    canvas.on('object:modified', (e) => {
      const obj = e.target as ManagedObject;
      if (!obj.zcbId) return;
      const currentMissionId = missionIdRef.current;
      const angle = obj.angle ?? 0;
      if (obj.zcbKind === 'tile') {
        const gx = Math.round(((obj.left ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const gy = Math.round(((obj.top ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const rotation = normalizeRotation(angle);
        const { widthRatio, heightRatio } = tileSizeRatio(obj.zcbName);
        let subLane: -1 | 0 | 1 | undefined;
        if (!(widthRatio === 1 && heightRatio === 1)) {
          const cellCenterX = gx * GRID_SIZE + GRID_SIZE / 2;
          const cellCenterY = gy * GRID_SIZE + GRID_SIZE / 2;
          const rawDx = (obj.left ?? 0) - cellCenterX;
          const rawDy = (obj.top ?? 0) - cellCenterY;
          subLane = nearestLane(rotation, rawDx, rawDy);
        }
        updateTilePosition(currentMissionId, obj.zcbId, gx, gy, rotation, subLane);
      } else {
        updateTokenTransform(currentMissionId, obj.zcbId, {
          x: obj.left ?? 0,
          y: obj.top ?? 0,
          rotation: angle,
        });
      }
    });

    return () => {
      canvas.dispose();
      canvasRef.current = null;
      objects.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasEl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tiles || !tokens) return;

    let cancelled = false;
    const objects = objectsRef.current;

    async function reconcile() {
      const currentIds = new Set<string>([...tiles!.map((t) => t.id), ...tokens!.map((t) => t.id)]);

      for (const [id, obj] of objects) {
        if (!currentIds.has(id)) {
          canvas!.remove(obj);
          objects.delete(id);
        }
      }
      canvas!.requestRenderAll();

      let lastCreated: ManagedObject | null = null;
      let createdCount = 0;

      for (const tile of tiles!) {
        const existing = objects.get(tile.id);
        if (existing) {
          const { dx: laneDx, dy: laneDy } = tileLaneOffset(tile.tileName, tile.rotation, tile.subLane ?? 0);
          existing.set({
            left: tile.gridX * GRID_SIZE + GRID_SIZE / 2 + laneDx,
            top: tile.gridY * GRID_SIZE + GRID_SIZE / 2 + laneDy,
            angle: tile.rotation,
          });
          // Fabric's `set()` deliberately does not recompute the object's
          // cached hit-test/control coordinates (see its own doc comment:
          // "does not update position of object's borders/controls" -
          // confirmed by tracing fabric's own source, which only calls
          // setCoords() from a handful of specific interactive-transform
          // paths, never from a plain set()). Before this feature, a lane-
          // less tile's left/top never changed here except in lockstep
          // with an in-progress drag gesture (which keeps Fabric's own
          // coords in sync as it goes) - rotation-only updates left
          // left/top untouched. Now a rotation-only change (e.g. the
          // rotate-icon control) also shifts left/top whenever the tile
          // has a non-zero subLane (the lane offset rotates with it), so
          // without an explicit setCoords() here the object's *visual*
          // position moves but its *clickable* hit region silently stays
          // at the old position until some unrelated interaction happens
          // to refresh it - caught during this feature's own Playwright
          // verification (a scripted rotate-then-drag missed the object
          // entirely; see the Topic 2 implementation notes).
          existing.setCoords();
          continue;
        }
        const img = await FabricImage.fromURL(tileImageUrl(tile.tileName), { crossOrigin: 'anonymous' });
        if (cancelled || objects.has(tile.id)) continue;
        const managed = img as unknown as ManagedObject;
        managed.zcbId = tile.id;
        managed.zcbKind = 'tile';
        managed.zcbName = tile.tileName;
        // Almost every tile is a full GRID_SIZE x GRID_SIZE square, but a
        // few real physical tiles aren't (see tileShapeOverrides.ts) -
        // scaleX/scaleY are computed per-axis rather than uniformly so
        // those render at their correct (non-square) proportions instead
        // of being stretched to fill a square cell. originX/Y 'center'
        // means the smaller box still centers on the cell's own center
        // point, matching MapDiagramView's booklet/print rendering.
        const { widthRatio, heightRatio } = tileSizeRatio(tile.tileName);
        const { dx: laneDx, dy: laneDy } = tileLaneOffset(tile.tileName, tile.rotation, tile.subLane ?? 0);
        managed.set({
          ...SELECTION_STYLE,
          originX: 'center',
          originY: 'center',
          left: tile.gridX * GRID_SIZE + GRID_SIZE / 2 + laneDx,
          top: tile.gridY * GRID_SIZE + GRID_SIZE / 2 + laneDy,
          angle: tile.rotation,
          scaleX: (GRID_SIZE * widthRatio) / (img.width || GRID_SIZE),
          scaleY: (GRID_SIZE * heightRatio) / (img.height || GRID_SIZE),
        });
        managed.setControlsVisibility(CONTROL_VISIBILITY);
        styleRotationControl(managed, 'tile');
        canvas!.add(managed);
        objects.set(tile.id, managed);
        lastCreated = managed;
        createdCount++;
      }

      for (const token of tokens!) {
        const existing = objects.get(token.id);
        if (existing) {
          existing.set({ left: token.x, top: token.y, angle: token.rotation });
          canvas!.moveObjectTo(existing, tiles!.length + token.order);
          continue;
        }
        const img = await FabricImage.fromURL(tokenImageUrl(token.tokenName), { crossOrigin: 'anonymous' });
        if (cancelled || objects.has(token.id)) continue;
        const managed = img as unknown as ManagedObject;
        managed.zcbId = token.id;
        managed.zcbKind = 'token';
        managed.zcbName = token.tokenName;
        managed.set({
          ...SELECTION_STYLE,
          left: token.x,
          top: token.y,
          angle: token.rotation,
          scaleX: token.scale,
          scaleY: token.scale,
        });
        managed.setControlsVisibility(CONTROL_VISIBILITY);
        styleRotationControl(managed, 'token');
        canvas!.add(managed);
        canvas!.moveObjectTo(managed, tiles!.length + token.order);
        objects.set(token.id, managed);
        lastCreated = managed;
        createdCount++;
      }

      // Auto-select the thing the user just placed - but only when exactly
      // one new object appeared this pass. If several appear at once (e.g.
      // opening an existing mission's already-populated map for the first
      // time), it's ambiguous which one to select, so select none.
      if (!cancelled && lastCreated && createdCount === 1) {
        canvas!.setActiveObject(lastCreated);
      }

      if (!cancelled) canvas!.requestRenderAll();
    }

    reconcile();

    return () => {
      cancelled = true;
    };
    // canvasEl is intentionally included: when the <canvas> element first
    // mounts, the ref callback triggers a re-render that flips canvasRef
    // from null to the real Canvas instance, but tiles/tokens are often
    // unchanged across that render (e.g. opening an existing mission's
    // already-populated map) - without canvasEl here, React would skip
    // re-running this effect and the pre-existing tiles/tokens would never
    // get created against the now-valid canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles, tokens, canvasEl]);

  return canvasRef;
}
