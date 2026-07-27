import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Replaces LegendPositionSelect in MapEditModal's footer - positioning is
 * now done by dragging the legend directly in the booklet preview (see
 * MissionLayoutEditor's legend move handle), so the only thing left for
 * the map editor to control is whether the legend renders at all.
 */
export function LegendEnabledToggle({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  const enabled = mission.legendEnabled ?? true;

  return (
    <label className="toggle-switch" title={t('mission.legendEnabled')}>
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => updateMissionMeta(missionId, { legendEnabled: e.target.checked })}
      />
      <span className="toggle-switch-track" />
      {t('mission.legendEnabled')}
    </label>
  );
}
