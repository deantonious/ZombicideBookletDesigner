import { useState } from 'react';
import { TILE_NAMES, TOKEN_CATEGORIES, tileImageUrl, tokenImageUrl } from '../../data/assetManifest';
import { useCampaignStore } from '../../store/campaignStore';
import { MAP_CANVAS_SIZE, MAP_GRID_CELLS, GRID_SIZE } from '../../data/mapGeometry';
import { clampPointToTiles, getTileBounds } from './tileDiagram';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';

const TOKEN_CASCADE_STEP = 28;
const TOKEN_CASCADE_SPAN = 8;

// Maps each tab id (the synthetic 'tiles' tab plus every TOKEN_CATEGORIES
// id) to its `tokens.category*` locale key - see the TokenCategory comment
// in assetManifest.ts.
const TAB_LABEL_KEYS: Record<string, string> = {
  tiles: 'tokens.categoryTiles',
  doors: 'tokens.categoryDoors',
  other: 'tokens.categoryOther',
  objectives: 'tokens.categoryObjectives',
  survivors: 'tokens.categorySurvivors',
  zombies: 'tokens.categoryZombies',
};

const TABS = [{ id: 'tiles', names: TILE_NAMES, isTile: true }, ...TOKEN_CATEGORIES.map((c) => ({ ...c, isTile: false }))];

function findFreeGridCell(occupied: Set<string>): { gridX: number; gridY: number } {
  for (let gridY = 0; gridY < MAP_GRID_CELLS; gridY++) {
    for (let gridX = 0; gridX < MAP_GRID_CELLS; gridX++) {
      if (!occupied.has(`${gridX},${gridY}`)) return { gridX, gridY };
    }
  }
  return { gridX: 0, gridY: 0 };
}

export function TilePicker({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addTile = useCampaignStore((s) => s.addTile);
  const addToken = useCampaignStore((s) => s.addToken);
  const [activeTabId, setActiveTabId] = useState(TABS[0].id);

  if (!mission) return null;

  const activeTab = TABS.find((tab) => tab.id === activeTabId) ?? TABS[0];

  function handleAddTile(tileName: string) {
    const occupied = new Set(mission!.map.tiles.map((t) => `${t.gridX},${t.gridY}`));
    const { gridX, gridY } = findFreeGridCell(occupied);
    addTile(missionId, tileName, gridX, gridY);
  }

  function handleAddToken(tokenName: string) {
    // Cascade new tokens diagonally starting from the placed tiles' own
    // bounding box (not the whole canvas) so they land over an actual
    // tile instead of the empty area outside the map - matches the
    // drag-clamp in useFabricCanvas, which keeps tokens within these same
    // bounds once placed.
    const bounds = getTileBounds(mission!.map.tiles);
    const originX = bounds ? bounds.minX * GRID_SIZE : 0;
    const originY = bounds ? bounds.minY * GRID_SIZE : 0;
    const maxX = bounds ? (bounds.maxX + 1) * GRID_SIZE - GRID_SIZE / 2 : MAP_CANVAS_SIZE - GRID_SIZE / 2;
    const maxY = bounds ? (bounds.maxY + 1) * GRID_SIZE - GRID_SIZE / 2 : MAP_CANVAS_SIZE - GRID_SIZE / 2;
    const step = (mission!.map.tokens.length % TOKEN_CASCADE_SPAN) * TOKEN_CASCADE_STEP;
    const cascadeX = Math.min(originX + GRID_SIZE / 2 + step, maxX);
    const cascadeY = Math.min(originY + GRID_SIZE / 2 + step, maxY);
    // The cascade above only respects the tiles' bounding box; for an
    // irregular (non-rectangular) layout that box can include unoccupied
    // notches, so pull the point onto an actual tile the same way the
    // drag-clamp in useFabricCanvas does.
    const { x, y } = clampPointToTiles(mission!.map.tiles, cascadeX, cascadeY);
    addToken(missionId, tokenName, x, y);
  }

  return (
    <div className="tile-picker">
      <div className="tile-picker-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tile-picker-tab${tab.id === activeTabId ? ' active' : ''}`}
            onClick={() => setActiveTabId(tab.id)}
          >
            {t(TAB_LABEL_KEYS[tab.id])}
          </button>
        ))}
      </div>
      <div className="tile-selector">
        {activeTab.isTile
          ? activeTab.names.map((tileName) => (
              <img
                key={tileName}
                className="selectable-tile"
                src={tileImageUrl(tileName)}
                alt={tileName}
                title={tileName}
                onClick={() => handleAddTile(tileName)}
              />
            ))
          : activeTab.names.map((tokenName) => (
              <img
                key={tokenName}
                className="selectable-tile"
                src={tokenImageUrl(tokenName)}
                alt={tokenDisplayName(tokenName, t)}
                title={tokenDisplayName(tokenName, t)}
                onClick={() => handleAddToken(tokenName)}
              />
            ))}
      </div>
    </div>
  );
}
