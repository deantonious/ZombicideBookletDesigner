import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Standalone from campaignStore.ts on purpose: this holds global, non-
// campaign UI preferences (currently just how the "Material needed" list
// groups tiles) that must survive across campaigns/reloads without ever
// being touched by campaignStore's loadCampaign/resetCampaign, which reset
// campaign-scoped ephemeral state (addMode, selectedStain, etc.) - a
// display preference has nothing to do with "which campaign is loaded."
// Persisted via zustand's own `persist` middleware to localStorage under
// `zc-app-settings`, independent of the campaign's IndexedDB autosave.
export type MaterialsGroupingMode = 'game' | 'expansion';

interface AppSettingsState {
  materialsGrouping: MaterialsGroupingMode;
  setMaterialsGrouping: (mode: MaterialsGroupingMode) => void;
}

export const useAppSettingsStore = create<AppSettingsState>()(
  persist(
    (set) => ({
      materialsGrouping: 'game',
      setMaterialsGrouping: (mode) => set({ materialsGrouping: mode }),
    }),
    { name: 'zc-app-settings' },
  ),
);
