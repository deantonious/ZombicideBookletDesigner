import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { layoutTarget } from '../../data/extraMaps';

/**
 * Rendered in MapEditModal's footer - resets legendPosition to 'auto' and
 * clears every layout override of the given map (the main map unless mapId) (map/legend size, diagram placement)
 * back to solver-driven auto. Disabled when there's nothing to reset, so it
 * doesn't invite a no-op click: legendPosition undefined/autosaved-before-
 * the-field predates layout too (see types.ts), so the same `?? 'auto'`/
 * `?? {}` fallback convention applies to both checks here.
 */
export function ResetLayoutButton({ missionId, mapId }: { missionId: string; mapId?: string | null }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const resetMissionLayout = useCampaignStore((s) => s.resetMissionLayout);

  if (!mission) return null;

  const target = layoutTarget(mission, mapId);
  const isAlreadyAuto = target.legendPosition === 'auto' && Object.keys(target.layout).length === 0;

  return (
    <button
      type="button"
      className="btn btn-compact"
      disabled={isAlreadyAuto}
      onClick={() => resetMissionLayout(missionId, mapId)}
      title={t('mission.resetLayoutTooltip')}
    >
      {t('mission.resetLayout')}
    </button>
  );
}
