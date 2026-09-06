import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { RepeatableListEditor } from './RepeatableListEditor';
import { ObjectivesOrderToggle } from './ObjectivesOrderToggle';

export function ObjectivesEditor({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addObjective = useCampaignStore((s) => s.addObjective);
  const updateObjective = useCampaignStore((s) => s.updateObjective);
  const removeObjective = useCampaignStore((s) => s.removeObjective);
  const reorderObjective = useCampaignStore((s) => s.reorderObjective);

  if (!mission) return null;

  return (
    <RepeatableListEditor
      title={t('objectives.title')}
      addLabel={t('objectives.addLabel')}
      items={mission.objectives}
      getId={(o) => o.id}
      onAdd={() => addObjective(missionId)}
      onRemove={(id) => removeObjective(missionId, id)}
      onReorder={(from, to) => reorderObjective(missionId, from, to)}
      titleControls={<ObjectivesOrderToggle missionId={missionId} />}
      emptyHint={t('objectives.emptyHint')}
      renderItem={(objective) => (
        <input
          type="text"
          className="repeatable-input"
          value={objective.text}
          placeholder={t('objectives.placeholder')}
          onChange={(e) => updateObjective(missionId, objective.id, e.target.value)}
        />
      )}
    />
  );
}
