import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type {
  BloodStain,
  Campaign,
  CoverPage,
  Difficulty,
  Mission,
  Objective,
  PageSize,
  PlacedTile,
  PlacedToken,
  SpecialRule,
  TileRotation,
} from '../data/types';
import { createBloodStain, createCampaign, createCoverPage, createMission, createObjective, createSpecialRule } from '../data/factories';
import { defaultTokenScale } from '../data/assetManifest';
import { nanoid } from 'nanoid';

interface CampaignStoreState {
  campaign: Campaign;
  selectedMissionId: string | null;
  // Which mission's page is currently scrolled into view in the booklet
  // preview - a view-only "scrollspy" indicator for the sidebar's mission
  // list, distinct from selectedMissionId (which is the target of an
  // explicit edit action and controls which mission a modal shows).
  activeMissionId: string | null;

  loadCampaign: (campaign: Campaign) => void;
  resetCampaign: () => void;

  updateCampaignMeta: (patch: Partial<Pick<Campaign, 'title' | 'edition' | 'pageSize' | 'docType'>>) => void;
  updateCoverPage: (patch: Partial<CoverPage>) => void;

  addMission: () => string;
  removeMission: (missionId: string) => void;
  reorderMission: (missionId: string, direction: -1 | 1) => void;
  selectMission: (missionId: string | null) => void;
  setActiveMissionId: (missionId: string | null) => void;
  updateMissionMeta: (
    missionId: string,
    patch: Partial<Pick<Mission, 'name' | 'difficulty' | 'survivors' | 'duration' | 'description' | 'legendPosition'>>,
  ) => void;

  addObjective: (missionId: string) => void;
  updateObjective: (missionId: string, objectiveId: string, text: string) => void;
  removeObjective: (missionId: string, objectiveId: string) => void;

  addSpecialRule: (missionId: string) => void;
  updateSpecialRule: (missionId: string, ruleId: string, patch: Partial<Pick<SpecialRule, 'title' | 'description'>>) => void;
  removeSpecialRule: (missionId: string, ruleId: string) => void;

  addTile: (missionId: string, tileName: string, gridX?: number, gridY?: number) => string;
  updateTilePosition: (missionId: string, tileId: string, gridX: number, gridY: number, rotation: TileRotation) => void;
  removeTile: (missionId: string, tileId: string) => void;

  addToken: (missionId: string, tokenName: string, x?: number, y?: number) => string;
  updateTokenTransform: (missionId: string, tokenId: string, patch: Partial<Pick<PlacedToken, 'x' | 'y' | 'rotation' | 'scale'>>) => void;
  bringTokenToFront: (missionId: string, tokenId: string) => void;
  removeToken: (missionId: string, tokenId: string) => void;
  clearMap: (missionId: string) => void;

  addBloodStain: (missionId: string, overrides?: Partial<Omit<BloodStain, 'id'>>) => string;
  updateBloodStain: (missionId: string, stainId: string, patch: Partial<Omit<BloodStain, 'id'>>) => void;
  removeBloodStain: (missionId: string, stainId: string) => void;
  clearBloodStains: (missionId: string) => void;
  regenerateRandomBloodStains: (missionId: string, stains: Array<Omit<BloodStain, 'id'>>) => void;
}

function findMission(campaign: Campaign, missionId: string): Mission | undefined {
  return campaign.missions.find((m) => m.id === missionId);
}

