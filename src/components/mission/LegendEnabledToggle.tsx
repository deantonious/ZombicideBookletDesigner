import { mapLegendEnabled } from '../../data/extraMaps';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Replaces LegendPositionSelect in MapEditModal's footer - positioning is
 * now done by dragging the legend directly in the booklet preview (see
 * MissionLayoutEditor's legend move handle), so the only thing left for
 * the map editor to control is whether the legend renders at all. Per map:
 * `mapId` null/undefined = the main map (`Mission.legendEnabled`), else that
 * extra map's own `ExtraMap.legendEnabled`.
 */
export function LegendEnabledToggle({ missionId, mapId }: { missionId: string; mapId?: string | null }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const setLegendEnabled = useCampaignStore((s) => s.setLegendEnabled);

  if (!mission) return null;

  const enabled = mapLegendEnabled(mission, mapId);

  return (
    <label className="toggle-switch" title={t('mission.legendEnabled')}>
      {t('mission.legendEnabled')}
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => setLegendEnabled(missionId, mapId ?? null, e.target.checked)}
      />
      <span className="toggle-switch-track" />
    </label>
  );
}
