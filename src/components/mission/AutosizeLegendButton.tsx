import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Rendered in MapEditModal's footer next to ResetLayoutButton - clears
 * `layout.legendWidth`, `layout.legendHeight`, and `layout.legendAlongOffset`,
 * snapping a manually resized/repositioned (or resized-then-moved-to-a-new-
 * side) legend back to solveMissionLayout's "minimum content" default (see
 * missionLayout.ts's header comment) without touching mapScale/
 * diagramPlacement/diagramPosition or legendPosition the way the broader
 * ResetLayoutButton does. A stale height or along-offset leaves the legend
 * just as manually-pinned as a stale width would, so all three have to be
 * cleared together for "autosize" to genuinely mean fully-automatic again.
 */
export function AutosizeLegendButton({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);

  if (!mission) return null;

  const hasOverride =
    mission.layout?.legendWidth != null ||
    mission.layout?.legendHeight != null ||
    mission.layout?.legendAlongOffset != null;

  return (
    <button
      type="button"
      className="btn btn-compact"
      disabled={!hasOverride}
      onClick={() =>
        updateMissionLayout(missionId, {
          legendWidth: undefined,
          legendHeight: undefined,
          legendAlongOffset: undefined,
        })
      }
    >
      {t('mission.autosizeLegend')}
    </button>
  );
}
