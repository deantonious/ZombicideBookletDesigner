import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Two-label pill switch ("Next column [ ● ] After objectives") on the Special
 * Rules heading row (Mission.rulesLayout, see objectives-and-rules.md). Checked
 * stores 'followObjectivesMapBeside'; the default 'nextColumn' is stored as an
 * absent key, so any other stored string (e.g. a legacy 'followObjectives')
 * displays as unchecked.
 */
export function RulesLayoutToggle({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);

  if (!mission) return null;

  const after = mission.rulesLayout === 'followObjectivesMapBeside';

  return (
    <label className="toggle-switch objectives-order-toggle" title={t('specialRules.rulesLayoutTooltip')}>
      <span className={after ? 'toggle-option' : 'toggle-option active'}>{t('specialRules.rulesLayoutNextColumn')}</span>
      <input
        type="checkbox"
        checked={after}
        onChange={(e) =>
          updateMissionMeta(missionId, { rulesLayout: e.target.checked ? 'followObjectivesMapBeside' : undefined })
        }
      />
      <span className="toggle-switch-track" />
      <span className={after ? 'toggle-option active' : 'toggle-option'}>{t('specialRules.rulesLayoutAfterObjectives')}</span>
    </label>
  );
}
