import type { MouseEvent } from 'react';
import { getMapOutlineSegments, getMapPixelSize, getTileBounds, type EmptyRect } from '../map/tileDiagram';
import { GRID_SIZE } from '../../data/mapGeometry';
import { tileImageUrl, tokenImageUrl } from '../../data/assetManifest';
import type { MapState } from '../../data/types';
import { TileDiagramView } from './TileDiagramView';

export function MapDiagramView({
  map,
  onClick,
  inlineTileDiagramRect,
}: {
  map: MapState;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  /** Renders the required-tiles diagram inside this rect of the map's own
   * empty space instead of MissionPage rendering it as a separate block
   * above - see getInlineTileDiagramRect. */
  inlineTileDiagramRect?: EmptyRect | null;
}) {
  const bounds = getTileBounds(map.tiles);
  if (!bounds && map.tokens.length === 0) return null;

  const originX = bounds ? bounds.minX * GRID_SIZE : 0;
  const originY = bounds ? bounds.minY * GRID_SIZE : 0;
  const { width, height } = getMapPixelSize(map.tiles);
  const outlineSegments = getMapOutlineSegments(map.tiles);

  const sortedTokens = [...map.tokens].sort((a, b) => a.order - b.order);

  return (
    <div className={onClick ? 'map-diagram clickable' : 'map-diagram'} onClick={onClick} title={onClick ? 'Click to edit map' : undefined}>
      <div className="map-diagram-canvas" style={{ width, height }}>
        {map.tiles.map((tile) => (
          <div
            key={tile.id}
            className="placed-tile"
            style={{
              left: tile.gridX * GRID_SIZE - originX,
              top: tile.gridY * GRID_SIZE - originY,
              width: GRID_SIZE,
              height: GRID_SIZE,
              transform: `rotate(${tile.rotation}deg)`,
            }}
          >
            <img src={tileImageUrl(tile.tileName)} alt={tile.tileName} width={GRID_SIZE} height={GRID_SIZE} />
          </div>
        ))}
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
            <TileDiagramView tiles={map.tiles} />
          </div>
        )}
      </div>
    </div>
  );
}
