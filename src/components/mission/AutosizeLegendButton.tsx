import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { layoutTarget } from '../../data/extraMaps';

/**
 * Rendered in MapEditModal's footer next to ResetLayoutButton - clears
 * `layout.legendWidth`/`legendHeight`/`legendSize`/`legendFreePosition`/`legendAlongOffset` of the given map,
 * snapping a manually resized/repositioned (or resized-then-moved-to-a-new-
 * side) legend back to solveMissionLayout's "minimum content" default (see
 * missionLayout.ts's header comment) without touching mapScale/
 * diagramPlacement/diagramPosition or legendPosition the way the broader
 * ResetLayoutButton does. A stale height or along-offset leaves the legend
 * just as manually-pinned as a stale width would, so all three have to be
 * cleared together for "autosize" to genuinely mean fully-automatic again.
 */
export function AutosizeLegendButton({ missionId, mapId }: { missionId: string; mapId?: string | null }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);

  if (!mission) return null;

  const { layout } = layoutTarget(mission, mapId);
  const hasOverride =
    layout.legendWidth != null ||
    layout.legendHeight != null ||
    layout.legendSize != null ||
    layout.legendFreePosition != null ||
    layout.legendAlongOffset != null;

  return (
    <button
      type="button"
      className="btn btn-compact"
      disabled={!hasOverride}
      onClick={() =>
        updateMissionLayout(
          missionId,
          {
            legendWidth: undefined,
            legendHeight: undefined,
            legendSize: undefined,
            legendFreePosition: undefined,
            legendAlongOffset: undefined,
          },
          mapId,
        )
      }
    >
      {t('mission.autosizeLegend')}
    </button>
  );
}
