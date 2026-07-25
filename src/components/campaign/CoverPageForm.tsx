import { useRef } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { createCoverPage } from '../../data/factories';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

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
      <span className="section-title">Cover Page</span>

      <div className="input-group">
        <label>
          <input
            type="checkbox"
            checked={cover.enabled}
            onChange={(e) => updateCoverPage({ enabled: e.target.checked })}
          />
          {' '}Include a cover page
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
        <label htmlFor="cover-flags">Language Flags</label>
        <input
          id="cover-flags"
          type="text"
          value={cover.flags}
          placeholder="🇬🇧🇺🇸"
          onChange={(e) => updateCoverPage({ flags: e.target.value })}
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
