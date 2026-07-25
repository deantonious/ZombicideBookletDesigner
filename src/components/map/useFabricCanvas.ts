import { useEffect, useRef } from 'react';
import { Canvas, FabricImage, type FabricObject } from 'fabric';
import { useCampaignStore } from '../../store/campaignStore';
import { tileImageUrl, tokenImageUrl } from '../../data/assetManifest';
import { GRID_SIZE, MAP_CANVAS_SIZE, MAP_GRID_CELLS } from '../../data/mapGeometry';
import { getTileBounds } from './tileDiagram';
import type { PlacedTile, TileRotation } from '../../data/types';

export { GRID_SIZE, MAP_CANVAS_SIZE, MAP_GRID_CELLS };

type ObjectKind = 'tile' | 'token';
type ManagedObject = FabricObject & { zcbId: string; zcbKind: ObjectKind };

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

function normalizeRotation(angle: number): TileRotation {
  const snapped = Math.round(angle / 90) * 90;
  return (((snapped % 360) + 360) % 360) as TileRotation;
}

/**
 * Owns the Fabric.js canvas lifecycle and keeps it in sync with the
 * mission's map state in the campaign store. The store is the single
 * source of truth: this hook only writes back to it once per gesture, on
 * `object:modified` (mouse-up), never on every `object:moving` tick — that
 * keeps the store -> canvas reconciliation effect below idempotent instead
 * of fighting an in-progress drag.
 */
export function useFabricCanvas(canvasEl: HTMLCanvasElement | null, missionId: string) {
  const canvasRef = useRef<Canvas | null>(null);
  const objectsRef = useRef<Map<string, ManagedObject>>(new Map());
  const missionIdRef = useRef(missionId);
  missionIdRef.current = missionId;
  const tilesRef = useRef<PlacedTile[]>([]);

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
      width: MAP_CANVAS_SIZE,
      height: MAP_CANVAS_SIZE,
    });
    canvasRef.current = canvas;

    canvas.on('object:moving', (e) => {
      const obj = e.target as ManagedObject;
      if (obj.zcbKind === 'tile') {
        const gx = Math.round(((obj.left ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const gy = Math.round(((obj.top ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const clampedX = Math.min(Math.max(gx, 0), MAP_GRID_CELLS - 1);
        const clampedY = Math.min(Math.max(gy, 0), MAP_GRID_CELLS - 1);
        obj.set({
          left: clampedX * GRID_SIZE + GRID_SIZE / 2,
          top: clampedY * GRID_SIZE + GRID_SIZE / 2,
        });
        return;
      }

      // Tokens don't snap to the grid (they're placed freely, e.g. on a
      // street edge), but they must still stay over the placed tiles -
      // clamp to the bounding box of all placed tiles rather than letting
      // a drag carry them into the empty canvas outside the map. This is
      // a bounding-box approximation, not exact per-cell containment, so
      // an irregular (non-rectangular) tile layout's concave notches are
      // still technically reachable - acceptable since the goal is
      // keeping tokens off the empty canvas, not exact polygon clipping.
      const bounds = getTileBounds(tilesRef.current);
      if (!bounds) return;
      const minLeft = bounds.minX * GRID_SIZE;
      const maxLeft = (bounds.maxX + 1) * GRID_SIZE;
      const minTop = bounds.minY * GRID_SIZE;
      const maxTop = (bounds.maxY + 1) * GRID_SIZE;
      obj.set({
        left: Math.min(Math.max(obj.left ?? 0, minLeft), maxLeft),
        top: Math.min(Math.max(obj.top ?? 0, minTop), maxTop),
      });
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

    canvas.on('object:modified', (e) => {
      const obj = e.target as ManagedObject;
      if (!obj.zcbId) return;
      const currentMissionId = missionIdRef.current;
      const angle = obj.angle ?? 0;
      if (obj.zcbKind === 'tile') {
        const gx = Math.round(((obj.left ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        const gy = Math.round(((obj.top ?? 0) - GRID_SIZE / 2) / GRID_SIZE);
        updateTilePosition(currentMissionId, obj.zcbId, gx, gy, normalizeRotation(angle));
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
          existing.set({
            left: tile.gridX * GRID_SIZE + GRID_SIZE / 2,
            top: tile.gridY * GRID_SIZE + GRID_SIZE / 2,
            angle: tile.rotation,
          });
          continue;
        }
        const img = await FabricImage.fromURL(tileImageUrl(tile.tileName), { crossOrigin: 'anonymous' });
        if (cancelled || objects.has(tile.id)) continue;
        const managed = img as unknown as ManagedObject;
        managed.zcbId = tile.id;
        managed.zcbKind = 'tile';
        managed.set({
          ...SELECTION_STYLE,
          originX: 'center',
          originY: 'center',
          left: tile.gridX * GRID_SIZE + GRID_SIZE / 2,
          top: tile.gridY * GRID_SIZE + GRID_SIZE / 2,
          angle: tile.rotation,
          scaleX: GRID_SIZE / (img.width || GRID_SIZE),
          scaleY: GRID_SIZE / (img.height || GRID_SIZE),
        });
        managed.setControlsVisibility(CONTROL_VISIBILITY);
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
        managed.set({
          ...SELECTION_STYLE,
          left: token.x,
          top: token.y,
          angle: token.rotation,
          scaleX: token.scale,
          scaleY: token.scale,
        });
        managed.setControlsVisibility(CONTROL_VISIBILITY);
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
