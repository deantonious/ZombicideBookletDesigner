import { PanelSection } from '../layout/PanelSection';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { EDITION_THEMES, getEditionTheme } from '../../data/editionThemes';
import { AppSettingsFields } from '../layout/AppSettingsPanel';
import { RibbonColorField } from './RibbonColorField';

export function CampaignSettingsForm() {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);

  return (
    <PanelSection
      id="campaign"
      title={t('campaign.settingsTitle')}
      subtitle={campaign.title || t('campaignLibrary.untitled')}
    >

      <div className="input-group">
        <label htmlFor="campaign-title">{t('campaign.title')}</label>
        <input
          id="campaign-title"
          type="text"
          value={campaign.title}
          onChange={(e) => updateCampaignMeta({ title: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label htmlFor="campaign-author">{t('campaign.author')}</label>
        <input
          id="campaign-author"
          type="text"
          placeholder={t('campaign.authorPlaceholder')}
          value={campaign.author ?? ''}
          onChange={(e) => updateCampaignMeta({ author: e.target.value })}
        />
      </div>

      <div className="input-group stacked-toggle">
        <label htmlFor="campaign-author-first-mission" title={t('campaign.showAuthorOnFirstMissionTooltip')}>
          {t('campaign.showAuthorOnFirstMission')}
        </label>
        <label className="toggle-switch page-size-toggle" title={t('campaign.showAuthorOnFirstMissionTooltip')}>
          <span className={campaign.showAuthorOnFirstMission ? 'toggle-option' : 'toggle-option active'}>
            {t('appSettings.pageNumbersOff')}
          </span>
          <input
            id="campaign-author-first-mission"
            type="checkbox"
            role="switch"
            checked={campaign.showAuthorOnFirstMission ?? false}
            onChange={(e) => updateCampaignMeta({ showAuthorOnFirstMission: e.target.checked })}
          />
          <span className="toggle-switch-track" />
          <span className={campaign.showAuthorOnFirstMission ? 'toggle-option active' : 'toggle-option'}>
            {t('appSettings.pageNumbersOn')}
          </span>
        </label>
      </div>

      <div className="input-group">
        <label htmlFor="campaign-edition">{t('campaign.edition')}</label>
        <select
          id="campaign-edition"
          value={getEditionTheme(campaign.edition).id}
          onChange={(e) => updateCampaignMeta({ edition: e.target.value })}
        >
          {Object.values(EDITION_THEMES).map((theme) => (
            <option key={theme.id} value={theme.id}>
              {t(theme.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <hr className="sidebar-divider" />

      <div className="input-group">
        <label htmlFor="campaign-doc-type">{t('campaign.ribbonTitle')}</label>
        <input
          id="campaign-doc-type"
          type="text"
          value={campaign.docType ?? 'MISSIONS'}
          onChange={(e) => updateCampaignMeta({ docType: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label htmlFor="campaign-ribbon-edition">{t('campaign.ribbonEdition')}</label>
        <div className="ribbon-edition-row">
          <input
            id="campaign-ribbon-edition"
            type="text"
            // Shows the inherited theme label until the user types something -
            // while no override is stored (ribbonEdition undefined), the ribbon
            // keeps following the Game Edition selector above.
            value={campaign.ribbonEdition ?? t(getEditionTheme(campaign.edition).labelKey)}
            onChange={(e) => updateCampaignMeta({ ribbonEdition: e.target.value })}
          />
          {campaign.ribbonEdition !== undefined && (
            <button
              type="button"
              className="icon-btn"
              title={t('campaign.ribbonEditionReset')}
              aria-label={t('campaign.ribbonEditionReset')}
              onClick={() => updateCampaignMeta({ ribbonEdition: undefined })}
            >
              ↺
            </button>
          )}
        </div>
      </div>

      <RibbonColorField />

      <AppSettingsFields />
    </PanelSection>
  );
}
