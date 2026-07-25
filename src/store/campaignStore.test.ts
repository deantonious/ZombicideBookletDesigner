import { beforeEach, describe, expect, it } from 'vitest';
import { useCampaignStore } from './campaignStore';
import { createCampaign } from '../data/factories';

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

  it('reorders missions', () => {
    const { addMission, reorderMission } = useCampaignStore.getState();
    const a = addMission();
    const b = addMission();
    const c = addMission();
    reorderMission(a, 1);
    const order = useCampaignStore.getState().campaign.missions.map((m) => m.id);
    expect(order).toEqual([b, a, c]);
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
});
