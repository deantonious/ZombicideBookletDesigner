import { useAppSettingsStore, type MaterialsGroupingMode } from '../../store/appSettingsStore';
import { useCampaignStore } from '../../store/campaignStore';
import { RIBBON_SIDES, resolveRibbonSide } from '../booklet/ribbonSide';
import type { RibbonSide } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';

export function AppSettingsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const materialsGrouping = useAppSettingsStore((s) => s.materialsGrouping);
  const setMaterialsGrouping = useAppSettingsStore((s) => s.setMaterialsGrouping);
  const sectorGridDivisions = useAppSettingsStore((s) => s.sectorGridDivisions);
  const setSectorGridDivisions = useAppSettingsStore((s) => s.setSectorGridDivisions);
  // Campaign setting (exported with the campaign), edited here rather than in the sidebar form.
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);
  const ribbonSide = resolveRibbonSide(campaign);
  const RIBBON_SIDE_LABEL: Record<RibbonSide, string> = {
    alternate: 'appSettings.ribbonSideAlternate',
    right: 'appSettings.ribbonSideRight',
    left: 'appSettings.ribbonSideLeft',
  };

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
          <div className="input-group">
            <label htmlFor="app-settings-sector-divisions">{t('appSettings.sectorGridDivisions')}</label>
            <select
              id="app-settings-sector-divisions"
              value={sectorGridDivisions}
              onChange={(e) => setSectorGridDivisions(Number(e.target.value))}
            >
              {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>
                  {n} x {n}
                </option>
              ))}
            </select>
          </div>
          <div className="input-group">
            <label htmlFor="app-settings-ribbon-side">{t('appSettings.ribbonSide')}</label>
            <select
              id="app-settings-ribbon-side"
              title={t('appSettings.ribbonSideTooltip')}
              value={ribbonSide}
              onChange={(e) => updateCampaignMeta({ ribbonSide: e.target.value as RibbonSide })}
            >
              {RIBBON_SIDES.map((side) => (
                <option key={side} value={side}>
                  {t(RIBBON_SIDE_LABEL[side])}
                </option>
              ))}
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
