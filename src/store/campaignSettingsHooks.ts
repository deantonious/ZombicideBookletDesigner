import { useCampaignStore } from './campaignStore';
import { normalizeCampaignSettings } from '../data/campaignSettings';
import { useAppSettingsStore } from './appSettingsStore';
import type { CampaignSettings } from '../data/types';

/** One App Setting of the loaded campaign (falls back to last-used values if the campaign somehow lacks it). */
export function useCampaignSetting<K extends keyof CampaignSettings>(key: K): CampaignSettings[K] {
  const fromCampaign = useCampaignStore((s) => s.campaign.settings?.[key]);
  const lastUsed = useAppSettingsStore((s) => s[key]);
  return normalizeCampaignSettings({ [key]: fromCampaign }, { [key]: lastUsed } as Partial<CampaignSettings>)[key];
}
