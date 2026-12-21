import { create } from 'zustand';
import { current } from 'immer';
import { immer } from 'zustand/middleware/immer';
import type {
  BloodStain,
  Campaign,
  CampaignSettings,
  CoverPage,
  Difficulty,
  InfoBox,
  MapState,
  Mission,
  MissionArrangement,
  LegendPosition,
  MissionLayoutOverrides,
  NumberedCard,
  NumberedCardList,
  Objective,
  PageSize,
  PlacedArtwork,
  PlacedTile,
  PlacedToken,
  SectorRect,
  SpecialRule,
  TileRotation,
} from '../data/types';
import { createArtwork, createBloodStain, createCampaign, createCoverPage, createInfoBox, createMission, createNumberedCard, createObjective, createSpecialRule } from '../data/factories';
import { BLOOD_STAIN_GLYPHS, defaultTokenScale, ITEM_NAMES, itemImageUrl } from '../data/assetManifest';
import { nanoid } from 'nanoid';
import { mapById, missionExtraMaps } from '../data/extraMaps';
import { normalizeArrangement, resolveArrangement } from '../data/missionArrangement';
import { extraPageKey } from '../data/decorationPages';
import { applyCell, nextSectorName } from '../components/map/sectorGeometry';
import { repairCampaignText } from '../data/textRepair';
import { rotateMapClockwise } from '../data/mapRotation';
import { migrateRibbonSide } from '../components/booklet/ribbonSide';
import { normalizeCampaignSettings, withCampaignSettings } from '../data/campaignSettings';
import { lastUsedSettings, useAppSettingsStore } from './appSettingsStore';

// Which single placed stain/artwork (identified by its own mission, since
// any visible page's items can be clicked regardless of which mission is
// currently "focused") is selected, showing its rotate/resize handles.
interface StainSelection {
  missionId: string;
  stainId: string;
}

interface ArtworkSelection {
  missionId: string;
  artworkId: string;
}

interface CampaignStoreState {
  campaign: Campaign;
  selectedMissionId: string | null;
  // Which mission's page is currently scrolled into view in the booklet
  // preview - a view-only "scrollspy" indicator for the sidebar's mission
  // list, distinct from selectedMissionId (which is the target of an
  // explicit edit action and controls which mission a modal shows). Also
  // the target mission for the floating stain/artwork toolbars' add-mode
  // and Regenerate actions (see DecorationSections.tsx).
  activeMissionId: string | null;

  // Stain/artwork sidebar-section state (DecorationSections.tsx) - ephemeral
  // view state, not persisted, same reasoning as activeMissionId above.
  // Rendered once for the whole app (not per mission page), so this can't
  // live as local component state the way it used to when each mission
  // page had its own toolbar.
  addMode: 'stain' | 'artwork' | null;
  stainType: string;
  artworkSource: string;
  selectedStain: StainSelection | null;
  selectedArtwork: ArtworkSelection | null;
  setAddMode: (mode: 'stain' | 'artwork' | null) => void;
  setStainType: (type: string) => void;
  setArtworkSource: (source: string) => void;
  selectStain: (missionId: string, stainId: string) => void;
  selectArtwork: (missionId: string, artworkId: string) => void;
  clearSelection: () => void;

  loadCampaign: (campaign: Campaign) => void;
  resetCampaign: () => void;

  updateCampaignSettings: (patch: Partial<CampaignSettings>) => void;
  updateCampaignMeta: (patch: Partial<Pick<Campaign, 'title' | 'author' | 'showAuthorOnFirstMission' | 'edition' | 'pageSize' | 'docType' | 'ribbonEdition' | 'ribbonSide' | 'ribbonColor'>>) => void;
  updateCoverPage: (patch: Partial<CoverPage>) => void;

  addMission: () => string;
  appendMissions: (missions: Mission[]) => void;
  removeMission: (missionId: string) => void;
  moveMission: (fromIndex: number, toIndex: number) => void;
  selectMission: (missionId: string | null) => void;
  setActiveMissionId: (missionId: string | null) => void;
  updateMissionMeta: (
    missionId: string,
    patch: Partial<
      Pick<
        Mission,
        | 'name'
        | 'difficulty'
        | 'survivors'
        | 'duration'
        | 'description'
        | 'legendPosition'
        | 'legendEnabled'
        | 'diagramEnabled'
        | 'objectivesOrdered'
      >
    >,
  ) => void;
  /** Writes the Mission layout and deletes the legacy rulesLayout / cardsLayout / layout.mapOwnPage (single source of truth). */
  setMissionArrangement: (missionId: string, arrangement: MissionArrangement) => void;
  updateMissionLayout: (missionId: string, patch: Partial<MissionLayoutOverrides>, mapId?: string | null) => void;
  resetMissionLayout: (missionId: string, mapId?: string | null) => void;
  setLegendPosition: (missionId: string, pos: LegendPosition, mapId?: string | null) => void;

