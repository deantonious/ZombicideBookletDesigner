import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { RepeatableListEditor } from './RepeatableListEditor';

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
          <textarea
            className="repeatable-textarea"
            value={rule.description}
            placeholder={t('specialRules.descriptionPlaceholder')}
            onChange={(e) => updateSpecialRule(missionId, rule.id, { description: e.target.value })}
          />
        </>
      )}
    />
  );
}
