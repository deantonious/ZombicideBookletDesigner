import { useRef } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { createCoverPage } from '../../data/factories';
import { readFileAsDataUrl } from '../../utils/readFileAsDataUrl';

export function CoverPageForm() {
  const campaign = useCampaignStore((s) => s.campaign);
  const updateCoverPage = useCampaignStore((s) => s.updateCoverPage);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // A campaign autosaved/imported before coverPage existed won't have it -
  // same undefined-at-runtime caveat as elsewhere in this codebase.
  const cover = campaign.coverPage ?? createCoverPage();

  async function handleIllustrationFile(file: File) {
    const dataUrl = await readFileAsDataUrl(file);
    updateCoverPage({ illustrationDataUrl: dataUrl });
  }

  return (
    <div>
      <div className="section-title-row">
        <span className="section-title">Cover Page</span>
        <label className="toggle-switch" title="Include a cover page">
          <input
            type="checkbox"
            checked={cover.enabled}
            onChange={(e) => updateCoverPage({ enabled: e.target.checked })}
          />
          <span className="toggle-switch-track" />
        </label>
      </div>

      <div className="input-group">
        <label htmlFor="cover-caption">Caption</label>
        <input
          id="cover-caption"
          type="text"
          value={cover.caption}
          onChange={(e) => updateCoverPage({ caption: e.target.value })}
        />
      </div>

      <div className="input-group">
        <label>Illustration</label>
        <div className="cover-illustration-controls">
          {cover.illustrationDataUrl && (
            <img className="cover-illustration-thumb" src={cover.illustrationDataUrl} alt="Cover illustration preview" />
          )}
          <div className="control-buttons">
            <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
              {cover.illustrationDataUrl ? 'Replace Image' : 'Upload Image'}
            </button>
            {cover.illustrationDataUrl && (
              <button type="button" className="btn" onClick={() => updateCoverPage({ illustrationDataUrl: null })}>
                Remove
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleIllustrationFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
