import { useState } from 'react';
import { tileImageUrl } from '../../data/assetManifest';
import type { TileColour } from '../../data/cards/tileArt';
import { tileDisplayCode } from '../../data/tileDisplay';
import { useTranslation } from '../../i18n/LocaleContext';
import { GameSelectorRow } from '../map/GameSelectorRow';
import { expansionTabsForGame, tileNamesForGameExpansion } from '../map/tileCatalog';
import { gameAndExpansionForTile, useGameSelector } from '../map/useGameSelector';

/**
 * Click-to-select board tile picker for Objective cards.
 * Reuses the map editor's game/expansion tabs and tile catalog, with no uploads.
 */
export function CardTilePicker({
  tileName,
  tileColour,
  onSelectTile,
  onChangeColour,
}: {
  tileName: string;
  tileColour: TileColour;
  onSelectTile: (name: string) => void;
  onChangeColour: (colour: TileColour) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { activeGame, setActiveGame, activeExpansion, setActiveExpansion, selectGameAndExpansion } =
    useGameSelector();

  const expansionTabs = expansionTabsForGame(activeGame);
  const tiles = tileNamesForGameExpansion(activeGame, activeExpansion);

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const loc = gameAndExpansionForTile(tileName);
        if (loc) selectGameAndExpansion(loc.game, loc.expansion);
      }
      return next;
    });
  }

  return (
    <div className="card-tile-picker">
      <div className="card-tile-picker-bar">
        <button type="button" className="btn btn-sm card-tile-current-btn" onClick={toggleOpen}>
          <img
            src={tileImageUrl(tileName, tileColour)}
            alt={tileDisplayCode(tileName)}
            className="card-tile-current-thumb"
          />
          <span>{tileDisplayCode(tileName)}</span>
        </button>

        <div className="card-segmented" role="group" aria-label={t('cards.objective.tileColour')}>
          <button
            type="button"
            className={tileColour === 'vivid' ? 'is-active' : undefined}
            onClick={() => onChangeColour('vivid')}
          >
            {t('cards.objective.colourVivid')}
          </button>
          <button
            type="button"
            className={tileColour === 'faded' ? 'is-active' : undefined}
            onClick={() => onChangeColour('faded')}
          >
            {t('cards.objective.colourFaded')}
          </button>
        </div>
      </div>

      {open && (
        <div className="card-tile-picker-panel">
          <GameSelectorRow activeGame={activeGame} onChange={setActiveGame} />
          <div className="tile-picker-tab-row">
            <div className="tile-picker-row-label">{t('tokens.expansionLabel')}</div>
            <div className="tile-picker-tabs">
              {expansionTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`tile-picker-tab${tab.id === activeExpansion ? ' active' : ''}`}
                  onClick={() => setActiveExpansion(tab.id)}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="card-tile-grid">
            {tiles.map((name) => {
              const code = tileDisplayCode(name);
              const isSelected = name === tileName;
              return (
                <button
                  key={name}
                  type="button"
                  className={`card-builtin-tile${isSelected ? ' is-selected' : ''}`}
                  title={code}
                  onClick={() => {
                    onSelectTile(name);
                    setOpen(false);
                  }}
                >
                  <img src={tileImageUrl(name, tileColour)} alt={code} loading="lazy" />
                  <span>{code}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
