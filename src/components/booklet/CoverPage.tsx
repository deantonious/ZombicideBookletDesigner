import { Page } from './Page';
import { createCoverPage } from '../../data/factories';
import { useTranslation } from '../../i18n/LocaleContext';
import type { Campaign } from '../../data/types';

/**
 * The optional front cover, generated from the campaign's own title/
 * edition/cover-page settings - not a redrawing of any specific box-art
 * illustration or logo. The illustration is always a user-supplied image
 * (see CoverPageForm); everything else here is generic layout/styling.
 */
export function CoverPage({ campaign }: { campaign: Campaign }) {
  const { t } = useTranslation();
  // A campaign autosaved/imported before coverPage existed won't have it -
  // same undefined-at-runtime caveat as elsewhere in this codebase.
  const cover = campaign.coverPage ?? createCoverPage();

  return (
    <div className="mission-page-row">
      <Page size={campaign.pageSize} className="cover-page">
        <div className="cover-illustration">
          {cover.illustrationDataUrl ? (
            <img src={cover.illustrationDataUrl} alt={t('coverPage.illustrationAlt')} />
          ) : (
            <div className="cover-illustration-placeholder">{t('coverPage.placeholderHint')}</div>
          )}
        </div>

        <div className="cover-title-block">
          <h1 className="cover-title">{campaign.title}</h1>
        </div>

        <div className="cover-footer">
          <div className="cover-hazard-stripe">
            {cover.caption && <div className="cover-caption">{cover.caption}</div>}
          </div>
        </div>
      </Page>
    </div>
  );
}
