import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/editor.css'
import './styles/sidebar.css'
import './styles/generator.css'
import './styles/print.css'
import './styles/mobile.css'
import App from './App.tsx'
import { useCampaignStore } from './store/campaignStore'
import { LocaleProvider } from './i18n/LocaleContext'

if (import.meta.env.DEV) {
  // Dev-only debug hook, tree-shaken out of production builds.
  (window as unknown as { __campaignStore: typeof useCampaignStore }).__campaignStore = useCampaignStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <App />
    </LocaleProvider>
  </StrictMode>,
)
