import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { clampSectorGridDivisions } from '../data/campaignSettings';
import type { CampaignSettings, MaterialsGroupingMode, TileColourMode } from '../data/types';

export type { MaterialsGroupingMode, TileColourMode };

// The four App Settings (materials grouping, tile colours, page numbers, sector
// grid) now live ON THE CAMPAIGN (Campaign.settings) - the campaign is the
// source of truth, so opening a campaign restores how it was set up. This
// store (localStorage `zc-app-settings`, independent of the IndexedDB autosave)
// only remembers the LAST-USED values, for two jobs:
//  1. the fallback when a campaign has no `settings` yet (legacy files/autosaves,
//     new campaigns) so existing users keep their preferences;
//  2. a mirror of the currently loaded campaign's settings, which lets non-React
//     code (tileImageUrl's default mode in assetManifest.ts) read the active
//     value without importing campaignStore (that would be an import cycle).
// campaignStore keeps the mirror in sync on loadCampaign / resetCampaign /
// updateCampaignSettings. Do not read these fields from components - use
// useCampaignSetting (campaignSettingsHooks.ts).
interface AppSettingsState extends CampaignSettings {
  applySettings: (settings: Partial<CampaignSettings>) => void;
}

export const useAppSettingsStore = create<AppSettingsState>()(
  persist(
    (set) => ({
      materialsGrouping: 'game',
      tileColourMode: 'faded',
      pageNumbers: true,
      sectorGridDivisions: 5,
      applySettings: (settings) =>
        set({
          ...settings,
          ...(settings.sectorGridDivisions !== undefined
            ? { sectorGridDivisions: clampSectorGridDivisions(settings.sectorGridDivisions) }
            : {}),
        }),
    }),
    { name: 'zc-app-settings' },
  ),
);

export function lastUsedSettings(): CampaignSettings {
  const s = useAppSettingsStore.getState();
  return {
    materialsGrouping: s.materialsGrouping,
    tileColourMode: s.tileColourMode,
    pageNumbers: s.pageNumbers,
    sectorGridDivisions: s.sectorGridDivisions,
  };
}
