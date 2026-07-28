import type { PointerEvent as ReactPointerEvent } from 'react';
import { buildTileDiagram } from '../map/tileDiagram';
import { tileDisplayCode } from '../../data/tileDisplay';
import type { PlacedTile } from '../../data/types';

export function TileDiagramView({
  tiles,
  onMovePointerDown,
}: {
  tiles: PlacedTile[];
  /** Layout-editor move drag (MissionLayoutEditor) - attached directly to
   * this component's own root instead of a separate grip element, so the
   * whole diagram is draggable from anywhere, discoverable via the
   * hover-revealed drag icon + grab cursor (.tile-diagram-draggable in
   * editor.css) instead of a small corner dot. */
  onMovePointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const diagram = buildTileDiagram(tiles);
  if (diagram.length === 0) return null;

  return (
    <div
      className={onMovePointerDown ? 'tile-diagram tile-diagram-draggable' : 'tile-diagram'}
      onPointerDown={onMovePointerDown}
      // Suppresses the synthetic click a mouse-type pointerup fires after
      // any drag (however small) from bubbling to the page's click-to-add
      // stain/artwork handler underneath - same reasoning as every other
      // MissionLayoutEditor handle's onClick stopPropagation.
      onClick={onMovePointerDown ? (e) => e.stopPropagation() : undefined}
    >
      {diagram.map((row, y) => (
        <div className="tile-row" key={y}>
          {row.map((cell, x) => (
            <div key={x} className={cell ? 'tile' : 'tile empty'}>
              {cell && tileDisplayCode(cell)}
            </div>
          ))}
        </div>
      ))}
      {onMovePointerDown && <span className="tile-diagram-drag-icon no-print" aria-hidden="true" />}
    </div>
  );
}
