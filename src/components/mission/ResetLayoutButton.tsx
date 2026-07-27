import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Shared by MissionSettingsForm and MapEditor (next to LegendPositionSelect
 * in both) - resets legendPosition to 'auto' and clears every mission.layout
 * override (map/legend size, diagram placement) back to solver-driven auto.
 * Disabled when there's nothing to reset, so it doesn't invite a no-op
 * click: legendPosition undefined/autosaved-before-the-field predates
 * layout too (see types.ts), so the same `?? 'auto'`/`?? {}` fallback
 * convention applies to both checks here.
 */
export function ResetLayoutButton({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const resetMissionLayout = useCampaignStore((s) => s.resetMissionLayout);

  if (!mission) return null;

  const isAlreadyAuto = (mission.legendPosition ?? 'auto') === 'auto' && Object.keys(mission.layout ?? {}).length === 0;

  return (
    <button
      type="button"
      className="btn btn-compact"
      disabled={isAlreadyAuto}
      onClick={() => resetMissionLayout(missionId)}
      title={t('mission.resetLayoutTooltip')}
    >
      {t('mission.resetLayout')}
    </button>
  );
}
