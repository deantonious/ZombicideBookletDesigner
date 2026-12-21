import { beforeEach, describe, expect, it } from 'vitest';
import { useCampaignStore } from './campaignStore';
import { createCampaign, createMission } from '../data/factories';

beforeEach(() => {
  useCampaignStore.setState({ campaign: createCampaign(), selectedMissionId: null });
});

describe('campaignStore', () => {
  it('adds and selects a mission', () => {
    const { addMission } = useCampaignStore.getState();
    const id = addMission();
    const state = useCampaignStore.getState();
    expect(state.campaign.missions).toHaveLength(1);
    expect(state.campaign.missions[0].id).toBe(id);
    expect(state.selectedMissionId).toBe(id);
  });

  it('removes a mission and falls back selection to another mission', () => {
    const { addMission, removeMission } = useCampaignStore.getState();
    const first = addMission();
    const second = addMission();
    removeMission(second);
    let state = useCampaignStore.getState();
    expect(state.campaign.missions.map((m) => m.id)).toEqual([first]);
    expect(state.selectedMissionId).toBe(first);

    removeMission(first);
    state = useCampaignStore.getState();
    expect(state.campaign.missions).toHaveLength(0);
    expect(state.selectedMissionId).toBeNull();
  });

  describe('moveMission', () => {
    const setup = () => {
      const { addMission } = useCampaignStore.getState();
      return [addMission(), addMission(), addMission()];
    };
    const order = () => useCampaignStore.getState().campaign.missions.map((m) => m.id);

    it('moves a mission down and up', () => {
      const [a, b, c] = setup();
      useCampaignStore.getState().moveMission(0, 1);
      expect(order()).toEqual([b, a, c]);
      useCampaignStore.getState().moveMission(2, 0);
      expect(order()).toEqual([c, b, a]);
    });

    it('moves first to last and last to first', () => {
      const [a, b, c] = setup();
      useCampaignStore.getState().moveMission(0, 2);
      expect(order()).toEqual([b, c, a]);
      useCampaignStore.getState().moveMission(2, 0);
      expect(order()).toEqual([a, b, c]);
    });

    it('is a no-op for the same index', () => {
      const [a, b, c] = setup();
      useCampaignStore.getState().moveMission(1, 1);
      expect(order()).toEqual([a, b, c]);
    });

    it('is a no-op for out-of-range indexes', () => {
      const [a, b, c] = setup();
      const { moveMission } = useCampaignStore.getState();
      moveMission(-1, 1);
      moveMission(0, -1);
      moveMission(0, 3);
      moveMission(3, 0);
      expect(order()).toEqual([a, b, c]);
    });
  });

  it('manages objectives and special rules independently per mission', () => {
    const { addMission, addObjective, updateObjective, addSpecialRule, updateSpecialRule } =
      useCampaignStore.getState();
    const m1 = addMission();
    const m2 = addMission();

    addObjective(m1);
    addSpecialRule(m1);
    addObjective(m2);

    let state = useCampaignStore.getState();
    const mission1 = state.campaign.missions.find((m) => m.id === m1)!;
    const mission2 = state.campaign.missions.find((m) => m.id === m2)!;
    expect(mission1.objectives).toHaveLength(1);
    expect(mission1.specialRules).toHaveLength(1);
    expect(mission2.objectives).toHaveLength(1);
    expect(mission2.specialRules).toHaveLength(0);

    updateObjective(m1, mission1.objectives[0].id, 'Kill the abomination');
    updateSpecialRule(m1, mission1.specialRules[0].id, { title: 'Firebomb', description: 'Burn it down.' });

    state = useCampaignStore.getState();
    const updated = state.campaign.missions.find((m) => m.id === m1)!;
    expect(updated.objectives[0].text).toBe('Kill the abomination');
    expect(updated.specialRules[0]).toMatchObject({ title: 'Firebomb', description: 'Burn it down.' });
  });

  it('adds, updates, reorders and removes numbered cards and notes', () => {
    const s = () => useCampaignStore.getState();
    const missionId = s().addMission();
    const get = () => s().campaign.missions.find((m) => m.id === missionId)!;
    expect('objectiveCards' in get()).toBe(false);
    expect('notes' in get()).toBe(false);
    s().addNumberedCard(missionId, 'objectiveCards');
    s().addNumberedCard(missionId, 'objectiveCards');
    s().addNumberedCard(missionId, 'objectiveCards');
    s().addNumberedCard(missionId, 'notes');
    const [a, b, c] = get().objectiveCards!;
    s().updateNumberedCard(missionId, 'objectiveCards', a.id, { story: 'A', text: 'a' });
    s().updateNumberedCard(missionId, 'objectiveCards', b.id, { story: 'B' });
    s().updateNumberedCard(missionId, 'objectiveCards', c.id, { story: 'C' });
    expect(get().objectiveCards![0]).toMatchObject({ story: 'A', text: 'a' });
    expect(get().notes).toHaveLength(1);
    s().reorderNumberedCard(missionId, 'objectiveCards', 2, 0);
    expect(get().objectiveCards!.map((x) => x.story)).toEqual(['C', 'A', 'B']);
    s().reorderNumberedCard(missionId, 'objectiveCards', 0, 99);
    s().reorderNumberedCard(missionId, 'objectiveCards', 1, 1);
    expect(get().objectiveCards!.map((x) => x.story)).toEqual(['C', 'A', 'B']);
    s().removeNumberedCard(missionId, 'objectiveCards', a.id);
    expect(get().objectiveCards!.map((x) => x.story)).toEqual(['C', 'B']);
    s().removeNumberedCard(missionId, 'notes', get().notes![0].id);
    expect('notes' in get()).toBe(false);
    s().removeNumberedCard(missionId, 'notes', 'nope');
    expect('notes' in get()).toBe(false);
  });

  it('reorders objectives, and is a silent no-op out of range', () => {
    const { addMission, addObjective, updateObjective, reorderObjective } = useCampaignStore.getState();
    const missionId = addMission();
    addObjective(missionId);
    addObjective(missionId);
    addObjective(missionId);
    let mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    const [a, b, c] = mission.objectives;
    updateObjective(missionId, a.id, 'A');
    updateObjective(missionId, b.id, 'B');
    updateObjective(missionId, c.id, 'C');

    // Move the last objective ('C') to the front.
    reorderObjective(missionId, 2, 0);
    mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectives.map((o) => o.text)).toEqual(['C', 'A', 'B']);

    // Move it back down to the end.
    reorderObjective(missionId, 0, 2);
    mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectives.map((o) => o.text)).toEqual(['A', 'B', 'C']);

    // Out-of-range toIndex/fromIndex and a same-index "move" are all no-ops.
    reorderObjective(missionId, 0, 99);
    reorderObjective(missionId, 99, 0);
    reorderObjective(missionId, 1, 1);
    mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectives.map((o) => o.text)).toEqual(['A', 'B', 'C']);
  });

  it('round-trips objectivesOrdered through updateMissionMeta', () => {
    const { addMission, updateMissionMeta } = useCampaignStore.getState();
    const missionId = addMission();
    let mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectivesOrdered).toBeUndefined();

    updateMissionMeta(missionId, { objectivesOrdered: true });
    mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectivesOrdered).toBe(true);

    updateMissionMeta(missionId, { objectivesOrdered: false });
    mission = useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    expect(mission.objectivesOrdered).toBe(false);
  });

  it('setMissionArrangement writes the arrangement and deletes the legacy placement fields', () => {
    const { addMission, updateMissionLayout, setMissionArrangement, resetMissionLayout } = useCampaignStore.getState();
    const missionId = addMission();
    const get = () => useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;
    useCampaignStore.setState((s) => {
      const m = s.campaign.missions.find((x) => x.id === missionId)!;
      m.rulesLayout = 'followObjectivesMapBeside';
      m.cardsLayout = 'afterMap';
    });
    updateMissionLayout(missionId, { mapOwnPage: 'on', mapScale: 0.5 } as never);
    setMissionArrangement(missionId, {
      mission: { left: ['objectives'], right: ['rules'] },
      extra: { left: ['cards'], right: ['notes'] },
      map: 'extraBelow',
    });
    expect(get().arrangement?.map).toBe('extraBelow');
    expect(get().arrangement?.extra.right).toEqual(['notes']);
    expect(get().rulesLayout).toBeUndefined();
    expect(get().cardsLayout).toBeUndefined();
    expect(get().layout?.mapOwnPage).toBeUndefined();
    // Other hand-tuned layout keys are kept; the arrangement survives a layout reset.
    expect(get().layout?.mapScale).toBe(0.5);
    resetMissionLayout(missionId);
    expect(get().arrangement?.map).toBe('extraBelow');
  });

  it('updateCampaignMeta deletes a key when set to undefined and supports author', () => {
    const { updateCampaignMeta } = useCampaignStore.getState();
    updateCampaignMeta({ ribbonEdition: 'CUSTOM', author: 'Jane' });
    expect(useCampaignStore.getState().campaign.ribbonEdition).toBe('CUSTOM');
    expect(useCampaignStore.getState().campaign.author).toBe('Jane');

    updateCampaignMeta({ ribbonEdition: undefined });
    expect('ribbonEdition' in useCampaignStore.getState().campaign).toBe(false);
  });

  it('manages infoBoxes and keeps arrangement in sync across add, width change, reorder, and remove', () => {
    const { addMission, addInfoBox, updateInfoBox, reorderInfoBox, removeInfoBox } = useCampaignStore.getState();
    const missionId = addMission();
    const get = () => useCampaignStore.getState().campaign.missions.find((m) => m.id === missionId)!;

    addInfoBox(missionId);
    addInfoBox(missionId);
    expect(get().infoBoxes).toHaveLength(2);
    const [b1, b2] = get().infoBoxes!;
    expect(get().arrangement?.mission.right).toEqual(['rules', 'cards', 'notes', `info:${b1.id}`, `info:${b2.id}`]);

    // Switching width to 2 moves the ref to mission.below
    updateInfoBox(missionId, b1.id, { width: 2, title: 'Wide Box' });
    expect(get().arrangement?.mission.right).toEqual(['rules', 'cards', 'notes', `info:${b2.id}`]);
    expect(get().arrangement?.mission.below).toEqual([`info:${b1.id}`]);

    // Reorder swaps the list entries
    reorderInfoBox(missionId, 0, 1);
    expect(get().infoBoxes!.map((b) => b.id)).toEqual([b2.id, b1.id]);

    // Setting image: undefined deletes the image key
    updateInfoBox(missionId, b1.id, { image: { dataUrl: 'data:image/png;base64,abc', placement: 'left', widthPct: 40 } });
    expect(get().infoBoxes!.find((b) => b.id === b1.id)?.image?.widthPct).toBe(40);
    updateInfoBox(missionId, b1.id, { image: undefined });
    expect('image' in get().infoBoxes!.find((b) => b.id === b1.id)!).toBe(false);

    // Removing boxes cleans arrangement refs and deletes mission.infoBoxes when empty
    removeInfoBox(missionId, b1.id);
    expect('below' in get().arrangement!.mission).toBe(false);
    removeInfoBox(missionId, b2.id);
    expect('infoBoxes' in get()).toBe(false);
    expect(get().arrangement?.mission.right).toEqual(['rules', 'cards', 'notes']);
  });

  it('places and moves tiles on the grid, and clears the map', () => {
    const { addMission, addTile, updateTilePosition, addToken, clearMap } = useCampaignStore.getState();
    const missionId = addMission();
    const tileId = addTile(missionId, '1R');
    updateTilePosition(missionId, tileId, 2, 3, 90);
    addToken(missionId, 'Exit');

    let mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.map.tiles[0]).toMatchObject({ tileName: '1R', gridX: 2, gridY: 3, rotation: 90 });
    expect(mission.map.tokens).toHaveLength(1);

    clearMap(missionId);
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.map.tiles).toHaveLength(0);
    expect(mission.map.tokens).toHaveLength(0);
  });

  it('adds a blood stain with overrides (click-to-place)', () => {
    const { addMission, addBloodStain } = useCampaignStore.getState();
    const missionId = addMission();
    const stainId = addBloodStain(missionId, { type: 'D', offsetX: 123, offsetY: 456 });

    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.bloodStains).toHaveLength(1);
    expect(mission.bloodStains[0]).toMatchObject({ id: stainId, type: 'D', offsetX: 123, offsetY: 456 });
  });

  it('regenerates a mission\'s blood stains atomically, replacing any existing ones', () => {
    const { addMission, addBloodStain, regenerateRandomBloodStains } = useCampaignStore.getState();
    const missionId = addMission();
    addBloodStain(missionId); // a manually-placed stain that should be wiped by regenerate

    regenerateRandomBloodStains(missionId, [
      { type: 'X', offsetX: 10, offsetY: 20, rotation: 0, size: 64 },
      { type: 'D', offsetX: 30, offsetY: 40, rotation: 90, size: 72 },
    ]);

    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.bloodStains).toHaveLength(2);
    expect(mission.bloodStains[0]).toMatchObject({ type: 'X', offsetX: 10, offsetY: 20 });
    expect(mission.bloodStains[1]).toMatchObject({ type: 'D', offsetX: 30, offsetY: 40 });
    // ids are freshly generated, not reused/undefined
    expect(new Set(mission.bloodStains.map((s) => s.id)).size).toBe(2);
  });

  it('regenerating one mission does not affect another mission\'s blood stains', () => {
    const { addMission, addBloodStain, regenerateRandomBloodStains } = useCampaignStore.getState();
    const m1 = addMission();
    const m2 = addMission();
    addBloodStain(m1);
    addBloodStain(m2);

    regenerateRandomBloodStains(m1, [{ type: 'X', offsetX: 1, offsetY: 1, rotation: 0, size: 64 }]);

    const state = useCampaignStore.getState();
    expect(state.campaign.missions.find((m) => m.id === m1)!.bloodStains).toHaveLength(1);
    expect(state.campaign.missions.find((m) => m.id === m2)!.bloodStains).toHaveLength(1);
  });

  it('adds, updates, and removes a placed artwork', () => {
    const { addMission, addArtwork, updateArtwork, removeArtwork } = useCampaignStore.getState();
    const missionId = addMission();
    const artworkId = addArtwork(missionId, { source: 'images/items/axe.png', offsetX: 200, offsetY: 300 });

    let mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.artworks).toHaveLength(1);
    expect(mission.artworks[0]).toMatchObject({ id: artworkId, source: 'images/items/axe.png', offsetX: 200, offsetY: 300 });

    updateArtwork(missionId, artworkId, { rotation: 90, size: 96 });
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.artworks[0]).toMatchObject({ rotation: 90, size: 96 });

    removeArtwork(missionId, artworkId);
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.artworks).toHaveLength(0);
  });

  it('adding artwork to one mission does not affect another mission', () => {
    const { addMission, addArtwork } = useCampaignStore.getState();
    const m1 = addMission();
    const m2 = addMission();
    addArtwork(m1, { source: 'images/items/knife.png' });

    const state = useCampaignStore.getState();
    expect(state.campaign.missions.find((m) => m.id === m1)!.artworks).toHaveLength(1);
    expect(state.campaign.missions.find((m) => m.id === m2)!.artworks).toHaveLength(0);
  });

  it('adds and removes a campaign-wide custom artwork library entry', () => {
    const { addCustomArtwork, removeCustomArtwork } = useCampaignStore.getState();
    const id = addCustomArtwork('data:image/png;base64,abc123');

    let state = useCampaignStore.getState();
    expect(state.campaign.customArtworks).toHaveLength(1);
    expect(state.campaign.customArtworks[0]).toMatchObject({ id, source: 'data:image/png;base64,abc123' });

    removeCustomArtwork(id);
    state = useCampaignStore.getState();
    expect(state.campaign.customArtworks).toHaveLength(0);
  });

  it('selecting a stain clears any selected artwork, and vice versa', () => {
    const { addMission, addBloodStain, addArtwork, selectStain, selectArtwork } = useCampaignStore.getState();
    const missionId = addMission();
    const stainId = addBloodStain(missionId);
    const artworkId = addArtwork(missionId);

    selectStain(missionId, stainId);
    expect(useCampaignStore.getState().selectedStain).toEqual({ missionId, stainId });
    expect(useCampaignStore.getState().selectedArtwork).toBeNull();

    selectArtwork(missionId, artworkId);
    expect(useCampaignStore.getState().selectedArtwork).toEqual({ missionId, artworkId });
    expect(useCampaignStore.getState().selectedStain).toBeNull();

    useCampaignStore.getState().clearSelection();
    expect(useCampaignStore.getState().selectedStain).toBeNull();
    expect(useCampaignStore.getState().selectedArtwork).toBeNull();
  });

  it('removing a selected stain or artwork clears the selection', () => {
    const { addMission, addBloodStain, addArtwork, selectStain, selectArtwork, removeBloodStain, removeArtwork } =
      useCampaignStore.getState();
    const missionId = addMission();
    const stainId = addBloodStain(missionId);
    const artworkId = addArtwork(missionId);

    selectStain(missionId, stainId);
    removeBloodStain(missionId, stainId);
    expect(useCampaignStore.getState().selectedStain).toBeNull();

    selectArtwork(missionId, artworkId);
    removeArtwork(missionId, artworkId);
    expect(useCampaignStore.getState().selectedArtwork).toBeNull();
  });

  it('toggles add mode and the current stain type/artwork source', () => {
    const { setAddMode, setStainType, setArtworkSource } = useCampaignStore.getState();
    setAddMode('stain');
    expect(useCampaignStore.getState().addMode).toBe('stain');
    setAddMode(null);
    expect(useCampaignStore.getState().addMode).toBeNull();

    setStainType('D');
    expect(useCampaignStore.getState().stainType).toBe('D');

    setArtworkSource('images/items/axe.png');
    expect(useCampaignStore.getState().artworkSource).toBe('images/items/axe.png');
  });

  it('merges updateMissionLayout patches onto an undefined layout, and lets an undefined patch value delete a key', () => {
    const { addMission, updateMissionLayout } = useCampaignStore.getState();
    const missionId = addMission();

    updateMissionLayout(missionId, { mapScale: 0.5 });
    let mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout).toEqual({ mapScale: 0.5 });

    updateMissionLayout(missionId, { legendWidth: 200 });
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout).toEqual({ mapScale: 0.5, legendWidth: 200 });

    // An explicit undefined deletes that key rather than storing it as
    // `key: undefined` - exported JSON should only ever contain keys the
    // user actually overrode (see the store action's comment).
    updateMissionLayout(missionId, { mapScale: undefined });
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout).toEqual({ legendWidth: 200 });
    expect('mapScale' in mission.layout).toBe(false);
  });

  it('rotateMap rotates only the targeted extra map', () => {
    const { addMission, addMap, addTile } = useCampaignStore.getState();
    const missionId = addMission();
    const extraId = addMap(missionId);
    addTile(missionId, 'base-1R', 0, 0);
    addTile(missionId, 'base-1R', 1, 0, extraId);
    addTile(missionId, 'base-1R', 0, 1, extraId);
    const before = JSON.stringify(useCampaignStore.getState().campaign.missions[0].map);
    useCampaignStore.getState().rotateMap(missionId, extraId);
    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(JSON.stringify(mission.map)).toBe(before);
    expect(mission.extraMaps![0].map.tiles.map((t) => [t.gridX, t.gridY, t.rotation])).toEqual([
      [1, 1, 90],
      [0, 0, 90],
    ]);
    useCampaignStore.getState().rotateMap(missionId);
    expect(useCampaignStore.getState().campaign.missions[0].map.tiles[0].rotation).toBe(90);
  });

  it('routes layout / legend position writes to an extra map when mapId is given', () => {
    const { addMission, addMap, updateMissionLayout, setLegendPosition, resetMissionLayout } = useCampaignStore.getState();
    const missionId = addMission();
    const extraId = addMap(missionId);
    updateMissionLayout(missionId, { mapScale: 0.5 });
    updateMissionLayout(missionId, { mapScale: 0.8, legendSize: { w: 200, h: 120 } }, extraId);
    setLegendPosition(missionId, 'left', extraId);
    setLegendPosition(missionId, 'top');
    let mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout).toEqual({ mapScale: 0.5 });
    expect(mission.legendPosition).toBe('top');
    expect(mission.extraMaps![0].layout).toEqual({ mapScale: 0.8, legendSize: { w: 200, h: 120 } });
    expect(mission.extraMaps![0].legendPosition).toBe('left');
    updateMissionLayout(missionId, { mapScale: undefined }, extraId);
    expect(useCampaignStore.getState().campaign.missions[0].extraMaps![0].layout).toEqual({ legendSize: { w: 200, h: 120 } });
    // unknown id is a no-op
    updateMissionLayout(missionId, { mapScale: 0.1 }, 'nope');
    expect(useCampaignStore.getState().campaign.missions[0].layout).toEqual({ mapScale: 0.5 });
    resetMissionLayout(missionId, extraId);
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.extraMaps![0].layout).toEqual({});
    expect(mission.extraMaps![0].legendPosition).toBe('auto');
    expect(mission.layout).toEqual({ mapScale: 0.5 });
    expect(mission.legendPosition).toBe('top');
  });

  it('updateMissionLayout round-trips the nested diagramPosition object', () => {
    const { addMission, updateMissionLayout } = useCampaignStore.getState();
    const missionId = addMission();

    updateMissionLayout(missionId, { diagramPosition: { x: 120, y: 340 } });
    let mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout.diagramPosition).toEqual({ x: 120, y: 340 });

    // A follow-up drag write (updateMissionLayout is called live on every
    // pointermove) replaces the whole object rather than merging into it.
    updateMissionLayout(missionId, { diagramPosition: { x: 50, y: 60 } });
    mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout.diagramPosition).toEqual({ x: 50, y: 60 });

    updateMissionLayout(missionId, { diagramPosition: undefined });
    mission = useCampaignStore.getState().campaign.missions[0];
    expect('diagramPosition' in mission.layout).toBe(false);
  });

  it('resetMissionLayout empties layout and resets legendPosition to auto', () => {
    const { addMission, updateMissionLayout, updateMissionMeta, resetMissionLayout } = useCampaignStore.getState();
    const missionId = addMission();

    updateMissionLayout(missionId, { mapScale: 0.75, diagramPlacement: 'above' });
    updateMissionMeta(missionId, { legendPosition: 'left' });
    resetMissionLayout(missionId);

    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.layout).toEqual({});
    expect(mission.legendPosition).toBe('auto');
  });

  it('selecting a stain or artwork cancels any armed add mode', () => {
    const { addMission, addBloodStain, addArtwork, setAddMode, selectStain, selectArtwork } =
      useCampaignStore.getState();
    const missionId = addMission();
    const stainId = addBloodStain(missionId);
    const artworkId = addArtwork(missionId);

    setAddMode('stain');
    selectStain(missionId, stainId);
    expect(useCampaignStore.getState().addMode).toBeNull();

    setAddMode('artwork');
    selectArtwork(missionId, artworkId);
    expect(useCampaignStore.getState().addMode).toBeNull();
  });
});

