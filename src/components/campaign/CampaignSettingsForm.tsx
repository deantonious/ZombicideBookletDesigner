import { useCampaignStore } from '../../store/campaignStore';
import type { PageSize } from '../../data/types';

export function CampaignSettingsForm() {
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);

  return (
    <div>
      <span className="section-title">Campaign Settings</span>

      <div className="input-group">
        <label htmlFor="campaign-title">Campaign Title</label>
        <input
          id="campaign-title"
          type="text"
          value={campaign.title}
          onChange={(e) => updateCampaignMeta({ title: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label htmlFor="campaign-edition">Required Material</label>
        <input
          id="campaign-edition"
          type="text"
          value={campaign.edition}
          onChange={(e) => updateCampaignMeta({ edition: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label htmlFor="campaign-doc-type">Ribbon Title</label>
        <input
          id="campaign-doc-type"
          type="text"
          value={campaign.docType ?? 'MISSIONS'}
          onChange={(e) => updateCampaignMeta({ docType: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label>Page Size</label>
        <div className="input-row">
          <fieldset className="page-size-selector">
            {(['A4', 'Zombicide'] as PageSize[]).map((size) => (
              <label key={size} style={{ marginRight: '1em' }}>
                <input
                  type="radio"
                  name="page-size"
                  value={size}
                  checked={campaign.pageSize === size}
                  onChange={() => updateCampaignMeta({ pageSize: size })}
                />
                {' '}{size}
              </label>
            ))}
          </fieldset>
        </div>
      </div>
    </div>
  );
}
