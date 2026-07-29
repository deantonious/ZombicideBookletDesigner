import { useTranslation } from '../../i18n/LocaleContext';
import { GAME_TABS, type AnyGameId } from './useGameSelector';

/**
 * The map editor's top row: which game line's tiles/tokens TilePicker (the
 * browser column below) shows. Rendered full-width above the browser/canvas
 * columns (see MapEditor) rather than nested inside the narrow, fixed-width
 * browser column it used to live in - with 7 game tabs, the fixed 330px
 * column forced this row to wrap onto multiple lines; the full modal width
 * gives it room to lay out in one.
 */
export function GameSelectorRow({
  activeGame,
  onChange,
}: {
  activeGame: AnyGameId;
  onChange: (game: AnyGameId) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="tile-picker-tab-row map-editor-game-row">
      <div className="tile-picker-row-label">{t('tokens.gameLabel')}</div>
      <div className="tile-picker-tabs tile-picker-game-tabs">
        {GAME_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tile-picker-tab${tab.id === activeGame ? ' active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>
    </div>
  );
}
