import { useCampaignStore } from '../../store/campaignStore';
import { MissionSettingsForm } from './MissionSettingsForm';
import { ObjectivesEditor } from './ObjectivesEditor';
import { SpecialRulesEditor } from './SpecialRulesEditor';

export function MissionEditor({ missionId }: { missionId: string }) {
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));

  if (!mission) return null;

  return (
    <div className="mission-form">
      <MissionSettingsForm missionId={missionId} />
      <hr />
      <div className="mission-editor-columns">
        <div className="mission-editor-column">
          <ObjectivesEditor missionId={missionId} />
        </div>
        <div className="mission-editor-column">
          <SpecialRulesEditor missionId={missionId} />
        </div>
      </div>
    </div>
  );
}
