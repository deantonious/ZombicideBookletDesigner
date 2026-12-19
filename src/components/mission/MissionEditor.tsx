import { useCampaignStore } from '../../store/campaignStore';
import { MissionSettingsForm } from './MissionSettingsForm';
import { ObjectivesEditor } from './ObjectivesEditor';
import { SpecialRulesEditor } from './SpecialRulesEditor';
import { NumberedCardsEditor } from './NumberedCardsEditor';
import { InfoBoxesEditor } from './InfoBoxesEditor';
import { MissionArrangementEditor } from './MissionArrangementEditor';

export function MissionEditor({ missionId }: { missionId: string }) {
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));

  if (!mission) return null;

  return (
    <div className="mission-form">
      <MissionSettingsForm missionId={missionId} />
      <hr />
      <div className="mission-editor-sections">
        <MissionArrangementEditor missionId={missionId} />
        <ObjectivesEditor missionId={missionId} />
        <SpecialRulesEditor missionId={missionId} />
        <NumberedCardsEditor missionId={missionId} list="objectiveCards" />
        <NumberedCardsEditor missionId={missionId} list="notes" />
        <InfoBoxesEditor missionId={missionId} />
      </div>
    </div>
  );
}
