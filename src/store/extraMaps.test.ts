import { beforeEach, describe, expect, it } from 'vitest';
import { useCampaignStore } from './campaignStore';
import { createCampaign } from '../data/factories';
import { mapById, missionExtraMaps, missionMaps, cloneExtraMaps } from '../data/extraMaps';
import { parseCampaignJson, serializeCampaign } from './importExport';

beforeEach(() => {
  useCampaignStore.setState({ campaign: createCampaign(), selectedMissionId: null });
});

function setup() {
  const s = useCampaignStore.getState();
  const missionId = s.addMission();
  return { missionId, get: () => useCampaignStore.getState().campaign.missions[0] };
}

describe('extra map store actions', () => {
  it('a fresh mission has no extra maps', () => {
    const { get } = setup();
    expect(get().extraMaps).toBeUndefined();
    expect(missionExtraMaps(get())).toEqual([]);
    expect(missionMaps(get())).toHaveLength(1);
  });

  it('adds, renames, reorders and removes maps', () => {
    const { missionId, get } = setup();
    const st = useCampaignStore.getState();
    const a = st.addMap(missionId, 'Upper floor');
    const b = st.addMap(missionId, 'Roof');
    expect(a).not.toBe('');
    expect(missionExtraMaps(get()).map((f) => f.label)).toEqual(['Upper floor', 'Roof']);
    expect(missionExtraMaps(get())[0].map).toEqual({ tiles: [], tokens: [] });

    st.renameMap(missionId, a, 'Attic');
    st.renameMap(missionId, null, 'Lobby');
    expect(get().mapLabel).toBe('Lobby');
    st.reorderMap(missionId, b, -1);
    expect(missionExtraMaps(get()).map((f) => f.label)).toEqual(['Roof', 'Attic']);
    st.reorderMap(missionId, b, -1); // already first: no-op
    expect(missionExtraMaps(get()).map((f) => f.id)).toEqual([b, a]);

    st.removeMap(missionId, b);
    expect(missionExtraMaps(get()).map((f) => f.id)).toEqual([a]);
    st.removeMap(missionId, a);
    // Back to a plain single-map mission: no leftover keys.
    expect(get().extraMaps).toBeUndefined();
    expect(get().mapLabel).toBeUndefined();
  });

  it('addMap on an unknown mission returns an empty id', () => {
    expect(useCampaignStore.getState().addMap('nope')).toBe('');
  });

  it('edits only the targeted extra map', () => {
    const { missionId, get } = setup();
    const st = useCampaignStore.getState();
    const f = st.addMap(missionId, 'Upper');
    const tileId = st.addTile(missionId, 'Tile A', 1, 2, f);
    const mainTile = st.addTile(missionId, 'Tile B', 0, 0);
    const tokenId = st.addToken(missionId, 'Trapdoor', 10, 20, f);
    st.addToken(missionId, 'Trapdoor', 5, 5);
    expect(get().map.tiles.map((t) => t.id)).toEqual([mainTile]);
    expect(get().map.tokens).toHaveLength(1);
    const extraMap = mapById(get(), f)!;
    expect(extraMap.tiles.map((t) => t.id)).toEqual([tileId]);

    st.updateTilePosition(missionId, tileId, 3, 4, 90, undefined, f);
    st.updateTokenTransform(missionId, tokenId, { x: 99 }, f);
    const after = mapById(get(), f)!;
    expect(after.tiles[0]).toMatchObject({ gridX: 3, gridY: 4, rotation: 90 });
    expect(after.tokens[0].x).toBe(99);
    expect(get().map.tiles[0]).toMatchObject({ gridX: 0, gridY: 0 });

    const sectorId = st.addSector(missionId, 'Sector', f);
    st.paintSectorCell(missionId, sectorId, { x: 0, y: 0, w: 10, h: 10 }, 'add', f);
    expect(mapById(get(), f)!.sectors?.[0].rects.length).toBeGreaterThan(0);
    expect(get().map.sectors).toBeUndefined();

    st.removeToken(missionId, tokenId, f);
    st.removeTile(missionId, tileId, f);
    expect(mapById(get(), f)!.tiles).toHaveLength(0);
    expect(get().map.tiles).toHaveLength(1);

    st.clearMap(missionId, f);
    expect(get().map.tiles).toHaveLength(1);
  });

  it('setExtraMap replaces an extra map (and the main map with null)', () => {
    const { missionId, get } = setup();
    const st = useCampaignStore.getState();
    const f = st.addMap(missionId, 'Upper');
    const tile = { id: 't1', tileName: 'X', gridX: 0, gridY: 0, rotation: 0 as const };
    st.setExtraMap(missionId, f, { tiles: [tile], tokens: [] });
    st.setExtraMap(missionId, null, { tiles: [{ ...tile, id: 't2' }], tokens: [] });
    expect(mapById(get(), f)!.tiles[0].id).toBe('t1');
    expect(get().map.tiles[0].id).toBe('t2');
  });

  it('cloneExtraMaps deep-copies with new ids', () => {
    const { missionId, get } = setup();
    const st = useCampaignStore.getState();
    st.addMap(missionId, 'Upper');
    let n = 0;
    const copy = cloneExtraMaps(get().extraMaps, () => `new${n++}`)!;
    expect(copy[0].id).toBe('new0');
    expect(copy[0].map).toEqual(get().extraMaps![0].map);
    expect(copy[0].map).not.toBe(get().extraMaps![0].map);
    expect(cloneExtraMaps(undefined, () => 'x')).toBeUndefined();
  });
});

