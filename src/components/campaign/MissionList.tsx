import { CollapsibleSection } from '../layout/CollapsibleSection';
import { useCampaignStore } from '../../store/campaignStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

export function MissionList({
  onEditMission,
}: {
  onEditMission: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missions = useCampaignStore((s) => s.campaign.missions);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMission = useCampaignStore((s) => s.addMission);
  const removeMission = useCampaignStore((s) => s.removeMission);
  const reorderMission = useCampaignStore((s) => s.reorderMission);

  return (
    <CollapsibleSection
      id="missions"
      title={t('missionList.title')}
      actions={
        <button
          type="button"
          className="btn btn-compact"
          onClick={() => {
            const id = addMission();
            onEditMission(id);
          }}
        >
          {t('missionList.addMission')}
        </button>
      }
    >

      <ul className="mission-list">
        {missions.map((mission, index) => (
          <li
            key={mission.id}
            className={mission.id === activeMissionId ? 'active' : ''}
            onClick={() => onEditMission(mission.id)}
          >
            <span className="mission-name">{mission.name || t('missionList.untitled')}</span>
            <button
              type="button"
              className="icon-btn"
              title={t('missionList.moveUp')}
              disabled={index === 0}
              onClick={(e) => {
                e.stopPropagation();
                reorderMission(mission.id, -1);
              }}
            >
              ↑
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('missionList.moveDown')}
              disabled={index === missions.length - 1}
              onClick={(e) => {
                e.stopPropagation();
                reorderMission(mission.id, 1);
              }}
            >
              ↓
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              title={t('missionList.deleteMission')}
              onClick={async (e) => {
                // Stop propagation first, synchronously - the row's own
                // onClick (open the mission edit modal) must not fire, and
                // that has to happen before the await below yields control,
                // not after.
                e.stopPropagation();
                const confirmed = await useDialogStore.getState().confirm({
                  title: t('missionList.confirmDeleteTitle'),
                  message: t('missionList.confirmDelete', { name: mission.name }),
                  confirmLabel: t('common.delete'),
                  danger: true,
                });
                if (confirmed) removeMission(mission.id);
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </CollapsibleSection>
  );
}
