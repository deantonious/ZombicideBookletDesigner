import type { MouseEvent } from 'react';
import { getTileBounds } from '../map/tileDiagram';
import { GRID_SIZE } from '../../data/mapGeometry';
import { tileImageUrl, tokenImageUrl } from '../../data/assetManifest';
import type { MapState } from '../../data/types';

export function MapDiagramView({
  map,
  onClick,
}: {
  map: MapState;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
}) {
  const bounds = getTileBounds(map.tiles);
  if (!bounds && map.tokens.length === 0) return null;

  const originX = bounds ? bounds.minX * GRID_SIZE : 0;
  const originY = bounds ? bounds.minY * GRID_SIZE : 0;
  const width = bounds ? (bounds.maxX - bounds.minX + 1) * GRID_SIZE : GRID_SIZE;
  const height = bounds ? (bounds.maxY - bounds.minY + 1) * GRID_SIZE : GRID_SIZE;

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
              transform: `rotate(${token.rotation}deg) scale(${token.scale})`,
              transformOrigin: 'center',
            }}
          >
            <img src={tokenImageUrl(token.tokenName)} alt={token.tokenName} />
          </div>
        ))}
      </div>
    </div>
  );
}
