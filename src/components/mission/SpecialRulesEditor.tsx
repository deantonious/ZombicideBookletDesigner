import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { useRef } from 'react';
import { SymbolPicker } from './SymbolPicker';
import { RepeatableListEditor } from './RepeatableListEditor';
import { RulesLayoutToggle } from './RulesLayoutToggle';

function RuleDescription({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <textarea
        ref={ref}
        className="repeatable-textarea"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <SymbolPicker targetRef={ref} value={value} onChange={onChange} />
    </>
  );
}

export function SpecialRulesEditor({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addSpecialRule = useCampaignStore((s) => s.addSpecialRule);
  const updateSpecialRule = useCampaignStore((s) => s.updateSpecialRule);
  const removeSpecialRule = useCampaignStore((s) => s.removeSpecialRule);

  if (!mission) return null;

  return (
    <RepeatableListEditor
      title={t('specialRules.title')}
      titleControls={<RulesLayoutToggle missionId={missionId} />}
      addLabel={t('specialRules.addLabel')}
      items={mission.specialRules}
      getId={(r) => r.id}
      onAdd={() => addSpecialRule(missionId)}
      onRemove={(id) => removeSpecialRule(missionId, id)}
      emptyHint={t('specialRules.emptyHint')}
      renderItem={(rule) => (
        <>
          <input
            type="text"
            className="input-inline-title"
            value={rule.title}
            placeholder={t('specialRules.namePlaceholder')}
            onChange={(e) => updateSpecialRule(missionId, rule.id, { title: e.target.value })}
          />
          <RuleDescription
            value={rule.description}
            placeholder={t('specialRules.descriptionPlaceholder')}
            onChange={(description) => updateSpecialRule(missionId, rule.id, { description })}
          />
        </>
      )}
    />
  );
}
