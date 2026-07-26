import type { ReactNode } from 'react';
import { buildTileDiagram } from '../map/tileDiagram';
import type { PlacedTile } from '../../data/types';

export function TileDiagramView({ tiles, editHandle }: { tiles: PlacedTile[]; editHandle?: ReactNode }) {
  const diagram = buildTileDiagram(tiles);
  if (diagram.length === 0) return null;

  return (
    <div className="tile-diagram">
      {diagram.map((row, y) => (
        <div className="tile-row" key={y}>
          {row.map((cell, x) => (
            <div key={x} className={cell ? 'tile' : 'tile empty'}>
              {cell}
            </div>
          ))}
        </div>
      ))}
      {editHandle}
    </div>
  );
}