describe('extra map import/export', () => {
  it('round-trips extraMaps and mapLabel', () => {
    const { missionId } = setup();
    const st = useCampaignStore.getState();
    const f = st.addMap(missionId, 'Basement');
    st.addToken(missionId, 'Trapdoor', 1, 2, f);
    st.renameMap(missionId, null, 'Street');
    const json = serializeCampaign(useCampaignStore.getState().campaign);
    const back = parseCampaignJson(JSON.parse(json));
    expect(back.missions[0].mapLabel).toBe('Street');
    expect(back.missions[0].extraMaps).toEqual(useCampaignStore.getState().campaign.missions[0].extraMaps);
  });

  it('a mission without extra maps exports without the keys and an old JSON loads unchanged', () => {
    setup();
    const json = serializeCampaign(useCampaignStore.getState().campaign);
    expect(json).not.toContain('extraMaps');
    expect(json).not.toContain('mapLabel');
    const back = parseCampaignJson(JSON.parse(json));
    expect(back.missions[0].extraMaps).toBeUndefined();
    expect(missionExtraMaps(back.missions[0])).toEqual([]);
    // Corrupt value is tolerated as "no extra maps".
    const weird = JSON.parse(json);
    weird.missions[0].extraMaps = 'oops';
    expect(missionExtraMaps(parseCampaignJson(weird).missions[0])).toEqual([]);
  });
});

describe('legacy and drag reordering', () => {
  it('moveMap puts an extra at an index among the extras (clamped), unknown id is a no-op', () => {
    const { missionId, get } = setup();
    const st = useCampaignStore.getState();
    const a = st.addMap(missionId);
    const b = st.addMap(missionId);
    const c = st.addMap(missionId);
    st.moveMap(missionId, c, 0);
    expect(missionExtraMaps(get()).map((f) => f.id)).toEqual([c, a, b]);
    st.moveMap(missionId, c, 99);
    expect(missionExtraMaps(get()).map((f) => f.id)).toEqual([a, b, c]);
    st.moveMap(missionId, 'nope', 0);
    expect(missionExtraMaps(get()).map((f) => f.id)).toEqual([a, b, c]);
  });

  it('a map added without a label has a blank label (the UI shows "Map N")', () => {
    const { missionId, get } = setup();
    useCampaignStore.getState().addMap(missionId);
    expect(missionExtraMaps(get())[0].label).toBe('');
  });

  it('an old save with kind: floor / map on its extra maps loads and keeps working', () => {
    const { missionId } = setup();
    const st = useCampaignStore.getState();
    const f = st.addMap(missionId, 'Upper floor');
    const json = JSON.parse(serializeCampaign(useCampaignStore.getState().campaign));
    json.missions[0].extraMaps[0].kind = 'floor';
    json.missions[0].extraMaps.push({ id: 'legacy2', label: 'Map 3', kind: 'map', map: { tiles: [], tokens: [] } });
    st.loadCampaign(parseCampaignJson(json));
    const m = useCampaignStore.getState().campaign.missions[0];
    expect(missionExtraMaps(m).map((e) => e.label)).toEqual(['Upper floor', 'Map 3']);
    st.addTile(m.id, 'Tile A', 0, 0, f);
    st.renameMap(m.id, 'legacy2', 'Roof');
    st.moveMap(m.id, 'legacy2', 0);
    const after = useCampaignStore.getState().campaign.missions[0];
    expect(missionExtraMaps(after).map((e) => e.label)).toEqual(['Roof', 'Upper floor']);
    expect(mapById(after, f)!.tiles).toHaveLength(1);
    // Copies drop the legacy field.
    expect(cloneExtraMaps(json.missions[0].extraMaps, () => 'x')!.every((e) => !('kind' in e))).toBe(true);
  });
});
