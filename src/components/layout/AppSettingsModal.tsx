import { useAppSettingsStore, type MaterialsGroupingMode } from '../../store/appSettingsStore';
import { useTranslation } from '../../i18n/LocaleContext';

export function AppSettingsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const materialsGrouping = useAppSettingsStore((s) => s.materialsGrouping);
  const setMaterialsGrouping = useAppSettingsStore((s) => s.setMaterialsGrouping);

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('appSettings.title')}</span>
        </div>
        <div className="modal-body">
          <div className="input-group">
            <label htmlFor="app-settings-materials-grouping">{t('appSettings.materialsGrouping')}</label>
            <select
              id="app-settings-materials-grouping"
              value={materialsGrouping}
              onChange={(e) => setMaterialsGrouping(e.target.value as MaterialsGroupingMode)}
            >
              <option value="expansion">{t('appSettings.materialsGroupingExpansion')}</option>
              <option value="game">{t('appSettings.materialsGroupingGame')}</option>
            </select>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
