import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

export function MissionList({
  onEditMission,
  onEditMap,
}: {
  onEditMission: (missionId: string) => void;
  onEditMap: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missions = useCampaignStore((s) => s.campaign.missions);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMission = useCampaignStore((s) => s.addMission);
  const removeMission = useCampaignStore((s) => s.removeMission);
  const reorderMission = useCampaignStore((s) => s.reorderMission);

  return (
    <div>
      <div className="section-title-row">
        <span className="section-title">{t('missionList.title')}</span>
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
      </div>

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
              title={t('missionList.editMap')}
              onClick={(e) => {
                e.stopPropagation();
                onEditMap(mission.id);
              }}
            >
              🗺
            </button>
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
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(t('missionList.confirmDelete', { name: mission.name }))) {
                  removeMission(mission.id);
                }
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
