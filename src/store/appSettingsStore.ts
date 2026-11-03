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
// 'faded' = the printed-mission-map look of the original art; 'vivid' = restored contrast/colour
// (see docs/architecture/multi-game-tile-catalog.md, "Tile colour variants").
export type TileColourMode = 'faded' | 'vivid';

interface AppSettingsState {
  materialsGrouping: MaterialsGroupingMode;
  setMaterialsGrouping: (mode: MaterialsGroupingMode) => void;
  // Sector brush resolution: each placed tile is split into N x N paint
  // cells. Only affects the editor brush - sectors are stored as world-px
  // rects, never as grid indices.
  tileColourMode: TileColourMode;
  setTileColourMode: (mode: TileColourMode) => void;
  // Print the booklet page number under the side ribbon (side-strip-ribbon.md).
  pageNumbers: boolean;
  setPageNumbers: (on: boolean) => void;
  sectorGridDivisions: number;
  setSectorGridDivisions: (n: number) => void;
}

export const useAppSettingsStore = create<AppSettingsState>()(
  persist(
    (set) => ({
      materialsGrouping: 'game',
      setMaterialsGrouping: (mode) => set({ materialsGrouping: mode }),
      tileColourMode: 'faded',
      setTileColourMode: (mode) => set({ tileColourMode: mode }),
      pageNumbers: false,
      setPageNumbers: (on) => set({ pageNumbers: on }),
      sectorGridDivisions: 5,
      setSectorGridDivisions: (n) => set({ sectorGridDivisions: Math.min(10, Math.max(2, Math.round(n))) }),
    }),
    { name: 'zc-app-settings' },
  ),
);
