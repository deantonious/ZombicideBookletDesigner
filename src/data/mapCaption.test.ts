import { describe, expect, it } from 'vitest';
import { createExampleCampaign } from './exampleCampaign';
import { mapCaptionVisible, mapDiagramEnabled, mapLegendEnabled, missionMaps } from './extraMaps';
import { useCampaignStore } from '../store/campaignStore';
import type { ExtraMap, Mission } from './types';

const extra = (over: Partial<ExtraMap> = {}): ExtraMap =>
  ({ id: 'x1', label: 'X', map: { tiles: [], tokens: [], sectors: [] }, ...over }) as ExtraMap;

describe('mapCaptionVisible', () => {
  it('main map: auto = only with extra maps', () => {
    expect(mapCaptionVisible({})).toBe(false);
    expect(mapCaptionVisible({ extraMaps: [extra()] })).toBe(true);
    expect(mapCaptionVisible({ extraMaps: [extra()] }, null)).toBe(true);
  });
  it('main map: explicit true/false override auto', () => {
    expect(mapCaptionVisible({ mapLabelVisible: true })).toBe(true);
    expect(mapCaptionVisible({ mapLabelVisible: false, extraMaps: [extra()] })).toBe(false);
  });
  it('extra map: auto = shown, false hides, unknown id hidden', () => {
    expect(mapCaptionVisible({ extraMaps: [extra()] }, 'x1')).toBe(true);
    expect(mapCaptionVisible({ extraMaps: [extra({ labelVisible: true })] }, 'x1')).toBe(true);
    expect(mapCaptionVisible({ extraMaps: [extra({ labelVisible: false })] }, 'x1')).toBe(false);
    expect(mapCaptionVisible({ extraMaps: [extra()] }, 'nope')).toBe(false);
  });
});

describe('setMapLabelVisible', () => {
  it('sets the flag on the main and on an extra map', () => {
    const mission = { id: useCampaignStore.getState().addMission() } as Mission;
    const id = useCampaignStore.getState().addMap(mission.id, 'Two');
    useCampaignStore.getState().setMapLabelVisible(mission.id, null, true);
    useCampaignStore.getState().setMapLabelVisible(mission.id, id, false);
    const m = useCampaignStore.getState().campaign.missions.find((x) => x.id === mission.id)!;
    expect(m.mapLabelVisible).toBe(true);
    expect(m.extraMaps!.find((e) => e.id === id)!.labelVisible).toBe(false);
    expect(mapCaptionVisible(m, id)).toBe(false);
  });
});

describe('example campaign map names', () => {
  it('every map has a name and a visible caption', () => {
    const campaign = createExampleCampaign();
    for (const mission of campaign.missions) {
      for (const ref of missionMaps(mission)) {
        expect(ref.label.trim(), `${mission.name} label`).not.toBe('');
        expect(mapCaptionVisible(mission, ref.id), `${mission.name}/${ref.label}`).toBe(true);
      }
    }
  });
});

describe('mapLegendEnabled / setLegendEnabled', () => {
  it('main and extra maps are independent, default shown', () => {
    expect(mapLegendEnabled({})).toBe(true);
    expect(mapLegendEnabled({ legendEnabled: false })).toBe(false);
    expect(mapLegendEnabled({ extraMaps: [extra()] }, 'x1')).toBe(true);
    expect(mapLegendEnabled({ legendEnabled: false, extraMaps: [extra()] }, 'x1')).toBe(true);
    expect(mapLegendEnabled({ legendEnabled: true, extraMaps: [extra({ legendEnabled: false })] }, 'x1')).toBe(false);
    expect(mapLegendEnabled({ legendEnabled: true, extraMaps: [extra({ legendEnabled: false })] })).toBe(true);
    expect(mapLegendEnabled({ extraMaps: [extra()] }, 'nope')).toBe(true);
  });
  it('turning an extra off leaves the main and other extras alone', () => {
    const s = useCampaignStore.getState();
    const mid = s.addMission();
    const a = s.addMap(mid, 'A');
    const b = s.addMap(mid, 'B');
    useCampaignStore.getState().setLegendEnabled(mid, a, false);
    useCampaignStore.getState().setLegendEnabled(mid, 'nope', false);
    const m = useCampaignStore.getState().campaign.missions.find((x) => x.id === mid)!;
    expect(mapLegendEnabled(m, a)).toBe(false);
    expect(mapLegendEnabled(m, b)).toBe(true);
    expect(mapLegendEnabled(m)).toBe(true);
    useCampaignStore.getState().setLegendEnabled(mid, null, false);
    const m2 = useCampaignStore.getState().campaign.missions.find((x) => x.id === mid)!;
    expect(mapLegendEnabled(m2)).toBe(false);
    expect(mapLegendEnabled(m2, b)).toBe(true);
  });
});

describe('mapDiagramEnabled / setDiagramEnabled', () => {
  it('is per map, default shown', () => {
    expect(mapDiagramEnabled({})).toBe(true);
    expect(mapDiagramEnabled({ diagramEnabled: false, extraMaps: [extra()] }, 'x1')).toBe(true);
    expect(mapDiagramEnabled({ extraMaps: [extra({ diagramEnabled: false })] }, 'x1')).toBe(false);
    const s = useCampaignStore.getState();
    const mid = s.addMission();
    const a = s.addMap(mid, 'A');
    useCampaignStore.getState().setDiagramEnabled(mid, a, false);
    const m = useCampaignStore.getState().campaign.missions.find((x) => x.id === mid)!;
    expect(mapDiagramEnabled(m, a)).toBe(false);
    expect(mapDiagramEnabled(m)).toBe(true);
  });
});
