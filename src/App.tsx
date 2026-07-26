import { useEffect, useState } from 'react';
import { useCampaignStore } from './store/campaignStore';
import { loadPersistedCampaign, startAutosave } from './store/persistence';
import { AppShell } from './components/layout/AppShell';
import { useTranslation } from './i18n/LocaleContext';

function App() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);

  useEffect(() => {
    let cancelled = false;
    loadPersistedCampaign().then((persisted) => {
      if (cancelled) return;
      if (persisted) loadCampaign(persisted);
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
