import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { getTileDiagramChips } from '../map/tileDiagram';
import { tileDisplayCode } from '../../data/tileDisplay';
import { gameAndExpansionForTile } from '../map/useGameSelector';
import { gameColor } from '../../data/gameColors';
import type { PlacedTile } from '../../data/types';

export function TileDiagramView({
  tiles,
  campaignGame,
  onMovePointerDown,
}: {
  tiles: PlacedTile[];
  // The campaign's own selected edition theme id (see MissionPage) - a
  // tile whose own game (gameAndExpansionForTile) matches this stays
  // plain black text; only a tile from a *different* game gets its code
  // colored (gameColors.ts). The chip square itself always stays the
  // default grey (.tile in print.css) either way - only the tile-code
  // text is ever colored.
  campaignGame: string;
  /** Layout-editor move drag (MissionLayoutEditor) - attached directly to
   * this component's own root instead of a separate grip element, so the
   * whole diagram is draggable from anywhere, discoverable via the
   * hover-revealed drag icon + grab cursor (.tile-diagram-draggable in
   * editor.css) instead of a small corner dot. */
  onMovePointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const { chips, widthCells, heightCells } = getTileDiagramChips(tiles);
  if (chips.length === 0) return null;

  function chipTextColor(tileName: string): CSSProperties | undefined {
    const location = gameAndExpansionForTile(tileName);
    if (!location || location.game === campaignGame) return undefined;
    return { color: gameColor(location.game) };
  }

  return (
    <div
      className={onMovePointerDown ? 'tile-diagram tile-diagram-draggable' : 'tile-diagram'}
      onPointerDown={onMovePointerDown}
      style={{ '--diagram-w': widthCells, '--diagram-h': heightCells } as CSSProperties}
      // Suppresses the synthetic click a mouse-type pointerup fires after
      // any drag (however small) from bubbling to the page's click-to-add
      // stain/artwork handler underneath - same reasoning as every other
      // MissionLayoutEditor handle's onClick stopPropagation.
      onClick={onMovePointerDown ? (e) => e.stopPropagation() : undefined}
    >
      {chips.map((chip, i) => (
        <div
          key={i}
          className="tile"
          style={{ '--chip-x': chip.x, '--chip-y': chip.y, ...chipTextColor(chip.name) } as CSSProperties}
        >
          {tileDisplayCode(chip.name)}
        </div>
      ))}
      {onMovePointerDown && <span className="tile-diagram-drag-icon no-print" aria-hidden="true" />}
    </div>
  );
}
