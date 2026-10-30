import { useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { CampaignSettingsForm } from '../campaign/CampaignSettingsForm';
import { CoverPageForm } from '../campaign/CoverPageForm';
import { MissionList } from '../campaign/MissionList';
import { MissionEditModal } from '../mission/MissionEditModal';
import { MapEditModal } from '../mission/MapEditModal';
import { BookletPreview } from '../booklet/BookletPreview';
import { Toolbar } from './Toolbar';
import { LanguageSelect } from './LanguageSelect';
import { ChangelogModal } from './ChangelogModal';
import { AppSettingsModal } from './AppSettingsModal';
import { LicenseModal } from './LicenseModal';
import { ConfirmModal } from './ConfirmModal';
import { APP_VERSION } from '../../version';
import { useTranslation } from '../../i18n/LocaleContext';

export function AppShell() {
  const { t } = useTranslation();
  const selectedMissionId = useCampaignStore((s) => s.selectedMissionId);
  const selectMission = useCampaignStore((s) => s.selectMission);
  const [modalOpen, setModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);

  function handleEditMission(missionId: string) {
    selectMission(missionId);
    setModalOpen(true);
    document
      .querySelector<HTMLElement>(`[data-mission-id="${missionId}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function handleEditMap(missionId: string) {
    selectMission(missionId);
    setMapModalOpen(true);
  }

  return (
    <>
      <div className="app-shell">
        <aside className="app-sidebar titled-container">
          <div className="title">{t('sidebar.title')}</div>
          <div className="sidebar-meta">
            <button
              type="button"
              className="app-version"
              onClick={() => setChangelogOpen(true)}
              title={t('changelog.title')}
            >
              v{APP_VERSION}
            </button>
            <button
              type="button"
              className="app-version"
              onClick={() => setSettingsOpen(true)}
              title={t('appSettings.title')}
            >
              {t('appSettings.button')}
            </button>
            <button
              type="button"
              className="app-version"
              onClick={() => setLicenseOpen(true)}
              title={t('license.title')}
            >
              {t('license.button')}
            </button>
            <span>{t('sidebar.autosaveNotice')}</span>
          </div>
          <div className="sidebar-body">
            <CampaignSettingsForm />
            <hr />
            <CoverPageForm />
            <hr />
            <MissionList onEditMission={handleEditMission} />
            <hr />
            <Toolbar />
          </div>
          <div className="sidebar-footer">
            <span>{t('sidebar.footer')}</span>
            <LanguageSelect />
          </div>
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
      {changelogOpen && <ChangelogModal onClose={() => setChangelogOpen(false)} />}
      {settingsOpen && <AppSettingsModal onClose={() => setSettingsOpen(false)} />}
      {licenseOpen && <LicenseModal onClose={() => setLicenseOpen(false)} />}
      <ConfirmModal />
    </>
  );
}
