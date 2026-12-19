import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { resolveArrangement } from '../../data/missionArrangement';
import { usePaginationStore } from '../../store/paginationStore';
import type { MapSlot } from '../../data/types';

type Choice = 'auto' | 'mission' | 'own' | 'extra';

const CHOICE_OF: Record<MapSlot, Choice> = {
  auto: 'auto',
  missionBelow: 'mission',
  missionColumn: 'mission',
  ownPage: 'own',
  extraBelow: 'extra',
  extraColumn: 'extra',
};
const SLOT_OF: Record<Choice, MapSlot> = { auto: 'auto', mission: 'missionBelow', own: 'ownPage', extra: 'extraBelow' };

/**
 * Where the main map prints (`Mission.arrangement.map`, the same setting as the map chip of the Mission layout row in
 * the Edit Mission window): automatic / on the mission page / on its own page / on the extra page. Lives in
 * MapEditModal's footer with the other layout controls. When the slot is 'auto' and the booklet actually put the map on
 * its own page (paginationStore, mirrored from MissionPage's onPagination), the select DISPLAYS 'Own page' without
 * writing it. The finer slots (end of the right column) are chosen in the Mission layout row; here they show as
 * "mission page" / "extra page" and changing to the same entry does not touch them.
 */
export function MapOwnPageSelect({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const setMissionArrangement = useCampaignStore((s) => s.setMissionArrangement);
  const effectiveOwnPage = usePaginationStore((s) => s.ownPageByMission[missionId]);

  if (!mission) return null;

  const arrangement = resolveArrangement(mission);
  const stored = CHOICE_OF[arrangement.map];
  const value: Choice = stored === 'auto' && effectiveOwnPage ? 'own' : stored;

  return (
    <label className="map-own-page-select" title={t('mission.mapOwnPageTooltip')}>
      {t('mission.mapOwnPage')}
      <select
        value={value}
        onChange={(e) => {
          const next = e.target.value as Choice;
          if (next === stored) return;
          setMissionArrangement(missionId, { ...arrangement, map: SLOT_OF[next] });
        }}
      >
        <option value="auto">{t('mission.mapOwnPageAuto')}</option>
        <option value="mission">{t('mission.mapOwnPageOff')}</option>
        <option value="own">{t('mission.mapOwnPageOn')}</option>
        <option value="extra">{t('mission.mapOwnPageExtra')}</option>
      </select>
    </label>
  );
}
