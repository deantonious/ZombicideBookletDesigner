import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/editor.css'
import './styles/sidebar.css'
import './styles/generator.css'
import './styles/print.css'
import './styles/cards.css'
import './styles/campaignLibrary.css'
import './styles/mobile.css'
import App from './App.tsx'
import { useCampaignStore } from './store/campaignStore'
import { useCardLibraryStore } from './store/cardLibraryStore'
import { LocaleProvider } from './i18n/LocaleContext'

if (import.meta.env.DEV) {
  // Dev-only debug hooks, tree-shaken out of production builds.
  const win = window as unknown as {
    __campaignStore: typeof useCampaignStore;
    __cardLibraryStore: typeof useCardLibraryStore;
  };
  win.__campaignStore = useCampaignStore;
  win.__cardLibraryStore = useCardLibraryStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <App />
    </LocaleProvider>
  </StrictMode>,
)
