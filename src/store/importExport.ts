import { CAMPAIGN_SCHEMA_VERSION, type Campaign } from '../data/types';
import { repairCampaignText } from '../data/textRepair';
import { withCampaignSettings } from '../data/campaignSettings';
import { lastUsedSettings } from './appSettingsStore';
import { migrateRibbonSide } from '../components/booklet/ribbonSide';

export class CampaignImportError extends Error {}

export interface CampaignLibraryExportEnvelope {
  kind: 'zc-campaign-library';
  version: 1;
  campaigns: Campaign[];
}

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

/**
 * Parses either a single campaign JSON object or a campaign library backup
 * envelope (`{ kind: 'zc-campaign-library', version: 1, campaigns: Campaign[] }`).
 */
export function parseCampaignImportJson(raw: unknown): Campaign[] {
  if (!raw || typeof raw !== 'object') {
    throw new CampaignImportError('File does not contain a valid campaign object.');
  }

  const obj = raw as { kind?: unknown; version?: unknown; campaigns?: unknown };
  if (obj.kind === 'zc-campaign-library') {
    if (obj.version !== 1) {
      throw new CampaignImportError(
        `Unsupported campaign library version (${String(obj.version)}). Expected 1.`,
      );
    }
    if (!Array.isArray(obj.campaigns)) {
      throw new CampaignImportError('Campaign library file is missing its campaigns list.');
    }
    return obj.campaigns.map((entry) => parseCampaignJson(entry));
  }

  return [parseCampaignJson(raw)];
}

export function serializeCampaign(campaign: Campaign): string {
  return JSON.stringify(campaign, null, 2);
}

export function serializeCampaignLibrary(campaigns: Campaign[]): string {
  const envelope: CampaignLibraryExportEnvelope = {
    kind: 'zc-campaign-library',
    version: 1,
    campaigns,
  };
  return JSON.stringify(envelope, null, 2);
}

function triggerJsonDownload(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCampaignJson(campaign: Campaign): void {
  const filename = `${(campaign.title || 'campaign').trim().replace(/[^a-z0-9\-_]+/gi, '_')}.json`;
  triggerJsonDownload(serializeCampaign(campaign), filename);
}

export function downloadCampaignLibraryJson(
  campaigns: Campaign[],
  filename = 'zombicide-campaigns-backup.json',
): void {
  triggerJsonDownload(serializeCampaignLibrary(campaigns), filename);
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

export async function readCampaignsFromFile(file: File): Promise<Campaign[]> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CampaignImportError('File is not valid JSON.');
  }
  return parseCampaignImportJson(raw);
}

export async function readCampaignsFromFiles(files: FileList | File[]): Promise<Campaign[]> {
  const list = Array.from(files);
  const out: Campaign[] = [];
  for (const file of list) {
    const parsed = await readCampaignsFromFile(file);
    out.push(...parsed);
  }
  return out;
}
