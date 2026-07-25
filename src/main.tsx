import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/editor.css'
import './styles/print.css'
import App from './App.tsx'
import { useCampaignStore } from './store/campaignStore'

if (import.meta.env.DEV) {
  // Dev-only debug hook, tree-shaken out of production builds.
  (window as unknown as { __campaignStore: typeof useCampaignStore }).__campaignStore = useCampaignStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
