import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { useRef } from 'react';
import { SymbolPicker } from './SymbolPicker';
import { RepeatableListEditor } from './RepeatableListEditor';
import { ObjectivesOrderToggle } from './ObjectivesOrderToggle';

function ObjectiveText({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="text"
        className="repeatable-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <SymbolPicker targetRef={ref} value={value} onChange={onChange} />
    </>
  );
}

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
      collapseId="objectives"
      addLabel={t('objectives.addLabel')}
      items={mission.objectives}
      getId={(o) => o.id}
      onAdd={() => addObjective(missionId)}
      onRemove={(id) => removeObjective(missionId, id)}
      onReorder={(from, to) => reorderObjective(missionId, from, to)}
      titleControls={<ObjectivesOrderToggle missionId={missionId} />}
      emptyHint={t('objectives.emptyHint')}
      renderItem={(objective) => (
        <ObjectiveText
          value={objective.text}
          placeholder={t('objectives.placeholder')}
          onChange={(text) => updateObjective(missionId, objective.id, text)}
        />
      )}
    />
  );
}