describe('appendMissions', () => {
  it('adds missions after the existing ones and leaves the campaign meta alone', () => {
    const { addMission, updateCampaignMeta, appendMissions } = useCampaignStore.getState();
    updateCampaignMeta({ title: 'Keep me' });
    addMission();
    const before = useCampaignStore.getState().campaign.missions[0];
    const extra = [createMission({ name: 'M2 - A' }), createMission({ name: 'M3 - B' })];
    appendMissions(extra);
    const { campaign, selectedMissionId } = useCampaignStore.getState();
    expect(campaign.title).toBe('Keep me');
    expect(campaign.missions.map((m) => m.name)).toEqual([before.name, 'M2 - A', 'M3 - B']);
    expect(campaign.missions[0]).toEqual(before);
    expect(selectedMissionId).toBe(extra[0].id);
  });
});

describe('per-page stains and artwork', () => {
  it('stores the page on added stains and artwork', () => {
    const { addMission, addBloodStain, addArtwork } = useCampaignStore.getState();
    const m = addMission();
    addBloodStain(m, { page: 'text-1' });
    addBloodStain(m);
    addArtwork(m, { page: 'map' });
    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.bloodStains.map((s) => s.page)).toEqual(['text-1', undefined]);
    expect(mission.artworks[0].page).toBe('map');
  });

  it('removeMap drops that extra map stains and artwork only', () => {
    const { addMission, addMap, addBloodStain, addArtwork, removeMap } = useCampaignStore.getState();
    const m = addMission();
    const a = addMap(m);
    const b = addMap(m);
    addBloodStain(m, { page: `extra-${a}` });
    addBloodStain(m, { page: `extra-${b}` });
    addBloodStain(m);
    addArtwork(m, { page: `extra-${a}` });
    addArtwork(m, { page: `extra-${b}` });
    removeMap(m, a);
    const mission = useCampaignStore.getState().campaign.missions[0];
    expect(mission.bloodStains.map((s) => s.page)).toEqual([`extra-${b}`, undefined]);
    expect(mission.artworks.map((x) => x.page)).toEqual([`extra-${b}`]);
  });

  it('regenerateRandomBloodStains replaces only first-page stains', () => {
    const { addMission, addBloodStain, regenerateRandomBloodStains } = useCampaignStore.getState();
    const m = addMission();
    addBloodStain(m);
    addBloodStain(m, { page: 'text-1' });
    regenerateRandomBloodStains(m, [
      { type: 'X', offsetX: 5, offsetY: 5, rotation: 0, size: 40 },
      { type: 'X', offsetX: 6, offsetY: 6, rotation: 0, size: 40 },
    ]);
    const stains = useCampaignStore.getState().campaign.missions[0].bloodStains;
    expect(stains).toHaveLength(3);
    expect(stains.filter((s) => s.page === undefined)).toHaveLength(2);
    expect(stains.filter((s) => s.page === 'text-1')).toHaveLength(1);
  });

  it('updates campaign author and showAuthorOnFirstMission flag', () => {
    const { updateCampaignMeta } = useCampaignStore.getState();
    updateCampaignMeta({ author: 'Rodrigo SONNESSO', showAuthorOnFirstMission: true });
    let campaign = useCampaignStore.getState().campaign;
    expect(campaign.author).toBe('Rodrigo SONNESSO');
    expect(campaign.showAuthorOnFirstMission).toBe(true);

    updateCampaignMeta({ showAuthorOnFirstMission: false });
    campaign = useCampaignStore.getState().campaign;
    expect(campaign.showAuthorOnFirstMission).toBe(false);
  });
});
