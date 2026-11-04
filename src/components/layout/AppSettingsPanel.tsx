import { useCampaignSetting } from '../../store/campaignSettingsHooks';
import type { MaterialsGroupingMode, TileColourMode } from '../../data/types';
import { useCampaignStore } from '../../store/campaignStore';
import { RIBBON_SIDES, resolveRibbonSide } from '../booklet/ribbonSide';
import type { PageSize, RibbonSide } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';

/** Layout & display controls, rendered inside the Campaign Settings section. */
export function AppSettingsFields() {
  const { t } = useTranslation();
  // All App Settings are campaign fields (Campaign.settings).
  const materialsGrouping = useCampaignSetting('materialsGrouping');
  const sectorGridDivisions = useCampaignSetting('sectorGridDivisions');
  const tileColourMode = useCampaignSetting('tileColourMode');
  const pageNumbers = useCampaignSetting('pageNumbers');
  const updateCampaignSettings = useCampaignStore((s) => s.updateCampaignSettings);
  const setMaterialsGrouping = (materialsGrouping: MaterialsGroupingMode) => updateCampaignSettings({ materialsGrouping });
  const setSectorGridDivisions = (sectorGridDivisions: number) => updateCampaignSettings({ sectorGridDivisions });
  const setTileColourMode = (tileColourMode: TileColourMode) => updateCampaignSettings({ tileColourMode });
  const setPageNumbers = (pageNumbers: boolean) => updateCampaignSettings({ pageNumbers });
  // Campaign setting (exported with the campaign), edited here rather than in the campaign form.
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);
  const ribbonSide = resolveRibbonSide(campaign);
  const RIBBON_SIDE_LABEL: Record<RibbonSide, string> = {
    alternate: 'appSettings.ribbonSideAlternate',
    right: 'appSettings.ribbonSideRight',
    left: 'appSettings.ribbonSideLeft',
  };

  return (
    <>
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
        <label htmlFor="app-settings-sector-divisions" title={t('appSettings.sectorGridDivisionsTooltip')}>
          {t('appSettings.sectorGridDivisions')}
        </label>
        <select
          title={t('appSettings.sectorGridDivisionsTooltip')}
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
        <label htmlFor="app-settings-tile-colours">{t('appSettings.tileColours')}</label>
        <select
          id="app-settings-tile-colours"
          title={t('appSettings.tileColoursTooltip')}
          value={tileColourMode}
          onChange={(e) => setTileColourMode(e.target.value as TileColourMode)}
        >
          <option value="faded">{t('appSettings.tileColoursFaded')}</option>
          <option value="vivid">{t('appSettings.tileColoursVivid')}</option>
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
      <div className="input-group stacked-toggle">
        <label htmlFor="app-settings-page-size">{t('campaign.pageSize')}</label>
        <label className="toggle-switch page-size-toggle">
          <span className={campaign.pageSize === 'A4' ? 'toggle-option active' : 'toggle-option'}>A4</span>
          <input
            id="app-settings-page-size"
            type="checkbox"
            checked={campaign.pageSize === 'Zombicide'}
            onChange={(e) => updateCampaignMeta({ pageSize: (e.target.checked ? 'Zombicide' : 'A4') as PageSize })}
          />
          <span className="toggle-switch-track" />
          <span className={campaign.pageSize === 'Zombicide' ? 'toggle-option active' : 'toggle-option'}>
            Zombicide
          </span>
        </label>
      </div>
      <div className="input-group stacked-toggle">
        <label htmlFor="app-settings-page-numbers">{t('appSettings.pageNumbers')}</label>
        <label className="toggle-switch">
          <input
            id="app-settings-page-numbers"
            type="checkbox"
            role="switch"
            checked={pageNumbers}
            onChange={(e) => setPageNumbers(e.target.checked)}
          />
          <span className="toggle-switch-track" />
        </label>
      </div>
    </>
  );
}
