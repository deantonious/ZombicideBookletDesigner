import { CAMPAIGN_SCHEMA_VERSION, type Campaign } from '../data/types';
import { repairCampaignText } from '../data/textRepair';
import { withCampaignSettings } from '../data/campaignSettings';
import { lastUsedSettings } from './appSettingsStore';
import { migrateRibbonSide } from '../components/booklet/ribbonSide';

export class CampaignImportError extends Error {}

/**
 * Validates and normalizes a parsed JSON value into a Campaign.
 * Centralizing this makes it the one place to extend when schemaVersion
 * changes in the future (add a migration branch per version).
 */
export function parseCampaignJson(raw: unknown): Campaign {
  if (!raw || typeof raw !== 'object') {
    throw new CampaignImportError('File does not contain a valid campaign object.');
  }

  const candidate = raw as Partial<Campaign>;

  if (candidate.schemaVersion !== CAMPAIGN_SCHEMA_VERSION) {
    throw new CampaignImportError(
      `Unsupported campaign file version (${String(candidate.schemaVersion)}). Expected ${CAMPAIGN_SCHEMA_VERSION}.`,
    );
  }

  if (!Array.isArray(candidate.missions)) {
    throw new CampaignImportError('Campaign file is missing its missions list.');
  }

  // Legacy ribbonAlternate boolean -> ribbonSide (see ribbonSide.ts).
  // Missing/invalid settings -> last-used values; present ones win (data-model.md).
  return withCampaignSettings(repairCampaignText(migrateRibbonSide(candidate as Campaign)), lastUsedSettings());
}

export function serializeCampaign(campaign: Campaign): string {
  return JSON.stringify(campaign, null, 2);
}

export function downloadCampaignJson(campaign: Campaign): void {
  const json = serializeCampaign(campaign);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const filename = `${(campaign.title || 'campaign').trim().replace(/[^a-z0-9\-_]+/gi, '_')}.json`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function readCampaignFromFile(file: File): Promise<Campaign> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CampaignImportError('File is not valid JSON.');
  }
  return parseCampaignJson(raw);
}
