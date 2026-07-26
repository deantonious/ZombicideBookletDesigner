import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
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
        <input
          id="campaign-edition"
          type="text"
          value={campaign.edition}
          onChange={(e) => updateCampaignMeta({ edition: e.target.value })}
        />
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