  addObjective: (missionId: string) => void;
  updateObjective: (missionId: string, objectiveId: string, text: string) => void;
  removeObjective: (missionId: string, objectiveId: string) => void;
  reorderObjective: (missionId: string, fromIndex: number, toIndex: number) => void;

  addSpecialRule: (missionId: string) => void;
  updateSpecialRule: (missionId: string, ruleId: string, patch: Partial<Pick<SpecialRule, 'title' | 'description'>>) => void;
  removeSpecialRule: (missionId: string, ruleId: string) => void;
  addNumberedCard: (missionId: string, list: NumberedCardList) => void;
  updateNumberedCard: (missionId: string, list: NumberedCardList, id: string, patch: Partial<Pick<NumberedCard, 'story' | 'text'>>) => void;
  removeNumberedCard: (missionId: string, list: NumberedCardList, id: string) => void;
  reorderNumberedCard: (missionId: string, list: NumberedCardList, fromIndex: number, toIndex: number) => void;

  addInfoBox: (missionId: string) => void;
  updateInfoBox: (missionId: string, id: string, patch: Partial<Omit<InfoBox, 'id'>>) => void;
  removeInfoBox: (missionId: string, id: string) => void;
  reorderInfoBox: (missionId: string, fromIndex: number, toIndex: number) => void;

  addTile: (missionId: string, tileName: string, gridX?: number, gridY?: number, mapId?: string | null) => string;
  updateTilePosition: (missionId: string, tileId: string, gridX: number, gridY: number, rotation: TileRotation, subLane?: -1 | 0 | 1, mapId?: string | null) => void;
  removeTile: (missionId: string, tileId: string, mapId?: string | null) => void;

  addToken: (missionId: string, tokenName: string, x?: number, y?: number, mapId?: string | null) => string;
  updateTokenTransform: (missionId: string, tokenId: string, patch: Partial<Pick<PlacedToken, 'x' | 'y' | 'rotation' | 'scale'>>, mapId?: string | null) => void;
  bringTokenToFront: (missionId: string, tokenId: string, mapId?: string | null) => void;
  removeToken: (missionId: string, tokenId: string, mapId?: string | null) => void;
  clearMap: (missionId: string, mapId?: string | null) => void;
  rotateMap: (missionId: string, mapId?: string | null) => void;

  // Map sectors (see docs/architecture/sectors.md). `namePrefix` is the
  // localized "Sector" word - the store has no i18n access.
  addSector: (missionId: string, namePrefix: string, mapId?: string | null) => string;
  renameSector: (missionId: string, sectorId: string, name: string, mapId?: string | null) => void;
  removeSector: (missionId: string, sectorId: string, mapId?: string | null) => void;
  paintSectorCell: (missionId: string, sectorId: string, cell: SectorRect, mode: 'add' | 'remove', mapId?: string | null) => void;
  setSectorLabelPosition: (missionId: string, sectorId: string, x: number | null, y: number | null, mapId?: string | null) => void;

  // Additional maps (docs/architecture/extra-maps.md). The main map
  // (Mission.map) is map null; the others are Mission.extraMaps. Every map
  // action above takes an optional trailing `mapId` (omitted/null = main
  // map). `map` defaults to an empty MapState. Returns the new map id ('' if
  // the mission doesn't exist).
  addMap: (missionId: string, label?: string, map?: MapState) => string;
  removeMap: (missionId: string, mapId: string) => void;
  renameMap: (missionId: string, mapId: string | null, label: string) => void;
  /** Show/hide a map's name caption (null = main map). */
  setMapLabelVisible: (missionId: string, mapId: string | null, visible: boolean) => void;
  setLegendEnabled: (missionId: string, mapId: string | null, enabled: boolean) => void;
  setDiagramEnabled: (missionId: string, mapId: string | null, enabled: boolean) => void;
  // Moves an EXTRA map one place earlier (-1) / later (+1) among the extras
  // (the main map always stays first).
  reorderMap: (missionId: string, mapId: string, direction: -1 | 1) => void;
  // Moves an EXTRA map to position `toIndex` among the extras (0 = right after the main map); clamped.
  moveMap: (missionId: string, mapId: string, toIndex: number) => void;
  // Replaces a map's whole MapState (mapId null = main map).
  setExtraMap: (missionId: string, mapId: string | null, map: MapState) => void;

