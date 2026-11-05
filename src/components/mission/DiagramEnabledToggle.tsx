import { mapDiagramEnabled } from '../../data/extraMaps';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Manual on/off switch for the required-tiles diagram graphic - mirrors
 * LegendEnabledToggle exactly. Only hides the diagram block itself
 * (missionLayout.ts's diagramCols/diagramRows are zeroed when off, the same
 * "no diagram" path a mission with no tiles already takes) - the "Tiles
 * needed: ..." text line stays, since that's independent mission text, not
 * part of the diagram graphic this toggle controls. Per map: `mapId` null/undefined = main map.
 */
export function DiagramEnabledToggle({ missionId, mapId }: { missionId: string; mapId?: string | null }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const setDiagramEnabled = useCampaignStore((s) => s.setDiagramEnabled);

  if (!mission) return null;

  const enabled = mapDiagramEnabled(mission, mapId);

  return (
    <label className="toggle-switch" title={t('mission.diagramEnabled')}>
      {t('mission.diagramEnabled')}
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => setDiagramEnabled(missionId, mapId ?? null, e.target.checked)}
      />
      <span className="toggle-switch-track" />
    </label>
  );
}
