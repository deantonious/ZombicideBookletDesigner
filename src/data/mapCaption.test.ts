import { describe, expect, it } from 'vitest';
import { createExampleCampaign } from './exampleCampaign';
import { mapCaptionVisible, missionMaps } from './extraMaps';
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
