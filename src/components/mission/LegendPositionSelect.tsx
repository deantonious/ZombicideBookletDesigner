import type { LegendPosition } from '../../data/types';
import { useCampaignStore } from '../../store/campaignStore';

const LEGEND_POSITIONS: LegendPosition[] = ['auto', 'top', 'right', 'bottom', 'left'];

export function LegendPositionSelect({ missionId }: { missionId: string }) {
  // Selects the whole mission (not just legendPosition) so existence can be
  // checked separately from the field itself - campaigns saved before this
  // field existed have missions with legendPosition === undefined, and that
  // must still render (defaulting to 'auto'), not disappear.
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  return (
    <div className="input-group">
      <label htmlFor={`legend-position-${missionId}`}>Legend Position</label>
      <select
        id={`legend-position-${missionId}`}
        value={mission.legendPosition ?? 'auto'}
        onChange={(e) => updateMissionMeta(missionId, { legendPosition: e.target.value as LegendPosition })}
      >
        {LEGEND_POSITIONS.map((p) => (
          <option key={p} value={p}>
            {p[0].toUpperCase() + p.slice(1)}
          </option>
        ))}
      </select>
    </div>
  );
}
