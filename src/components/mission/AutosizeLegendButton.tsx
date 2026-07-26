import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Shared by MissionSettingsForm and MapEditor (next to ResetLayoutButton in
 * both) - clears only `layout.legendWidth`, snapping a manually resized (or
 * resized-then-moved-to-a-new-side) legend back to solveMissionLayout's
 * "minimum content" default (see missionLayout.ts's header comment) without
 * touching mapScale/diagramPlacement/diagramPosition or legendPosition the
 * way the broader ResetLayoutButton does.
 */
export function AutosizeLegendButton({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);

  if (!mission) return null;

  const hasLegendWidthOverride = mission.layout?.legendWidth != null;

  return (
    <button
      type="button"
      className="btn btn-compact"
      disabled={!hasLegendWidthOverride}
      onClick={() => updateMissionLayout(missionId, { legendWidth: undefined })}
    >
      {t('mission.autosizeLegend')}
    </button>
  );
}
