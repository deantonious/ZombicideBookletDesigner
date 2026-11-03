import { useCampaignStore } from '../../store/campaignStore';
import { usePaginationStore } from '../../store/paginationStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Per-mission switch for putting the map on its own booklet page
 * (Mission.layout.mapOwnPage, default 'auto' - see missionLayout.ts's
 * decideMapOwnPage). Lives in MapEditModal's footer with the other layout
 * controls; 'auto' is stored as an absent key so a default mission carries
 * no layout override at all. When the stored mode is 'auto' and the booklet
 * actually put the map on its own page (paginationStore, mirrored from
 * MissionPage's onPagination), the select DISPLAYS 'Own page' without writing
 * 'on' into the mission data.
 */
export function MapOwnPageSelect({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);
  const effectiveOwnPage = usePaginationStore((s) => s.ownPageByMission[missionId]);

  if (!mission) return null;

  const stored = mission.layout?.mapOwnPage ?? 'auto';
  const value = stored === 'auto' && effectiveOwnPage ? 'on' : stored;

  return (
    <label className="map-own-page-select" title={t('mission.mapOwnPageTooltip')}>
      {t('mission.mapOwnPage')}
      <select
        value={value}
        onChange={(e) => {
          const next = e.target.value as 'auto' | 'on' | 'off';
          updateMissionLayout(missionId, { mapOwnPage: next === 'auto' ? undefined : next });
        }}
      >
        <option value="auto">{t('mission.mapOwnPageAuto')}</option>
        <option value="on">{t('mission.mapOwnPageOn')}</option>
        <option value="off">{t('mission.mapOwnPageOff')}</option>
      </select>
    </label>
  );
}
