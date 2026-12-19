import type { PointerEvent as ReactPointerEvent } from 'react';
import { Page } from './Page';
import { CoverFlags } from './CoverFlags';
import { createCoverPage } from '../../data/factories';
import { useCampaignStore } from '../../store/campaignStore';
import { scaleOf } from './previewScale';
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
  const updateCoverPage = useCampaignStore((s) => s.updateCoverPage);
  // A campaign autosaved/imported before coverPage existed won't have it -
  // same undefined-at-runtime caveat as elsewhere in this codebase. Same
  // caveat applies to titleOffsetX/Y specifically, added later still.
  const cover = campaign.coverPage ?? createCoverPage();
  const titleOffsetX = cover.titleOffsetX ?? 0;
  const titleOffsetY = cover.titleOffsetY ?? 0;
  const author = (campaign.author ?? '').trim();
  const showFlags = cover.showFlags ?? true;
  const showAuthor = cover.showAuthor ?? true;

  // Drag-to-reposition the title: writes continuously on every pointermove
  // (like StainSelectionHandles/ArtworkSelectionHandles do for their own
  // drag handles), not just on pointerup, so the title visibly tracks the
  // pointer. The stored offset is a plain pixel delta from the title's
  // default centered position (see .cover-title-block in print.css) - it's
  // applied as an inline-style translate on top of that CSS default, so it
  // travels with the rest of the campaign data (autosave, JSON export, and
  // the print output, which renders from this same component) with no
  // separate plumbing.
  function handleTitlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const baseX = titleOffsetX;
    const baseY = titleOffsetY;
    const s = scaleOf(target);

    function handleMove(moveEvent: PointerEvent) {
      updateCoverPage({
        titleOffsetX: baseX + (moveEvent.clientX - startX) / s,
        titleOffsetY: baseY + (moveEvent.clientY - startY) / s,
      });
    }
    function handleUp() {
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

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

        <div
          className="cover-title-block"
          style={{ transform: `translateX(-50%) translate(${titleOffsetX}px, ${titleOffsetY}px)` }}
          onPointerDown={handleTitlePointerDown}
        >
          <h1 className="cover-title">{campaign.title}</h1>
        </div>

        <div className="cover-footer">
          <div className="cover-hazard-stripe">
            {cover.caption && <div className="cover-caption">{cover.caption}</div>}
          </div>
          {showFlags && <CoverFlags />}
          {showAuthor && author && (
            <div className="cover-author-tag">
              <span className="by">{t('coverPage.authorBy')}</span>
              <span className="name">{author}</span>
            </div>
          )}
        </div>
      </Page>
    </div>
  );
}
