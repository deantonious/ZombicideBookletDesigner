import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { MapSector } from '../../data/types';

/**
 * Left-column replacement for TilePicker while the map editor is in
 * Sectors mode: pick/rename/delete sectors and add new ones. Painting
 * itself happens on the canvas overlay (MapEditor).
 */
export function SectorPanel({
  missionId,
  mapId = null,
  sectors,
  activeId,
  onActiveChange,
  onAdd,
  onResetLabel,
}: {
  missionId: string;
  mapId?: string | null;
  sectors: MapSector[];
  activeId: string | null;
  onActiveChange: (id: string) => void;
  onAdd: () => void;
  onResetLabel: (id: string) => void;
}) {
  const { t } = useTranslation();
  const renameSector = useCampaignStore((s) => s.renameSector);
  const removeSector = useCampaignStore((s) => s.removeSector);

  return (
    <div className="sector-panel">
      <div className="sector-panel-title">{t('sectors.title')}</div>
      <p className="sector-panel-hint">{t('sectors.hint')}</p>
      <div className="sector-panel-list">
        {/* The whole row is the selector (no separate radio): clicking it,
           or focusing its name field, makes that sector the active one. */}
        {sectors.map((sector) => (
          <div
            key={sector.id}
            className={sector.id === activeId ? 'sector-panel-row active' : 'sector-panel-row'}
            aria-current={sector.id === activeId ? 'true' : undefined}
            onClick={() => onActiveChange(sector.id)}
          >
            <input
              type="text"
              value={sector.name}
              aria-label={t('sectors.nameLabel')}
              onFocus={() => onActiveChange(sector.id)}
              onChange={(e) => renameSector(missionId, sector.id, e.target.value, mapId)}
            />
            <button
              type="button"
              className="sector-panel-delete"
              title={t('sectors.delete')}
              aria-label={t('sectors.delete')}
              onClick={(e) => {
                e.stopPropagation();
                removeSector(missionId, sector.id, mapId);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="sector-panel-actions">
        <button type="button" className="btn" onClick={onAdd}>
          + {t('sectors.add')}
        </button>
        {activeId && (
          <button type="button" className="btn" onClick={() => onResetLabel(activeId)}>
            {t('sectors.resetLabel')}
          </button>
        )}
      </div>
    </div>
  );
}
