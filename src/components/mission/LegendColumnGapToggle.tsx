import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Manual escape hatch for the opportunistic 'top'-legend-in-column-gap
 * placement (missionLayout.ts's legendColumnGapSide) - that placement is
 * auto-on by default (used whenever a text column has enough leftover
 * space), this only ever needs to force it *off* for a mission where it
 * doesn't look right, back to the classic stacked-above-the-map layout.
 * Only rendered when legendPosition is explicitly 'top' - every other
 * position is entirely unaffected by this override, so showing the toggle
 * there would just be confusing dead UI.
 */
export function LegendColumnGapToggle({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionLayout = useCampaignStore((s) => s.updateMissionLayout);

  if (!mission || mission.legendPosition !== 'top') return null;

  const enabled = (mission.layout ?? {}).legendColumnGap !== 'off';

  return (
    <label className="toggle-switch" title={t('mission.legendColumnGapTooltip')}>
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => updateMissionLayout(missionId, { legendColumnGap: e.target.checked ? undefined : 'off' })}
      />
      <span className="toggle-switch-track" />
      {t('mission.legendColumnGap')}
    </label>
  );
}
