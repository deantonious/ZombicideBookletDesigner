import type { LegendPosition } from '../../data/types';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

const LEGEND_POSITIONS: LegendPosition[] = ['auto', 'top', 'right', 'bottom', 'left'];
const LEGEND_POSITION_KEY: Record<LegendPosition, string> = {
  auto: 'mission.legendPositionAuto',
  top: 'mission.legendPositionTop',
  right: 'mission.legendPositionRight',
  bottom: 'mission.legendPositionBottom',
  left: 'mission.legendPositionLeft',
};

export function LegendPositionSelect({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  // Selects the whole mission (not just legendPosition) so existence can be
  // checked separately from the field itself - campaigns saved before this
  // field existed have missions with legendPosition === undefined, and that
  // must still render (defaulting to 'auto'), not disappear.
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  return (
    <div className="input-group">
      <label htmlFor={`legend-position-${missionId}`}>{t('mission.legendPosition')}</label>
      <select
        id={`legend-position-${missionId}`}
        value={mission.legendPosition ?? 'auto'}
        onChange={(e) => updateMissionMeta(missionId, { legendPosition: e.target.value as LegendPosition })}
      >
        {LEGEND_POSITIONS.map((p) => (
          <option key={p} value={p}>
            {t(LEGEND_POSITION_KEY[p])}
          </option>
        ))}
      </select>
    </div>
  );
}
