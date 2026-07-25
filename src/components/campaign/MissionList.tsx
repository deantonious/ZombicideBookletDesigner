import { useCampaignStore } from '../../store/campaignStore';

export function MissionList({
  onEditMission,
  onEditMap,
}: {
  onEditMission: (missionId: string) => void;
  onEditMap: (missionId: string) => void;
}) {
  const missions = useCampaignStore((s) => s.campaign.missions);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMission = useCampaignStore((s) => s.addMission);
  const removeMission = useCampaignStore((s) => s.removeMission);
  const reorderMission = useCampaignStore((s) => s.reorderMission);

  return (
    <div>
      <span className="section-title">Missions</span>

      <ul className="mission-list">
        {missions.map((mission, index) => (
          <li
            key={mission.id}
            className={mission.id === activeMissionId ? 'active' : ''}
            onClick={() => onEditMission(mission.id)}
          >
            <span className="mission-name">{mission.name || 'Untitled mission'}</span>
            <button
              type="button"
              className="icon-btn"
              title="Edit map"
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
              title="Move up"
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
              title="Move down"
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
              title="Delete mission"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(`Delete "${mission.name}"? This cannot be undone.`)) {
                  removeMission(mission.id);
                }
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      <div className="control-buttons">
        <button
          type="button"
          className="btn"
          onClick={() => {
            const id = addMission();
            onEditMission(id);
          }}
        >
          Add Mission
        </button>
      </div>
    </div>
  );
}
