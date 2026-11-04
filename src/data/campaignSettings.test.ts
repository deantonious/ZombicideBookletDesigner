import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CAMPAIGN_SETTINGS, normalizeCampaignSettings } from './campaignSettings';
import { createCampaign } from './factories';
import { createExampleCampaign } from './exampleCampaign';
import { parseCampaignJson, serializeCampaign } from '../store/importExport';
import { useAppSettingsStore } from '../store/appSettingsStore';
import { useCampaignStore } from '../store/campaignStore';
import { resolveRibbonSide } from '../components/booklet/ribbonSide';

const LAST_USED = { materialsGrouping: 'expansion', tileColourMode: 'vivid', pageNumbers: false, sectorGridDivisions: 7 } as const;

describe('normalizeCampaignSettings', () => {
  it('fills missing settings from the fallback', () => {
    expect(normalizeCampaignSettings(undefined, LAST_USED)).toEqual(LAST_USED);
    expect(normalizeCampaignSettings({ pageNumbers: true }, LAST_USED)).toEqual({ ...LAST_USED, pageNumbers: true });
  });
  it('replaces invalid values and clamps the grid', () => {
    const s = normalizeCampaignSettings({ materialsGrouping: 'x', tileColourMode: 3, pageNumbers: 'yes', sectorGridDivisions: 99 });
    expect(s).toEqual({ ...DEFAULT_CAMPAIGN_SETTINGS, sectorGridDivisions: 10 });
    expect(normalizeCampaignSettings({ sectorGridDivisions: 0 }).sectorGridDivisions).toBe(2);
    expect(normalizeCampaignSettings({ sectorGridDivisions: NaN }, LAST_USED).sectorGridDivisions).toBe(7);
  });
});

describe('campaign defaults', () => {
  it('new and example campaigns use the fixed defaults', () => {
    for (const c of [createCampaign(), createExampleCampaign()]) {
      expect(c.ribbonSide).toBe('alternate');
      expect(c.settings).toEqual({ pageNumbers: true, tileColourMode: 'faded', materialsGrouping: 'game', sectorGridDivisions: 5 });
    }
  });
  it('legacy ribbon resolution is unchanged', () => {
    expect(resolveRibbonSide({})).toBe('right');
  });
});

describe('load / import', () => {
  beforeEach(() => useAppSettingsStore.getState().applySettings(LAST_USED));

  it('legacy campaign without settings adopts last-used values (import + load)', () => {
    const legacy = { ...createCampaign(), settings: undefined };
    expect(parseCampaignJson(JSON.parse(JSON.stringify(legacy))).settings).toEqual(LAST_USED);
    useCampaignStore.getState().loadCampaign(legacy);
    expect(useCampaignStore.getState().campaign.settings).toEqual(LAST_USED);
  });
  it('present settings win, round-trip and update the last-used mirror', () => {
    const c = createCampaign();
    c.settings = { materialsGrouping: 'game', tileColourMode: 'faded', pageNumbers: true, sectorGridDivisions: 3 };
    const back = parseCampaignJson(JSON.parse(serializeCampaign(c)));
    expect(back.settings).toEqual(c.settings);
    useCampaignStore.getState().loadCampaign(back);
    expect(useAppSettingsStore.getState().sectorGridDivisions).toBe(3);
    expect(useAppSettingsStore.getState().tileColourMode).toBe('faded');
  });
  it('resetCampaign ignores last-used values; updateCampaignSettings edits campaign + mirror', () => {
    useCampaignStore.getState().resetCampaign();
    expect(useCampaignStore.getState().campaign.settings?.tileColourMode).toBe('faded');
    useCampaignStore.getState().updateCampaignSettings({ tileColourMode: 'vivid', sectorGridDivisions: 50 });
    expect(useCampaignStore.getState().campaign.settings).toMatchObject({ tileColourMode: 'vivid', sectorGridDivisions: 10 });
    expect(useAppSettingsStore.getState().tileColourMode).toBe('vivid');
  });
});