  addBloodStain: (missionId: string, overrides?: Partial<Omit<BloodStain, 'id'>>) => string;
  updateBloodStain: (missionId: string, stainId: string, patch: Partial<Omit<BloodStain, 'id'>>) => void;
  removeBloodStain: (missionId: string, stainId: string) => void;
  clearBloodStains: (missionId: string) => void;
  regenerateRandomBloodStains: (missionId: string, stains: Array<Omit<BloodStain, 'id'>>) => void;

  addArtwork: (missionId: string, overrides?: Partial<Omit<PlacedArtwork, 'id'>>) => string;
  updateArtwork: (missionId: string, artworkId: string, patch: Partial<Omit<PlacedArtwork, 'id'>>) => void;
  removeArtwork: (missionId: string, artworkId: string) => void;

  // Campaign-wide uploaded artwork library (see CustomArtwork in types.ts) -
  // shared across every mission's page, unlike PlacedArtwork instances
  // which each belong to one mission.
  addCustomArtwork: (source: string) => string;
  removeCustomArtwork: (id: string) => void;
}

function findMission(campaign: Campaign, missionId: string): Mission | undefined {
  return campaign.missions.find((m) => m.id === missionId);
}

// The MapState an edit targets: the mission's main map, or the extra map
// `mapId` names (null/undefined = main). See data/extraMaps.ts.
function mapOf(campaign: Campaign, missionId: string, mapId?: string | null): MapState | undefined {
  const mission = findMission(campaign, missionId);
  return mission ? mapById(mission, mapId) : undefined;
}

// Copy the loaded campaign's settings into the last-used store (see appSettingsStore.ts).
function mirrorSettings(campaign: Campaign): void {
  if (campaign.settings) useAppSettingsStore.getState().applySettings(campaign.settings);
}

