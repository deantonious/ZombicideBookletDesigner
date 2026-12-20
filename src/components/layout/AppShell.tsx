import { useCallback, useEffect, useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useDialogStore } from '../../store/dialogStore';
import { useIsNarrow } from '../../hooks/useIsNarrow';
import { CampaignSettingsForm } from '../campaign/CampaignSettingsForm';
import { CoverPageForm } from '../campaign/CoverPageForm';
import { MissionList } from '../campaign/MissionList';
import { MissionEditModal } from '../mission/MissionEditModal';
import { MapEditModal } from '../mission/MapEditModal';
import { BookletPreview } from '../booklet/BookletPreview';
import { Toolbar } from './Toolbar';
import { ArtworkSection, StainsSection, useDecorationKeys } from './DecorationSections';
import { Logo } from './Logo';
import { MobileTopBar } from './MobileTopBar';
import { SidebarResizer } from './SidebarResizer';
import { LanguageSelect } from './LanguageSelect';
import { ChangelogModal } from './ChangelogModal';
import { LicenseModal } from './LicenseModal';
import { CampaignGeneratorWizard } from '../generator/CampaignGeneratorWizard';
import { MissionLibraryModal } from '../library/MissionLibraryModal';
import { CardLibraryModal } from '../cards/CardLibraryModal';
import { CardDesignerModal } from '../cards/CardDesignerModal';
import { CardPrintDialog } from '../cards/CardPrintDialog';
import { useCardModalStore } from '../../store/cardModalStore';
import { ConfirmModal } from './ConfirmModal';
import { APP_VERSION } from '../../version';
import { useTranslation } from '../../i18n/LocaleContext';

const SIDEBAR_ID = 'app-sidebar';

export function AppShell() {
  const { t } = useTranslation();
  const isNarrow = useIsNarrow();
  const selectedMissionId = useCampaignStore((s) => s.selectedMissionId);
  const selectMission = useCampaignStore((s) => s.selectMission);
  const dialogPending = useDialogStore((s) => s.pending !== null);
  useDecorationKeys();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  // Extra map the map editor opens on (null = main map) - set when an extra
  // map is clicked in the booklet.
  const [mapModalMapId, setMapModalMapId] = useState<string | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const cardLibraryOpen = useCardModalStore((s) => s.libraryOpen);
  const cardDesigner = useCardModalStore((s) => s.designer);
  const cardPrintCards = useCardModalStore((s) => s.printCards);
  const openCardLibrary = useCardModalStore((s) => s.openLibrary);
  const closeCardLibrary = useCardModalStore((s) => s.closeLibrary);
  const closeCardDesigner = useCardModalStore((s) => s.closeDesigner);
  const closeCardPrint = useCardModalStore((s) => s.closePrintDialog);

  const closeDrawer = useCallback((restoreFocus = false) => {
    setDrawerOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => menuButtonRef.current?.focus());
    }
  }, []);

  // Close drawer when leaving narrow viewport mode.
  useEffect(() => {
    if (!isNarrow) setDrawerOpen(false);
  }, [isNarrow]);

  // Close drawer when any confirm/alert dialog opens (triggered from inside the drawer).
  useEffect(() => {
    if (dialogPending) setDrawerOpen(false);
  }, [dialogPending]);

  // Focus moves into the drawer when opened on narrow screens.
  useEffect(() => {
    if (!isNarrow || !drawerOpen) return;
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const first = sidebar.querySelector<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    );
    (first ?? sidebar).focus();
  }, [isNarrow, drawerOpen]);

  // Escape closes the open drawer and restores focus to the menu button.
  useEffect(() => {
    if (!isNarrow || !drawerOpen || dialogPending) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      closeDrawer(true);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isNarrow, drawerOpen, dialogPending, closeDrawer]);

  function handleEditMission(missionId: string) {
    closeDrawer(false);
    selectMission(missionId);
    setModalOpen(true);
    document
      .querySelector<HTMLElement>(`[data-mission-id="${missionId}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function handleEditMap(missionId: string, mapId: string | null = null) {
    closeDrawer(false);
    selectMission(missionId);
    setMapModalMapId(mapId);
    setMapModalOpen(true);
  }

  return (
    <>
      <div className="app-shell">
        {isNarrow && (
          <MobileTopBar
            drawerOpen={drawerOpen}
            onToggleDrawer={() => (drawerOpen ? closeDrawer(true) : setDrawerOpen(true))}
            menuButtonRef={menuButtonRef}
            sidebarId={SIDEBAR_ID}
          />
        )}
        {isNarrow && drawerOpen && (
          <div className="drawer-backdrop no-print" onClick={() => closeDrawer(true)} aria-hidden="true" />
        )}
        <aside
          id={SIDEBAR_ID}
          ref={sidebarRef}
          tabIndex={-1}
          className={`app-sidebar titled-container${drawerOpen ? ' is-open' : ''}`}
        >
          <div className="title">
            <h1 className="visually-hidden-title">{t('sidebar.title')}</h1>
            <Logo title={t('sidebar.title')} />
            {isNarrow && (
              <button
                type="button"
                className="drawer-close-btn no-print"
                aria-label={t('mobile.closeMenu')}
                onClick={() => closeDrawer(true)}
              >
                <span aria-hidden="true">&#10005;</span>
              </button>
            )}
          </div>
          <div className="sidebar-body">
            <CampaignSettingsForm />
            <CoverPageForm />
            <MissionList onEditMission={handleEditMission} />
            <ArtworkSection />
            <StainsSection />
            <Toolbar
              onOpenGenerator={() => {
                closeDrawer(false);
                setGeneratorOpen(true);
              }}
              onOpenLibrary={() => {
                closeDrawer(false);
                setLibraryOpen(true);
              }}
              onOpenCards={() => {
                closeDrawer(false);
                openCardLibrary();
              }}
            />
          </div>
          <div className="sidebar-footer">
            <span className="sidebar-footer-note">{t('sidebar.autosaveNotice')}</span>
            <div className="sidebar-footer-row">
              <div className="sidebar-footer-links">
                <button
                  type="button"
                  className="app-version"
                  onClick={() => {
                    closeDrawer(false);
                    setChangelogOpen(true);
                  }}
                  title={t('changelog.title')}
                >
                  v{APP_VERSION}
                </button>
                <span aria-hidden="true">&middot;</span>
                <button
                  type="button"
                  className="app-version"
                  onClick={() => {
                    closeDrawer(false);
                    setLicenseOpen(true);
                  }}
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
      {cardLibraryOpen && <CardLibraryModal onClose={closeCardLibrary} />}
      {cardDesigner && (
        <CardDesignerModal
          key={cardDesigner.card.id}
          initialCard={cardDesigner.card}
          mode={cardDesigner.mode}
          onClose={closeCardDesigner}
        />
      )}
      {cardPrintCards && <CardPrintDialog cards={cardPrintCards} onClose={closeCardPrint} />}
      <ConfirmModal />
    </>
  );
}
