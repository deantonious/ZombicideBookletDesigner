import { useRef } from 'react';
import { CollapsibleSection } from '../layout/CollapsibleSection';
import { useCampaignStore } from '../../store/campaignStore';
import { createCoverPage } from '../../data/factories';
import { readFileAsDataUrl } from '../../utils/readFileAsDataUrl';
import { useTranslation } from '../../i18n/LocaleContext';

export function CoverPageForm() {
  const { t } = useTranslation();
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
    <CollapsibleSection
      id="cover"
      title={t('cover.title')}
      actions={
        <label className="toggle-switch" title={t('cover.includeTooltip')}>
          <input
            type="checkbox"
            checked={cover.enabled}
            onChange={(e) => updateCoverPage({ enabled: e.target.checked })}
          />
          <span className="toggle-switch-track" />
        </label>
      }
    >

      <div className="input-group">
        <label htmlFor="cover-caption">{t('cover.caption')}</label>
        <input
          id="cover-caption"
          type="text"
          value={cover.caption}
          onChange={(e) => updateCoverPage({ caption: e.target.value })}
        />
      </div>

      <div className="cover-toggles-row">
        <div className="input-group stacked-toggle">
          <label htmlFor="cover-show-flags">{t('cover.showFlags')}</label>
          <label className="toggle-switch page-size-toggle">
            <span className={(cover.showFlags ?? true) ? 'toggle-option' : 'toggle-option active'}>
              {t('appSettings.pageNumbersOff')}
            </span>
            <input
              id="cover-show-flags"
              type="checkbox"
              role="switch"
              checked={cover.showFlags ?? true}
              onChange={(e) => updateCoverPage({ showFlags: e.target.checked })}
            />
            <span className="toggle-switch-track" />
            <span className={(cover.showFlags ?? true) ? 'toggle-option active' : 'toggle-option'}>
              {t('appSettings.pageNumbersOn')}
            </span>
          </label>
        </div>
        <div className="input-group stacked-toggle">
          <label htmlFor="cover-show-author">{t('cover.showAuthor')}</label>
          <label className="toggle-switch page-size-toggle">
            <span className={(cover.showAuthor ?? true) ? 'toggle-option' : 'toggle-option active'}>
              {t('appSettings.pageNumbersOff')}
            </span>
            <input
              id="cover-show-author"
              type="checkbox"
              role="switch"
              checked={cover.showAuthor ?? true}
              onChange={(e) => updateCoverPage({ showAuthor: e.target.checked })}
            />
            <span className="toggle-switch-track" />
            <span className={(cover.showAuthor ?? true) ? 'toggle-option active' : 'toggle-option'}>
              {t('appSettings.pageNumbersOn')}
            </span>
          </label>
        </div>
      </div>

      <div className="input-group">
        <label>{t('cover.illustration')}</label>
        <div className="cover-illustration-controls">
          {cover.illustrationDataUrl ? (
            <div className="cover-illustration-preview">
              <img
                className="cover-illustration-thumb"
                src={cover.illustrationDataUrl}
                alt={t('cover.illustrationAlt')}
              />
              <div className="cover-illustration-overlay">
                <button type="button" onClick={() => fileInputRef.current?.click()}>
                  {t('cover.replaceImage')}
                </button>
                <button type="button" onClick={() => updateCoverPage({ illustrationDataUrl: null })}>
                  {t('common.remove')}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
              {t('cover.uploadImage')}
            </button>
          )}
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
    </CollapsibleSection>
  );
}