export const useCampaignStore = create<CampaignStoreState>()(
  immer((set, get) => ({
    campaign: createCampaign(),
    selectedMissionId: null,
    activeMissionId: null,

    addMode: null,
    stainType: BLOOD_STAIN_GLYPHS[0],
    artworkSource: itemImageUrl(ITEM_NAMES[0]),
    selectedStain: null,
    selectedArtwork: null,

    setAddMode: (mode) =>
      set((state) => {
        state.addMode = mode;
      }),

    setStainType: (type) =>
      set((state) => {
        state.stainType = type;
      }),

    setArtworkSource: (source) =>
      set((state) => {
        state.artworkSource = source;
      }),

    // Selecting an existing placed item always cancels any pending
    // "armed to place a new one" add-mode - the user's intent just shifted
    // from adding to editing, and leaving add-mode on would place an extra
    // stray item the next time they clicked empty page space.
    selectStain: (missionId, stainId) =>
      set((state) => {
        state.addMode = null;
        state.selectedArtwork = null;
        state.selectedStain = { missionId, stainId };
      }),

    selectArtwork: (missionId, artworkId) =>
      set((state) => {
        state.addMode = null;
        state.selectedStain = null;
        state.selectedArtwork = { missionId, artworkId };
      }),

    clearSelection: () =>
      set((state) => {
        state.selectedStain = null;
        state.selectedArtwork = null;
      }),

    loadCampaign: (campaign) => {
      set((state) => {
        // Fills ribbonSide from the legacy ribbonAlternate boolean (autosaves).
        // Missing/invalid settings are filled from the last-used values; present ones win.
        state.campaign = withCampaignSettings(repairCampaignText(migrateRibbonSide(campaign)), lastUsedSettings());
        state.selectedMissionId = campaign.missions[0]?.id ?? null;
        state.activeMissionId = campaign.missions[0]?.id ?? null;
        state.addMode = null;
        state.selectedStain = null;
        state.selectedArtwork = null;
      });
      mirrorSettings(get().campaign);
    },

    resetCampaign: () => {
      set((state) => {
        state.campaign = createCampaign();
        state.selectedMissionId = null;
        state.activeMissionId = null;
        state.addMode = null;
        state.selectedStain = null;
        state.selectedArtwork = null;
      });
      mirrorSettings(get().campaign);
    },

    // Edits an App Setting on the campaign (normal mutation path => autosave) and
    // mirrors it into the last-used store.
    updateCampaignSettings: (patch) => {
      set((state) => {
        state.campaign.settings = normalizeCampaignSettings(
          { ...state.campaign.settings, ...patch },
          lastUsedSettings(),
        );
      });
      mirrorSettings(get().campaign);
    },

    updateCampaignMeta: (patch) =>
      set((state) => {
        for (const key of Object.keys(patch) as Array<keyof typeof patch>) {
          const value = patch[key];
          if (value === undefined) delete state.campaign[key];
          else (state.campaign as Record<string, unknown>)[key] = value;
        }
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

    // Adds ready-made missions after the existing ones (the generator's
    // "Append to current campaign"). Like addMission, there is no undo
    // history in this store; campaign title/settings stay untouched and the
    // first appended mission becomes the selected one.
    appendMissions: (missions) =>
      set((state) => {
        if (missions.length === 0) return;
        state.campaign.missions.push(...missions);
        state.selectedMissionId = missions[0].id;
      }),

    removeMission: (missionId) =>
      set((state) => {
        const idx = state.campaign.missions.findIndex((m: Mission) => m.id === missionId);
        if (idx === -1) return;
        state.campaign.missions.splice(idx, 1);
        if (state.selectedMissionId === missionId) {
          state.selectedMissionId = state.campaign.missions[0]?.id ?? null;
        }
        if (state.activeMissionId === missionId) {
          state.activeMissionId = state.campaign.missions[0]?.id ?? null;
        }
        if (state.selectedStain?.missionId === missionId) state.selectedStain = null;
        if (state.selectedArtwork?.missionId === missionId) state.selectedArtwork = null;
      }),

    moveMission: (fromIndex, toIndex) =>
      set((state) => {
        const missions = state.campaign.missions;
        const last = missions.length - 1;
        // Silent no-op for same-index or out-of-range (drop on self, arrow key at the ends).
        if (fromIndex === toIndex) return;
        if (fromIndex < 0 || fromIndex > last || toIndex < 0 || toIndex > last) return;
        const [mission] = missions.splice(fromIndex, 1);
        missions.splice(toIndex, 0, mission);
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

    setMissionArrangement: (missionId, arrangement) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.arrangement = normalizeArrangement(arrangement, mission.infoBoxes);
        delete mission.rulesLayout;
        delete mission.cardsLayout;
        if (mission.layout && 'mapOwnPage' in mission.layout) delete mission.layout.mapOwnPage;
      }),

    // layout was added after the initial release (see Mission's comment in
    // types.ts) - fall back to {} before merging, same as updateCoverPage.
    // A patch key explicitly set to undefined deletes that key (rather than
    // storing `key: undefined`) so exported JSON only ever contains keys the
    // user actually overrode.
    // mapId routes to an extra map's own layout (null/undefined = main map).
    updateMissionLayout: (missionId, patch, mapId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const extra = mapId == null ? undefined : missionExtraMaps(mission).find((f) => f.id === mapId);
        if (mapId != null && !extra) return;
        const target = extra ?? mission;
        const layout: MissionLayoutOverrides = { ...(target.layout ?? {}) };
        for (const key of Object.keys(patch) as Array<keyof MissionLayoutOverrides>) {
          const value = patch[key];
          if (value === undefined) delete layout[key];
          else (layout as Record<string, unknown>)[key] = value;
        }
        target.layout = layout;
      }),

    resetMissionLayout: (missionId, mapId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const extra = mapId == null ? undefined : missionExtraMaps(mission).find((f) => f.id === mapId);
        if (mapId != null && !extra) return;
        const target = extra ?? mission;
        target.layout = {};
        target.legendPosition = 'auto';
      }),

    setLegendPosition: (missionId, pos, mapId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const extra = mapId == null ? undefined : missionExtraMaps(mission).find((f) => f.id === mapId);
        if (mapId != null && !extra) return;
        (extra ?? mission).legendPosition = pos;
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

    // Same splice-out/splice-in shape as moveMission above, but on the
    // mission's own objectives array and by explicit index rather than a
    // +-1 direction - the drag handle in ObjectivesEditor knows exactly
    // which row it was dropped on, not just "up" or "down". Silently a
    // no-op for an out-of-range toIndex/fromIndex or a same-index drop,
    // same as moveMission's own out-of-range guard.
    reorderObjective: (missionId, fromIndex, toIndex) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const list = mission.objectives;
        if (fromIndex < 0 || fromIndex >= list.length) return;
        if (toIndex < 0 || toIndex >= list.length || toIndex === fromIndex) return;
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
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

    addNumberedCard: (missionId, list) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        (mission[list] ??= []).push(createNumberedCard());
      }),

    updateNumberedCard: (missionId, list, id, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const card = mission?.[list]?.find((c: NumberedCard) => c.id === id);
        if (card) Object.assign(card, patch);
      }),

    // Removing the last item deletes the key so an emptied list leaves no trace.
    removeNumberedCard: (missionId, list, id) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission?.[list]) return;
        const next = mission[list]!.filter((c: NumberedCard) => c.id !== id);
        if (next.length === 0) delete mission[list];
        else mission[list] = next;
      }),

    reorderNumberedCard: (missionId, list, fromIndex, toIndex) =>
      set((state) => {
        const arr = findMission(state.campaign, missionId)?.[list];
        if (!arr) return;
        if (fromIndex < 0 || fromIndex >= arr.length) return;
        if (toIndex < 0 || toIndex >= arr.length || toIndex === fromIndex) return;
        const [moved] = arr.splice(fromIndex, 1);
        arr.splice(toIndex, 0, moved);
      }),

    addInfoBox: (missionId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        const boxes = (mission.infoBoxes ??= []);
        boxes.push(createInfoBox());
        mission.arrangement = normalizeArrangement(resolveArrangement(mission), boxes);
        delete mission.rulesLayout;
        delete mission.cardsLayout;
        if (mission.layout && 'mapOwnPage' in mission.layout) delete mission.layout.mapOwnPage;
      }),

    updateInfoBox: (missionId, id, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const box = mission?.infoBoxes?.find((b) => b.id === id);
        if (!mission || !box) return;
        const prevWidth = box.width;
        for (const key of Object.keys(patch) as Array<keyof typeof patch>) {
          const value = patch[key];
          if (value === undefined) delete box[key];
          else (box as unknown as Record<string, unknown>)[key] = value;
        }
        if ('width' in patch && box.width !== prevWidth) {
          mission.arrangement = normalizeArrangement(resolveArrangement(mission), mission.infoBoxes);
          delete mission.rulesLayout;
          delete mission.cardsLayout;
          if (mission.layout && 'mapOwnPage' in mission.layout) delete mission.layout.mapOwnPage;
        }
      }),

    removeInfoBox: (missionId, id) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission?.infoBoxes) return;
        const next = mission.infoBoxes.filter((b) => b.id !== id);
        if (next.length === 0) delete mission.infoBoxes;
        else mission.infoBoxes = next;
        if (mission.arrangement) {
          mission.arrangement = normalizeArrangement(mission.arrangement, mission.infoBoxes ?? []);
        }
      }),

    reorderInfoBox: (missionId, fromIndex, toIndex) =>
      set((state) => {
        const arr = findMission(state.campaign, missionId)?.infoBoxes;
        if (!arr) return;
        if (fromIndex < 0 || fromIndex >= arr.length) return;
        if (toIndex < 0 || toIndex >= arr.length || toIndex === fromIndex) return;
        const [moved] = arr.splice(fromIndex, 1);
        arr.splice(toIndex, 0, moved);
      }),

    addTile: (missionId, tileName, gridX = 0, gridY = 0, mapId) => {
      const id = nanoid();
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        map?.tiles.push({ id, tileName, gridX, gridY, rotation: 0 });
      });
      return id;
    },

    updateTilePosition: (missionId, tileId, gridX, gridY, rotation, subLane, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        const tile = map?.tiles.find((t: PlacedTile) => t.id === tileId);
        if (tile) {
          tile.gridX = gridX;
          tile.gridY = gridY;
          tile.rotation = rotation;
          if (subLane !== undefined) tile.subLane = subLane;
        }
      }),

    removeTile: (missionId, tileId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        map.tiles = map.tiles.filter((t: PlacedTile) => t.id !== tileId);
      }),

    addToken: (missionId, tokenName, x = 64, y = 64, mapId) => {
      const id = nanoid();
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        const order = map.tokens.length;
        map.tokens.push({ id, tokenName, x, y, rotation: 0, scale: defaultTokenScale(tokenName), order });
      });
      return id;
    },

    updateTokenTransform: (missionId, tokenId, patch, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        const token = map?.tokens.find((t: PlacedToken) => t.id === tokenId);
        if (token) Object.assign(token, patch);
      }),

    bringTokenToFront: (missionId, tokenId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        const maxOrder = Math.max(-1, ...map.tokens.map((t: PlacedToken) => t.order));
        const token = map.tokens.find((t: PlacedToken) => t.id === tokenId);
        if (token) token.order = maxOrder + 1;
      }),

    removeToken: (missionId, tokenId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        map.tokens = map.tokens.filter((t: PlacedToken) => t.id !== tokenId);
      }),

    clearMap: (missionId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        map.tiles = [];
        map.tokens = [];
        map.sectors = [];
      }),

    rotateMap: (missionId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        const rotated = rotateMapClockwise(current(map));
        map.tiles = rotated.tiles;
        map.tokens = rotated.tokens;
        if (rotated.sectors) map.sectors = rotated.sectors;
      }),

    addSector: (missionId, namePrefix, mapId) => {
      const id = nanoid();
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (!map) return;
        const sectors = (map.sectors ??= []);
        sectors.push({ id, name: nextSectorName(sectors, namePrefix), rects: [] });
      });
      return id;
    },

    renameSector: (missionId, sectorId, name, mapId) =>
      set((state) => {
        const sector = mapOf(state.campaign, missionId, mapId)?.sectors?.find((s) => s.id === sectorId);
        if (sector) sector.name = name;
      }),

    removeSector: (missionId, sectorId, mapId) =>
      set((state) => {
        const map = mapOf(state.campaign, missionId, mapId);
        if (map?.sectors) map.sectors = map.sectors.filter((s) => s.id !== sectorId);
      }),

    paintSectorCell: (missionId, sectorId, cell, mode, mapId) =>
      set((state) => {
        const sectors = mapOf(state.campaign, missionId, mapId)?.sectors;
        const target = sectors?.find((s) => s.id === sectorId);
        if (!sectors || !target) return;
        target.rects = applyCell(target.rects, cell, mode);
        // Sectors are exclusive: painting into one steals the cell from any
        // other that held it. Emptied sectors are kept (still renameable).
        if (mode === 'add') {
          for (const other of sectors) {
            if (other.id !== sectorId && other.rects.length > 0) other.rects = applyCell(other.rects, cell, 'remove');
          }
        }
      }),

    setSectorLabelPosition: (missionId, sectorId, x, y, mapId) =>
      set((state) => {
        const sector = mapOf(state.campaign, missionId, mapId)?.sectors?.find((s) => s.id === sectorId);
        if (!sector) return;
        if (x === null || y === null) {
          delete sector.labelX;
          delete sector.labelY;
        } else {
          sector.labelX = x;
          sector.labelY = y;
        }
      }),

    addMap: (missionId, label = '', map) => {
      const id = nanoid();
      let added = false;
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        (mission.extraMaps ??= []).push({ id, label, map: map ?? { tiles: [], tokens: [] } });
        added = true;
      });
      return added ? id : '';
    },

    removeMap: (missionId, mapId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission?.extraMaps) return;
        mission.extraMaps = mission.extraMaps.filter((f) => f.id !== mapId);
        // Stains/artwork placed on that map's page go with it.
        const pageKey = extraPageKey(mapId);
        mission.bloodStains = mission.bloodStains.filter((s: BloodStain) => s.page !== pageKey);
        if (mission.artworks) mission.artworks = mission.artworks.filter((a: PlacedArtwork) => a.page !== pageKey);
        if (state.selectedStain?.missionId === missionId && !mission.bloodStains.some((s: BloodStain) => s.id === state.selectedStain?.stainId)) {
          state.selectedStain = null;
        }
        if (state.selectedArtwork?.missionId === missionId && !(mission.artworks ?? []).some((a: PlacedArtwork) => a.id === state.selectedArtwork?.artworkId)) {
          state.selectedArtwork = null;
        }
        // Back to a single-map mission: drop the (now unused) main label and
        // the empty array so exported JSON stays identical to a pre-extra-maps one.
        if (mission.extraMaps.length === 0) {
          delete mission.extraMaps;
          delete mission.mapLabel;
        }
      }),

    renameMap: (missionId, mapId, label) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        if (mapId === null) {
          if (label) mission.mapLabel = label;
          else delete mission.mapLabel;
          return;
        }
        const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
        if (extra) extra.label = label;
      }),

    setMapLabelVisible: (missionId, mapId, visible) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        if (mapId === null) {
          mission.mapLabelVisible = visible;
          return;
        }
        const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
        if (extra) extra.labelVisible = visible;
      }),

    setLegendEnabled: (missionId, mapId, enabled) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        if (mapId === null) {
          mission.legendEnabled = enabled;
          return;
        }
        const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
        if (extra) extra.legendEnabled = enabled;
      }),

    setDiagramEnabled: (missionId, mapId, enabled) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        if (mapId === null) {
          mission.diagramEnabled = enabled;
          return;
        }
        const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
        if (extra) extra.diagramEnabled = enabled;
      }),

    reorderMap: (missionId, mapId, direction) =>
      set((state) => {
        const extras = findMission(state.campaign, missionId)?.extraMaps;
        if (!extras) return;
        const idx = extras.findIndex((f) => f.id === mapId);
        const target = idx + direction;
        if (idx === -1 || target < 0 || target >= extras.length) return;
        const [moved] = extras.splice(idx, 1);
        extras.splice(target, 0, moved);
      }),

    moveMap: (missionId, mapId, toIndex) =>
      set((state) => {
        const extras = findMission(state.campaign, missionId)?.extraMaps;
        if (!extras) return;
        const idx = extras.findIndex((f) => f.id === mapId);
        if (idx === -1) return;
        const [moved] = extras.splice(idx, 1);
        extras.splice(Math.max(0, Math.min(extras.length, Math.round(toIndex))), 0, moved);
      }),

    setExtraMap: (missionId, mapId, map) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        if (mapId === null) {
          mission.map = map;
          return;
        }
        const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
        if (extra) extra.map = map;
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
        if (state.selectedStain?.missionId === missionId && state.selectedStain?.stainId === stainId) {
          state.selectedStain = null;
        }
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
        // Only the first page is randomized; stains on other pages are kept.
        mission.bloodStains = [
          ...stains.map((stain) => ({ id: nanoid(), ...stain })),
          ...mission.bloodStains.filter((s: BloodStain) => s.page !== undefined),
        ];
        if (state.selectedStain?.missionId === missionId) {
          const sel = state.selectedStain.stainId;
          if (!mission.bloodStains.some((s: BloodStain) => s.id === sel)) state.selectedStain = null;
        }
      }),

    addArtwork: (missionId, overrides) => {
      const artwork = createArtwork(overrides);
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        // artworks was added after the initial release (see Mission's
        // comment in types.ts) - a mission loaded before this field existed
        // won't have the array yet.
        (mission.artworks ??= []).push(artwork);
      });
      return artwork.id;
    },

    updateArtwork: (missionId, artworkId, patch) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        const artwork = mission?.artworks?.find((a: PlacedArtwork) => a.id === artworkId);
        if (artwork) Object.assign(artwork, patch);
      }),

    removeArtwork: (missionId, artworkId) =>
      set((state) => {
        const mission = findMission(state.campaign, missionId);
        if (!mission) return;
        mission.artworks = (mission.artworks ?? []).filter((a: PlacedArtwork) => a.id !== artworkId);
        if (state.selectedArtwork?.missionId === missionId && state.selectedArtwork?.artworkId === artworkId) {
          state.selectedArtwork = null;
        }
      }),

    addCustomArtwork: (source) => {
      const id = nanoid();
      set((state) => {
        // customArtworks was added after the initial release - see
        // Campaign's comment in types.ts.
        (state.campaign.customArtworks ??= []).push({ id, source });
      });
      return id;
    },

    removeCustomArtwork: (id) =>
      set((state) => {
        state.campaign.customArtworks = (state.campaign.customArtworks ?? []).filter((a) => a.id !== id);
      }),
  })),
);

export type { Difficulty, PageSize };
