import type { Difficulty } from '../../data/types';
import { useCampaignStore } from '../../store/campaignStore';
import { LegendPositionSelect } from './LegendPositionSelect';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export function MissionSettingsForm({ missionId }: { missionId: string }) {
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  return (
    <div>
      <span className="section-title">Mission Settings</span>

      <div className="input-group">
        <label htmlFor="mission-name">Mission Name</label>
        <input
          id="mission-name"
          type="text"
          value={mission.name}
          onChange={(e) => updateMissionMeta(missionId, { name: e.target.value })}
        />
      </div>

      <div className="input-row">
        <div className="input-group col-4">
          <label htmlFor="mission-difficulty">Difficulty</label>
          <select
            id="mission-difficulty"
            value={mission.difficulty}
            onChange={(e) => updateMissionMeta(missionId, { difficulty: e.target.value as Difficulty })}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d[0].toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>
        </div>

        <div className="input-group col-4">
          <label htmlFor="mission-survivors">Survivors</label>
          <input
            id="mission-survivors"
            type="number"
            min={1}
            max={24}
            step={1}
            value={mission.survivors}
            onChange={(e) => updateMissionMeta(missionId, { survivors: Number(e.target.value) })}
          />
        </div>

        <div className="input-group col-4">
          <label htmlFor="mission-duration">Duration</label>
          <input
            id="mission-duration"
            type="number"
            min={15}
            max={245}
            step={5}
            value={mission.duration}
            onChange={(e) => updateMissionMeta(missionId, { duration: Number(e.target.value) })}
          />
        </div>
      </div>

      <LegendPositionSelect missionId={missionId} />

      <div className="input-group">
        <label htmlFor="mission-description">Mission Description</label>
        <textarea
          id="mission-description"
          value={mission.description}
          onChange={(e) => updateMissionMeta(missionId, { description: e.target.value })}
        />
      </div>
    </div>
  );
}
