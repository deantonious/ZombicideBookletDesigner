import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Two-label pill switch ("Unordered [ ● ] Ordered") sitting on the
 * Objectives heading row - same markup shape as CampaignSettingsForm's
 * A4/Zombicide page-size toggle, but store-connected/`?? default`-read like
 * LegendEnabledToggle. Ordered switches the printed list from a bulleted
 * "in any order" lead-in to a numbered "in the following order" one - see
 * MissionPage.tsx.
 */
export function ObjectivesOrderToggle({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  const ordered = mission.objectivesOrdered ?? false;

  return (
    <label className="toggle-switch objectives-order-toggle">
      <span className={ordered ? 'toggle-option' : 'toggle-option active'}>{t('objectives.unorderedLabel')}</span>
      <input
        type="checkbox"
        checked={ordered}
        onChange={(e) => updateMissionMeta(missionId, { objectivesOrdered: e.target.checked })}
      />
      <span className="toggle-switch-track" />
      <span className={ordered ? 'toggle-option active' : 'toggle-option'}>{t('objectives.orderedLabel')}</span>
    </label>
  );
}
