import { CollapsibleSection } from '../layout/CollapsibleSection';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { EDITION_THEMES, getEditionTheme } from '../../data/editionThemes';
import { AppSettingsFields } from '../layout/AppSettingsPanel';

export function CampaignSettingsForm() {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);

  return (
    <CollapsibleSection id="campaign" title={t('campaign.settingsTitle')}>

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

      <AppSettingsFields />
    </CollapsibleSection>
  );
}
