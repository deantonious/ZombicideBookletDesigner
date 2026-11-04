import type { Campaign, CampaignSettings, MaterialsGroupingMode, TileColourMode } from './types';

export const DEFAULT_CAMPAIGN_SETTINGS: CampaignSettings = {
  materialsGrouping: 'game',
  tileColourMode: 'faded',
  pageNumbers: true,
  sectorGridDivisions: 5,
};

export function clampSectorGridDivisions(n: number): number {
  return Math.min(10, Math.max(2, Math.round(n)));
}

/**
 * The one validation point for Campaign.settings (used by loadCampaign and
 * parseCampaignJson). Each field of `raw` is validated independently; a missing
 * or invalid field takes the `fallback` value (the app's last-used settings),
 * which itself falls back to the built-in defaults if malformed.
 */
export function normalizeCampaignSettings(
  raw: unknown,
  fallback: Partial<CampaignSettings> = DEFAULT_CAMPAIGN_SETTINGS,
): CampaignSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CAMPAIGN_SETTINGS;
  const pickGrouping = (v: unknown): MaterialsGroupingMode | undefined => (v === 'game' || v === 'expansion' ? v : undefined);
  const pickColour = (v: unknown): TileColourMode | undefined => (v === 'faded' || v === 'vivid' ? v : undefined);
  const pickBool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
  const pickDivs = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? clampSectorGridDivisions(v) : undefined;
  return {
    materialsGrouping: pickGrouping(r.materialsGrouping) ?? pickGrouping(fallback.materialsGrouping) ?? d.materialsGrouping,
    tileColourMode: pickColour(r.tileColourMode) ?? pickColour(fallback.tileColourMode) ?? d.tileColourMode,
    pageNumbers: pickBool(r.pageNumbers) ?? pickBool(fallback.pageNumbers) ?? d.pageNumbers,
    sectorGridDivisions: pickDivs(r.sectorGridDivisions) ?? pickDivs(fallback.sectorGridDivisions) ?? d.sectorGridDivisions,
  };
}

/** Returns the campaign with `settings` normalized (missing parts filled from `fallback`). */
export function withCampaignSettings<T extends Pick<Campaign, 'settings'>>(
  campaign: T,
  fallback?: Partial<CampaignSettings>,
): T {
  return { ...campaign, settings: normalizeCampaignSettings(campaign.settings, fallback) };
}
