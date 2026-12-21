import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { usePreviewScale } from './usePreviewScale';
import { usePaginationStore } from '../../store/paginationStore';
import { missionFirstPageIndexes, resolveRibbonSide } from './ribbonSide';
import { useCampaignStore } from '../../store/campaignStore';
import { MissionPage } from './MissionPage';
import { CoverPage } from './CoverPage';
import { useTranslation } from '../../i18n/LocaleContext';
import { editionThemeCssVars, getEditionTheme } from '../../data/editionThemes';
import { resolveRibbonColor } from '../../data/ribbonColor';
import { useRibbonColorVars } from './useRibbonColorVars';

export function BookletPreview({ onEditMap }: { onEditMap: (missionId: string, mapId?: string | null) => void }) {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const setActiveMissionId = useCampaignStore((s) => s.setActiveMissionId);
  const containerRef = useRef<HTMLDivElement>(null);
  const missionIds = campaign.missions.map((m) => m.id).join(',');
  // Every mission/cover page renders inside this one wrapper, so the theme's
  // CSS custom properties (consumed by print.css) only need setting once
  // here to cascade to all of them - see editionThemes.ts. The resolved
  // display name (not the raw `campaign.edition` theme id) is what each
  // mission's "Materials needed: ..." line shows, and is also the side
  // ribbon's default edition text - unless `campaign.ribbonEdition`
  // overrides it, see the ribbonEdition prop passed to MissionPage below.
  const editionTheme = getEditionTheme(campaign.edition);
  const editionLabel = t(editionTheme.labelKey);
  const ribbonHex = resolveRibbonColor(campaign);
  const ribbonColorVars = useRibbonColorVars(editionTheme, ribbonHex);

  // How each mission paginates (reported by its MissionPage, which owns those
  // decisions): whether its main map is on its own page and how many sheets its
  // text takes (more than one when the text flows onto continuation pages) -
  // needed to number every printed sheet in order for the alternating ribbon
  // (ribbonSide.ts).
  const [paginationByMission, setPaginationByMission] = useState<Record<string, { ownPage: boolean; textPages: number; appendixPages: number }>>({});
  const handlePagination = useCallback((missionId: string, pagination: { ownPage: boolean; textPages: number; appendixPages: number }) => {
    usePaginationStore.getState().setOwnPage(missionId, pagination.ownPage);
    setPaginationByMission((prev) =>
      prev[missionId]?.ownPage === pagination.ownPage && prev[missionId]?.textPages === pagination.textPages &&
      prev[missionId]?.appendixPages === pagination.appendixPages
        ? prev
        : { ...prev, [missionId]: pagination },
    );
  }, []);
  const firstPageIndexes = useMemo(() => {
    const ownPage: Record<string, boolean> = {};
    const textPages: Record<string, number> = {};
    const appendixPages: Record<string, number> = {};
    for (const [id, p] of Object.entries(paginationByMission)) {
      ownPage[id] = p.ownPage;
      textPages[id] = p.textPages;
      appendixPages[id] = p.appendixPages;
    }
    return missionFirstPageIndexes({ missions: campaign.missions, coverPage: campaign.coverPage }, ownPage, textPages, appendixPages);
  }, [campaign.missions, campaign.coverPage, paginationByMission]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pages = Array.from(container.querySelectorAll<HTMLElement>('[data-mission-id]'));
    if (pages.length === 0) return;

    // Scrollspy: shrink the observed area to a thin band near the top of
    // the viewport (rootMargin), so a page is "intersecting" only while
    // its top edge is passing through that band. Of everything currently
    // intersecting, the last one in reading order is the page whose top
    // has most recently scrolled past the band - i.e. the one the user is
    // currently reading.
    const intersecting = new Map<Element, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) intersecting.set(entry.target, entry.isIntersecting);
        let current: string | null = null;
        for (const page of pages) {
          if (intersecting.get(page)) current = page.dataset.missionId ?? null;
        }
        // Must set null too, not just skip the update when nothing
        // intersects (e.g. the cover page is still in view, before any
        // mission page has scrolled into the band) - otherwise
        // activeMissionId is left stuck at whatever it was previously (the
        // first mission, per loadCampaign's initial default), and
        // the sidebar's Stains section keeps targeting the first mission while
        // the cover is in view instead of showing "no mission in view".
        setActiveMissionId(current);
      },
      { root: null, rootMargin: '0px 0px -70% 0px', threshold: 0 },
    );

    pages.forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [missionIds, setActiveMissionId]);

  const coverEnabled = campaign.coverPage?.enabled ?? false;
  const hasPages = campaign.missions.length > 0 || coverEnabled;
  const previewScale = usePreviewScale(containerRef, campaign.pageSize, hasPages);

  if (!hasPages) {
    return (
      <div className="booklet-empty-hint">
        <p>{t('bookletPreview.emptyHint')}</p>
      </div>
    );
  }

  return (
    <div
      className="booklet-pages"
      ref={containerRef}
      style={{ ...editionThemeCssVars(editionTheme), ...ribbonColorVars, '--preview-scale': previewScale } as CSSProperties}
    >
      {coverEnabled && <CoverPage campaign={campaign} />}
      {campaign.missions.map((mission, index) => (
        <MissionPage
          key={mission.id}
          mission={mission}
          pageSize={campaign.pageSize}
          docType={campaign.docType ?? 'MISSIONS'}
          edition={editionLabel}
          // Undefined inherits the theme label; '' or whitespace hides the edition half.
          ribbonEdition={campaign.ribbonEdition ?? editionLabel}
          campaignGame={editionTheme.id}
          authorCredit={
            index === 0 && campaign.showAuthorOnFirstMission
              ? (campaign.author ?? '').trim() || undefined
              : undefined
          }
          firstPageIndex={firstPageIndexes[mission.id] ?? 0}
          ribbonSide={resolveRibbonSide(campaign)}
          onPagination={handlePagination}
          onEditMap={onEditMap}
        />
      ))}
    </div>
  );
}
