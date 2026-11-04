import { useEffect, useState } from 'react';
import { useCampaignStore } from './store/campaignStore';
import { createExampleCampaign } from './data/exampleCampaign';
import { loadPersistedCampaign, startAutosave } from './store/persistence';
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

  useEffect(() => {
    let cancelled = false;
    loadPersistedCampaign().then((persisted) => {
      if (cancelled) return;
      // First launch (no autosave at all) shows the example; an autosaved empty
      // campaign (user reset it) stays empty. loadCampaign syncs the settings mirror.
      loadCampaign(persisted ?? createExampleCampaign());
      startAutosave();
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCampaign]);

  if (!ready) return <p>{t('app.loading')}</p>;

  return <AppShell />;
}

export default App;
