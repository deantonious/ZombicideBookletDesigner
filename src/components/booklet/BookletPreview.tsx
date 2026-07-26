import { useEffect, useRef } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { MissionPage } from './MissionPage';
import { CoverPage } from './CoverPage';
import { FloatingToolbars } from './FloatingToolbars';
import { useTranslation } from '../../i18n/LocaleContext';

export function BookletPreview({ onEditMap }: { onEditMap: (missionId: string) => void }) {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const setActiveMissionId = useCampaignStore((s) => s.setActiveMissionId);
  const containerRef = useRef<HTMLDivElement>(null);
  const missionIds = campaign.missions.map((m) => m.id).join(',');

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
        if (current) setActiveMissionId(current);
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
    <div className="booklet-pages" ref={containerRef}>
      <FloatingToolbars pageSize={campaign.pageSize} />
      {coverEnabled && <CoverPage campaign={campaign} />}
      {campaign.missions.map((mission) => (
        <MissionPage
          key={mission.id}
          mission={mission}
          pageSize={campaign.pageSize}
          docType={campaign.docType ?? 'MISSIONS'}
          edition={campaign.edition}
          onEditMap={onEditMap}
        />
      ))}
    </div>
  );
}
