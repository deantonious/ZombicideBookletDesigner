import { useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { CampaignSettingsForm } from '../campaign/CampaignSettingsForm';
import { CoverPageForm } from '../campaign/CoverPageForm';
import { MissionList } from '../campaign/MissionList';
import { MissionEditModal } from '../mission/MissionEditModal';
import { MapEditModal } from '../mission/MapEditModal';
import { BookletPreview } from '../booklet/BookletPreview';
import { Toolbar } from './Toolbar';
import { APP_VERSION } from '../../version';

export function AppShell() {
  const selectedMissionId = useCampaignStore((s) => s.selectedMissionId);
  const selectMission = useCampaignStore((s) => s.selectMission);
  const [modalOpen, setModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);

  function handleEditMission(missionId: string) {
    selectMission(missionId);
    setModalOpen(true);
  }

  function handleEditMap(missionId: string) {
    selectMission(missionId);
    setMapModalOpen(true);
  }

  return (
    <>
      <div className="app-shell">
        <aside className="app-sidebar titled-container">
          <div className="title">Zombicide Campaign Builder</div>
          <div className="sidebar-meta">
            <span className="app-version">v{APP_VERSION}</span>
            <span>Changes are autosaved in this browser</span>
          </div>
          <div className="sidebar-body">
            <CampaignSettingsForm />
            <hr />
            <CoverPageForm />
            <hr />
            <MissionList onEditMission={handleEditMission} onEditMap={handleEditMap} />
            <hr />
            <Toolbar />
          </div>
          <div className="sidebar-footer">Created with &lt;3 by deantonious</div>
        </aside>
        <main className="app-main">
          <BookletPreview onEditMap={handleEditMap} />
        </main>
      </div>

      {modalOpen && selectedMissionId && (
        <MissionEditModal missionId={selectedMissionId} onClose={() => setModalOpen(false)} />
      )}
      {mapModalOpen && selectedMissionId && (
        <MapEditModal missionId={selectedMissionId} onClose={() => setMapModalOpen(false)} />
      )}
    </>
  );
}
