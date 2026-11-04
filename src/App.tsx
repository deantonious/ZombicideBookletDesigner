import { useEffect, useState } from 'react';
import { useCampaignStore } from './store/campaignStore';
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
  const resetCampaign = useCampaignStore((s) => s.resetCampaign);

  useEffect(() => {
    let cancelled = false;
    loadPersistedCampaign().then((persisted) => {
      if (cancelled) return;
      // No autosave: resetCampaign also syncs the settings mirror to the fresh defaults.
      if (persisted) loadCampaign(persisted);
      else resetCampaign();
      startAutosave();
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCampaign, resetCampaign]);

  if (!ready) return <p>{t('app.loading')}</p>;

  return <AppShell />;
}

export default App;
