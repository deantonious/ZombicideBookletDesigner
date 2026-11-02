import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { EDITION_THEMES, getEditionTheme } from '../../data/editionThemes';
import type { PageSize } from '../../data/types';

export function CampaignSettingsForm() {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);

  return (
    <div>
      <span className="section-title">{t('campaign.settingsTitle')}</span>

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
        <input
          id="campaign-ribbon-edition"
          type="text"
          // Shows the inherited theme label until the user types something -
          // while no override is stored (ribbonEdition undefined), the ribbon
          // keeps following the Game Edition selector above.
          value={campaign.ribbonEdition ?? t(getEditionTheme(campaign.edition).labelKey)}
          onChange={(e) => updateCampaignMeta({ ribbonEdition: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label htmlFor="campaign-ribbon-alternate">{t('campaign.ribbonAlternate')}</label>
        <label className="toggle-switch" title={t('campaign.ribbonAlternateTooltip')}>
          <input
            id="campaign-ribbon-alternate"
            type="checkbox"
            checked={campaign.ribbonAlternate ?? false}
            onChange={(e) => updateCampaignMeta({ ribbonAlternate: e.target.checked })}
          />
          <span className="toggle-switch-track" />
        </label>
      </div>

      <div className="input-group">
        <label>{t('campaign.pageSize')}</label>
        <label className="toggle-switch page-size-toggle">
          <span className={campaign.pageSize === 'A4' ? 'toggle-option active' : 'toggle-option'}>A4</span>
          <input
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
    </div>
  );
}
