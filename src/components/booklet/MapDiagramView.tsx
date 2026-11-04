import type { MouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { getMapOutlineSegments, getMapPixelSize, getTileBounds, type EmptyRect } from '../map/tileDiagram';
import { GRID_SIZE } from '../../data/mapGeometry';
import { tileImageUrl, tokenImageUrl, useTileColourMode } from '../../data/assetManifest';
import { tileSizeRatio, tileLaneOffset } from '../../data/tileShapeOverrides';
import type { MapState } from '../../data/types';
import { TileDiagramView } from './TileDiagramView';
import { SectorOverlay } from '../map/SectorOverlay';
import { useTranslation } from '../../i18n/LocaleContext';

export function MapDiagramView({
  map,
  onClick,
  inlineTileDiagramRect,
  displayScale = 1,
  resizeHandle,
  moveHandle,
  onDiagramMovePointerDown,
  campaignGame,
  caption,
}: {
  map: MapState;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  /** Renders the required-tiles diagram inside this rect of the map's own
   * empty space instead of MissionPage rendering it as a separate block
   * above - see getInlineTileDiagramRect. */
  inlineTileDiagramRect?: EmptyRect | null;
  // Threaded through to the inline TileDiagramView below (see MissionPage's
  // own campaignGame doc comment) - only actually used when
  // inlineTileDiagramRect is set.
  campaignGame: string;
  /** Uniform shrink factor applied to the whole canvas (see MissionPage's
   * map-size cap) - the inner canvas keeps its native pixel coordinate
   * space and is CSS-scaled inside a wrapper that reserves the scaled
   * layout size, so tile/token math stays untouched. */
  displayScale?: number;
  /** Layout-editor resize grip (MissionLayoutEditor) - rendered last inside
   * `.map-diagram-scale` so it tracks the already-scaled box's own corner
   * rather than the unscaled native canvas. */
  resizeHandle?: ReactNode;
  /** Layout-editor 2D move grip (MissionLayoutEditor) - non-null whenever
   * the solved block has leftover room in either axis to drag into (see
   * missionLayout.ts's mapOffsetX/Y and mapOffsetXMax/YMax), for every
   * legendPosition. */
  moveHandle?: ReactNode;
  /** Layout-editor move drag for the *inline* required-tiles diagram only
   * (the 'above'/'beside' placements render their own standalone
   * TileDiagramView instead, with their own handler - see MissionPage). */
  onDiagramMovePointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Map-name caption (MapCaption), rendered as a child of the map box so it rides on its top-left corner. */
  caption?: ReactNode;
}) {
  const { t } = useTranslation();
  const tileColourMode = useTileColourMode();
  const bounds = getTileBounds(map.tiles);
  const isEmpty = !bounds && map.tokens.length === 0;

  // No map placed yet - render a clickable placeholder instead of the usual
  // tile/token canvas, so a brand-new mission still has an obvious way to
  // open the map editor from the preview. The outer .map-diagram-scale box
  // still reserves the same single-cell fallback size getMapPixelSize
  // already returns for an empty map (so the layout solver budgets space
  // for it like a real map and surrounding content doesn't jump around),
  // and .map-diagram-scale-empty centers a small fixed-size button inside
  // it rather than stretching the placeholder to fill that whole area. The
  // click handler (and the pointer cursor) lives on the button itself, not
  // the large outer wrapper - otherwise the whole reserved area would read
  // as clickable even far outside the visible button.
  if (isEmpty) {
    if (!onClick) return null;
    const { width, height } = getMapPixelSize(map.tiles);
    return (
      <div className="map-diagram">
        {caption}
        <div
          className="map-diagram-scale map-diagram-scale-empty"
          style={{ width: Math.round(width * displayScale), height: Math.round(height * displayScale) }}
        >
          <div className="map-diagram-placeholder" onClick={onClick} title={t('missionPage.addMapHint')}>
            <span className="map-diagram-placeholder-icon" aria-hidden="true">
              +
            </span>
            <span className="map-diagram-placeholder-label">{t('missionPage.addMapHint')}</span>
          </div>
        </div>
      </div>
    );
  }

  const originX = bounds ? bounds.minX * GRID_SIZE : 0;
  const originY = bounds ? bounds.minY * GRID_SIZE : 0;
  const { width, height } = getMapPixelSize(map.tiles);
  const outlineSegments = getMapOutlineSegments(map.tiles);

  const sortedTokens = [...map.tokens].sort((a, b) => a.order - b.order);

  return (
    <div className={onClick ? 'map-diagram clickable' : 'map-diagram'} onClick={onClick} title={onClick ? t('missionPage.editMapHint') : undefined}>
      {caption}
      <div
        className="map-diagram-scale"
        style={{ width: Math.round(width * displayScale), height: Math.round(height * displayScale) }}
      >
      <div
        className="map-diagram-canvas"
        style={{
          width,
          height,
          transform: displayScale !== 1 ? `scale(${displayScale})` : undefined,
          transformOrigin: 'top left',
        }}
      >
        {map.tiles.map((tile) => {
          // Almost every tile fills its whole GRID_SIZE cell, but a few
          // real physical tiles are narrower (see tileShapeOverrides.ts) -
          // centering the smaller box within the full cell (rather than
          // anchoring to the cell's top-left corner) matches useFabricCanvas's
          // center-origin placement in the map editor, and keeps `rotate()`
          // (which pivots on the box's own center by default) rotating in
          // the same place either way.
          const { widthRatio, heightRatio } = tileSizeRatio(tile.tileName);
          const renderedW = GRID_SIZE * widthRatio;
          const renderedH = GRID_SIZE * heightRatio;
          // Same shared helper the map editor uses (useFabricCanvas.ts) so a
          // narrow tile's lane offset stays pixel-consistent between the
          // editor and this print/booklet rendering.
          const { dx: laneDx, dy: laneDy } = tileLaneOffset(tile.tileName, tile.rotation, tile.subLane ?? 0);
          return (
            <div
              key={tile.id}
              className="placed-tile"
              style={{
                left: tile.gridX * GRID_SIZE - originX + (GRID_SIZE - renderedW) / 2 + laneDx,
                top: tile.gridY * GRID_SIZE - originY + (GRID_SIZE - renderedH) / 2 + laneDy,
                width: renderedW,
                height: renderedH,
                transform: `rotate(${tile.rotation}deg)`,
              }}
            >
              <img src={tileImageUrl(tile.tileName, tileColourMode)} alt={tile.tileName} width={renderedW} height={renderedH} />
            </div>
          );
        })}
        {/* Sector shapes between tiles and tokens (tokens sit on top of the
           dashed lines, as on the printed boards); sector names come after
           the tokens below, so they stay readable over them. */}
        {map.sectors && map.sectors.length > 0 && (
          <SectorOverlay layer="shapes" sectors={map.sectors} originX={originX} originY={originY} width={width} height={height} />
        )}
        {sortedTokens.map((token) => (
          <div
            key={token.id}
            className="placed-token"
            style={{
              left: token.x - originX,
              top: token.y - originY,
              // token.x/y are the token's *center* (Fabric.js v7 defaults
              // every object's originX/originY to 'center', and the map
              // editor in useFabricCanvas.ts never overrides that for
              // tokens) - translate(-50%,-50%) re-centers this div's
              // top-left-anchored box on that point before rotating, the
              // same convention BloodStainOverlay uses for stain
              // offsetX/offsetY. Without it, every token here renders
              // shifted down-right by roughly half its own image size
              // relative to where it actually sits in the map editor.
              transform: `translate(-50%, -50%) rotate(${token.rotation}deg) scale(${token.scale})`,
            }}
          >
            <img src={tokenImageUrl(token.tokenName)} alt={token.tokenName} />
          </div>
        ))}
        {map.sectors && map.sectors.length > 0 && (
          <SectorOverlay layer="labels" sectors={map.sectors} originX={originX} originY={originY} width={width} height={height} />
        )}
        {outlineSegments.length > 0 && (
          <svg className="map-diagram-outline" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            {outlineSegments.map((seg, i) => (
              <line key={i} x1={seg.x1} y1={seg.y1} x2={seg.x2} y2={seg.y2} />
            ))}
          </svg>
        )}
        {inlineTileDiagramRect && (
          <div
            className="map-diagram-inline-tiles"
            style={{
              left: inlineTileDiagramRect.left,
              top: inlineTileDiagramRect.top,
              width: inlineTileDiagramRect.width,
              height: inlineTileDiagramRect.height,
            }}
          >
            {/* This div sits inside .map-diagram-canvas, which is itself
               scaled by displayScale - without counter-scaling back up here,
               the required-tiles chips would shrink along with the map
               instead of staying at their own native (TILE_DIAGRAM_CHIP_PX)
               size. The solver only ever chooses 'inline' placement when
               the rect is proven to fit the diagram at this exact scale
               (see missionLayout.ts's inlineValid), so this never overflows
               the rect it's centered in. */}
            <div
              style={
                displayScale !== 1
                  ? { transform: `scale(${1 / displayScale})`, transformOrigin: 'center' }
                  : undefined
              }
            >
              <TileDiagramView tiles={map.tiles} campaignGame={campaignGame} onMovePointerDown={onDiagramMovePointerDown} />
            </div>
          </div>
        )}
      </div>
      {resizeHandle}
      {moveHandle}
      </div>
    </div>
  );
}
