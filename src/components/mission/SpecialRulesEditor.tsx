import { useCampaignStore } from '../../store/campaignStore';
import { RepeatableListEditor } from './RepeatableListEditor';

export function SpecialRulesEditor({ missionId }: { missionId: string }) {
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addSpecialRule = useCampaignStore((s) => s.addSpecialRule);
  const updateSpecialRule = useCampaignStore((s) => s.updateSpecialRule);
  const removeSpecialRule = useCampaignStore((s) => s.removeSpecialRule);

  if (!mission) return null;

  return (
    <RepeatableListEditor
      title="Special Rules"
      addLabel="Add Special Rule"
      items={mission.specialRules}
      getId={(r) => r.id}
      onAdd={() => addSpecialRule(missionId)}
      onRemove={(id) => removeSpecialRule(missionId, id)}
      emptyHint="No special rules yet."
      renderItem={(rule) => (
        <>
          <input
            type="text"
            className="input-inline-title"
            value={rule.title}
            placeholder="Rule name"
            onChange={(e) => updateSpecialRule(missionId, rule.id, { title: e.target.value })}
          />
          <textarea
            className="repeatable-textarea"
            value={rule.description}
            placeholder="Rule description"
            onChange={(e) => updateSpecialRule(missionId, rule.id, { description: e.target.value })}
          />
        </>
      )}
    />
  );
}
