import { useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { CampaignSettingsForm } from '../campaign/CampaignSettingsForm';
import { CoverPageForm } from '../campaign/CoverPageForm';
import { MissionList } from '../campaign/MissionList';
import { MissionEditModal } from '../mission/MissionEditModal';
import { MapEditModal } from '../mission/MapEditModal';
import { BookletPreview } from '../booklet/BookletPreview';
import { Toolbar } from './Toolbar';
import { ArtworkSection, StainsSection, useDecorationKeys } from './DecorationSections';
import { Logo } from './Logo';
import { SidebarResizer } from './SidebarResizer';
import { LanguageSelect } from './LanguageSelect';
import { ChangelogModal } from './ChangelogModal';
import { LicenseModal } from './LicenseModal';
import { CampaignGeneratorWizard } from '../generator/CampaignGeneratorWizard';
import { MissionLibraryModal } from '../library/MissionLibraryModal';
import { ConfirmModal } from './ConfirmModal';
import { APP_VERSION } from '../../version';
import { useTranslation } from '../../i18n/LocaleContext';

export function AppShell() {
  const { t } = useTranslation();
  const selectedMissionId = useCampaignStore((s) => s.selectedMissionId);
  const selectMission = useCampaignStore((s) => s.selectMission);
  useDecorationKeys();
  const [modalOpen, setModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  // Extra map the map editor opens on (null = main map) - set when an extra
  // map is clicked in the booklet.
  const [mapModalMapId, setMapModalMapId] = useState<string | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  function handleEditMission(missionId: string) {
    selectMission(missionId);
    setModalOpen(true);
    document
      .querySelector<HTMLElement>(`[data-mission-id="${missionId}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function handleEditMap(missionId: string, mapId: string | null = null) {
    selectMission(missionId);
    setMapModalMapId(mapId);
    setMapModalOpen(true);
  }

  return (
    <>
      <div className="app-shell">
        <aside className="app-sidebar titled-container">
          <div className="title"><h1 className="visually-hidden-title">{t('sidebar.title')}</h1><Logo title={t('sidebar.title')} /></div>
          <div className="sidebar-body">
            <CampaignSettingsForm />
            <CoverPageForm />
            <MissionList onEditMission={handleEditMission} />
            <ArtworkSection />
            <StainsSection />
            <Toolbar onOpenGenerator={() => setGeneratorOpen(true)} onOpenLibrary={() => setLibraryOpen(true)} />
          </div>
          <div className="sidebar-footer">
            <span className="sidebar-footer-note">{t('sidebar.autosaveNotice')}</span>
            <div className="sidebar-footer-row">
              <div className="sidebar-footer-links">
                <button
                  type="button"
                  className="app-version"
                  onClick={() => setChangelogOpen(true)}
                  title={t('changelog.title')}
                >
                  v{APP_VERSION}
                </button>
                <span aria-hidden="true">&middot;</span>
                <button
                  type="button"
                  className="app-version"
                  onClick={() => setLicenseOpen(true)}
                  title={t('license.title')}
                >
                  {t('license.button')}
                </button>
              </div>
              <LanguageSelect />
            </div>
            <span>
              {t('sidebar.footer')} <span aria-hidden="true">&middot;</span>{' '}
              <a className="kofi-link" href="https://ko-fi.com/deantonious" target="_blank" rel="noopener noreferrer" title={t('sidebar.kofiTitle')}>
                <span aria-hidden="true">&#9749;</span> {t('sidebar.kofi')}
              </a>
            </span>
          </div>
        </aside>
        <SidebarResizer label={t('sidebar.resize')} />
        <main className="app-main">
          <BookletPreview onEditMap={handleEditMap} />
        </main>
      </div>

      {modalOpen && selectedMissionId && (
        <MissionEditModal missionId={selectedMissionId} onClose={() => setModalOpen(false)} />
      )}
      {mapModalOpen && selectedMissionId && (
        <MapEditModal missionId={selectedMissionId} initialMapId={mapModalMapId} onClose={() => setMapModalOpen(false)} />
      )}
      {changelogOpen && <ChangelogModal onClose={() => setChangelogOpen(false)} />}
      {licenseOpen && <LicenseModal onClose={() => setLicenseOpen(false)} />}
      {generatorOpen && <CampaignGeneratorWizard onClose={() => setGeneratorOpen(false)} />}
      {libraryOpen && <MissionLibraryModal onClose={() => setLibraryOpen(false)} />}
      <ConfirmModal />
    </>
  );
}
