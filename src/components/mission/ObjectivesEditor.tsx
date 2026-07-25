import { useCampaignStore } from '../../store/campaignStore';
import { RepeatableListEditor } from './RepeatableListEditor';

export function ObjectivesEditor({ missionId }: { missionId: string }) {
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addObjective = useCampaignStore((s) => s.addObjective);
  const updateObjective = useCampaignStore((s) => s.updateObjective);
  const removeObjective = useCampaignStore((s) => s.removeObjective);

  if (!mission) return null;

  return (
    <RepeatableListEditor
      title="Objectives"
      addLabel="Add Objective"
      items={mission.objectives}
      getId={(o) => o.id}
      onAdd={() => addObjective(missionId)}
      onRemove={(id) => removeObjective(missionId, id)}
      emptyHint="No objectives yet."
      renderItem={(objective) => (
        <input
          type="text"
          className="repeatable-input"
          value={objective.text}
          placeholder="Describe the objective..."
          onChange={(e) => updateObjective(missionId, objective.id, e.target.value)}
        />
      )}
    />
  );
}
