import { useEffect, useState } from 'react';
import { useCampaignStore } from './store/campaignStore';
import { createExampleCampaign } from './data/exampleCampaign';
import { loadPersistedCampaign, startAutosave } from './store/persistence';
import { loadPersistedCards, startCardAutosave } from './store/cardPersistence';
import { useCardLibraryStore } from './store/cardLibraryStore';
import { DesktopOnlyScreen } from './components/layout/DesktopOnlyScreen';
import { useIsPhone, readOverride, writeOverride } from './hooks/useIsPhone';
import { AppShell } from './components/layout/AppShell';
import { useTranslation } from './i18n/LocaleContext';

function App() {
  const isPhone = useIsPhone();
  const [override, setOverride] = useState(readOverride);
  if (isPhone && !override) return <DesktopOnlyScreen onContinue={() => { writeOverride(); setOverride(true); }} />;
  return <MainApp />;
}

function MainApp() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const loadCards = useCardLibraryStore((s) => s.loadCards);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadPersistedCampaign(), loadPersistedCards()]).then(([persisted, persistedCards]) => {
      if (cancelled) return;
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
