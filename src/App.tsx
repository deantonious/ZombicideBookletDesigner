import { useEffect, useState } from 'react';
import { useCampaignStore } from './store/campaignStore';
import { createExampleCampaign } from './data/exampleCampaign';
import { loadPersistedCampaign, startAutosave } from './store/persistence';
import { loadPersistedCards, startCardAutosave } from './store/cardPersistence';
import { useCardLibraryStore } from './store/cardLibraryStore';
import { DesktopOnlyScreen } from './components/layout/DesktopOnlyScreen';
import { isPhoneViewport, readOverride, writeOverride } from './hooks/useIsPhone';
import { AppShell } from './components/layout/AppShell';
import { useTranslation } from './i18n/LocaleContext';

let appHydrated = false;

function App() {
  const [showPhoneGate, setShowPhoneGate] = useState(() => !readOverride() && isPhoneViewport());
  if (showPhoneGate) {
    return (
      <DesktopOnlyScreen
        onContinue={() => {
          writeOverride();
          setShowPhoneGate(false);
        }}
      />
    );
  }
  return <MainApp />;
}

function MainApp() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(appHydrated);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const loadCards = useCardLibraryStore((s) => s.loadCards);

  useEffect(() => {
    if (appHydrated) return;
    let cancelled = false;
    Promise.all([loadPersistedCampaign(), loadPersistedCards()]).then(([persisted, persistedCards]) => {
      if (cancelled) return;
      appHydrated = true;
      // First launch (no autosave at all) shows the example; an autosaved empty
      // campaign (user reset it) stays empty. loadCampaign syncs the settings mirror.
      loadCampaign(persisted ?? createExampleCampaign());
      startAutosave();
      loadCards(persistedCards);
      startCardAutosave();
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCampaign, loadCards]);

  if (!ready) return <p>{t('app.loading')}</p>;

  return <AppShell />;
}

export default App;