export const useCampaignStore = create<CampaignStoreState>()(
  immer((set, get) => ({
    campaign: createCampaign(),
    selectedMissionId: null,
    activeMissionId: null,

    loadCampaign: (campaign) =>
      set((state) => {
        state.campaign = campaign;
        state.selectedMissionId = campaign.missions[0]?.id ?? null;
        state.activeMissionId = campaign.missions[0]?.id ?? null;
      }),

    resetCampaign: () =>
      set((state) => {
        state.campaign = createCampaign();
        state.selectedMissionId = null;
        state.activeMissionId = null;
      }),

    updateCampaignMeta: (patch) =>
      set((state) => {
        Object.assign(state.campaign, patch);
      }),

    // A campaign autosaved/imported before coverPage existed won't have it
    // (see the CoverPage type's undefined-at-runtime caveat) - fall back to
    // the default before merging so the patch always lands on a real object.
    updateCoverPage: (patch) =>
      set((state) => {
        state.campaign.coverPage = { ...createCoverPage(), ...state.campaign.coverPage, ...patch };
      }),

    addMission: () => {
      const mission = createMission({ name: `M${get().campaign.missions.length + 1} - New Mission` });
      set((state) => {
        state.campaign.missions.push(mission);
        state.selectedMissionId = mission.id;
      });
      return mission.id;
    },

    removeMission: (missionId) =>
      set((state) => {
        const idx = state.campaign.missions.findIndex((m: Mission) => m.id === missionId);
        if (idx === -1) return;
        state.campaign.missions.splice(idx, 1);
        if (state.selectedMissionId === missionId) {
          state.selectedMissionId = state.campaign.missions[0]?.id ?? null;
        }
      }),

    reorderMission: (missionId, direction) =>
      set((state) => {
        const idx = state.campaign.missions.findIndex((m: Mission) => m.id === missionId);
        const target = idx + direction;
        if (idx === -1 || target < 0 || target >= state.campaign.missions.length) return;
        const [mission] = state.campaign.missions.splice(idx, 1);
        state.campaign.missions.splice(target, 0, mission);
      }),

    selectMission: (missionId) =>
      set((state) => {
        state.selectedMissionId = missionId;
      }),

    setActiveMissionId: (missionId) =>
      set((state) => {
        state.activeMissionId = missionId;
      }),

    updateMissionMeta: (missionId, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (mission) Object.assign(mission, patch);
      }),

    addObjective: (missionId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        mission?.objectives.push(createObjective());
      }),

    updateObjective: (missionId, objectiveId, text) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const objective = mission?.objectives.find((o: Objective) => o.id === objectiveId);
        if (objective) objective.text = text;
      }),

    removeObjective: (missionId, objectiveId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.objectives = mission.objectives.filter((o: Objective) => o.id !== objectiveId);
      }),

    addSpecialRule: (missionId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        mission?.specialRules.push(createSpecialRule());
      }),

    updateSpecialRule: (missionId, ruleId, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const rule = mission?.specialRules.find((r: SpecialRule) => r.id === ruleId);
        if (rule) Object.assign(rule, patch);
      }),

    removeSpecialRule: (missionId, ruleId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.specialRules = mission.specialRules.filter((r: SpecialRule) => r.id !== ruleId);
      }),

    addTile: (missionId, tileName, gridX = 0, gridY = 0) => {
      const id = nanoid();
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        mission?.map.tiles.push({ id, tileName, gridX, gridY, rotation: 0 });
      });
      return id;
    },

    updateTilePosition: (missionId, tileId, gridX, gridY, rotation) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const tile = mission?.map.tiles.find((t: PlacedTile) => t.id === tileId);
        if (tile) {
          tile.gridX = gridX;
          tile.gridY = gridY;
          tile.rotation = rotation;
        }
      }),

    removeTile: (missionId, tileId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.map.tiles = mission.map.tiles.filter((t: PlacedTile) => t.id !== tileId);
      }),

    addToken: (missionId, tokenName, x = 64, y = 64) => {
      const id = nanoid();
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const order = mission.map.tokens.length;
        mission.map.tokens.push({ id, tokenName, x, y, rotation: 0, scale: defaultTokenScale(tokenName), order });
      });
      return id;
    },

    updateTokenTransform: (missionId, tokenId, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const token = mission?.map.tokens.find((t: PlacedToken) => t.id === tokenId);
        if (token) Object.assign(token, patch);
      }),

    bringTokenToFront: (missionId, tokenId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const maxOrder = Math.max(-1, ...mission.map.tokens.map((t: PlacedToken) => t.order));
        const token = mission.map.tokens.find((t: PlacedToken) => t.id === tokenId);
        if (token) token.order = maxOrder + 1;
      }),

    removeToken: (missionId, tokenId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.map.tokens = mission.map.tokens.filter((t: PlacedToken) => t.id !== tokenId);
      }),

    clearMap: (missionId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.map.tiles = [];
        mission.map.tokens = [];
      }),

    addBloodStain: (missionId, overrides) => {
      const stain = createBloodStain(overrides);
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        mission?.bloodStains.push(stain);
      });
      return stain.id;
    },

    updateBloodStain: (missionId, stainId, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const stain = mission?.bloodStains.find((s: BloodStain) => s.id === stainId);
        if (stain) Object.assign(stain, patch);
      }),

    removeBloodStain: (missionId, stainId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.bloodStains = mission.bloodStains.filter((s: BloodStain) => s.id !== stainId);
      }),

    clearBloodStains: (missionId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (mission) mission.bloodStains = [];
      }),

    regenerateRandomBloodStains: (missionId, stains) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.bloodStains = stains.map((stain) => ({ id: nanoid(), ...stain }));
      }),
  })),
);

export type { Difficulty, PageSize };
