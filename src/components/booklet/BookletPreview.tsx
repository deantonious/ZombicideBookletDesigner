import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { missionFirstPageIndexes } from './ribbonSide';
import { useCampaignStore } from '../../store/campaignStore';
import { MissionPage } from './MissionPage';
import { CoverPage } from './CoverPage';
import { FloatingToolbars } from './FloatingToolbars';
import { useTranslation } from '../../i18n/LocaleContext';
import { editionThemeCssVars, getEditionTheme } from '../../data/editionThemes';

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

  // Which missions put their main map on its own page (reported by each
  // MissionPage, which owns that decision) - needed to number every printed
  // sheet in order for the alternating ribbon (ribbonSide.ts).
  const [ownPageByMission, setOwnPageByMission] = useState<Record<string, boolean>>({});
  const handleOwnPage = useCallback((missionId: string, ownPage: boolean) => {
    setOwnPageByMission((prev) => (prev[missionId] === ownPage ? prev : { ...prev, [missionId]: ownPage }));
  }, []);
  const firstPageIndexes = useMemo(
    () => missionFirstPageIndexes({ missions: campaign.missions, coverPage: campaign.coverPage }, ownPageByMission),
    [campaign.missions, campaign.coverPage, ownPageByMission],
  );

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
        // FloatingToolbars keeps rendering on top of the cover instead of
        // hiding like it's supposed to with no mission in view.
        setActiveMissionId(current);
      },
      { root: null, rootMargin: '0px 0px -70% 0px', threshold: 0 },
    );

    pages.forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [missionIds, setActiveMissionId]);

  const coverEnabled = campaign.coverPage?.enabled ?? false;

  if (campaign.missions.length === 0 && !coverEnabled) {
    return (
      <div className="booklet-empty-hint">
        <p>{t('bookletPreview.emptyHint')}</p>
      </div>
    );
  }

  return (
    <div className="booklet-pages" ref={containerRef} style={editionThemeCssVars(editionTheme)}>
      <FloatingToolbars pageSize={campaign.pageSize} />
      {coverEnabled && <CoverPage campaign={campaign} />}
      {campaign.missions.map((mission) => (
        <MissionPage
          key={mission.id}
          mission={mission}
          pageSize={campaign.pageSize}
          docType={campaign.docType ?? 'MISSIONS'}
          edition={editionLabel}
          // Whitespace-only override falls back to the theme label rather
          // than rendering a blank ribbon.
          ribbonEdition={campaign.ribbonEdition?.trim() || editionLabel}
          campaignGame={editionTheme.id}
          firstPageIndex={firstPageIndexes[mission.id] ?? 0}
          ribbonAlternate={campaign.ribbonAlternate ?? false}
          onOwnPage={handleOwnPage}
          onEditMap={onEditMap}
        />
      ))}
    </div>
  );
}
