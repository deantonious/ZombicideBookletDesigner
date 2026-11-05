import { nanoid } from 'nanoid';
import { assetUrl } from './assetManifest';
import exampleJson from './exampleCampaign.json';
import type { Campaign } from './types';

/**
 * The built-in example campaign: a hand-tuned export of the app itself
 * (`exampleCampaign.json`, replaced wholesale whenever the example is
 * updated - see docs/architecture/example-campaign.md). Every call returns a
 * fresh deep copy with all ids regenerated.
 */
export function createExampleCampaign(): Campaign {
  // Serialising makes the copy deep, and lets one string replace remap every
  // reference to an id at once (e.g. decoration `page: 'extra-<ExtraMap.id>'`).
  let text = JSON.stringify(exampleJson);
  const oldIds = new Set<string>();
  (function collect(value: unknown): void {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (key === 'id' && typeof v === 'string') oldIds.add(v);
        else collect(v);
      }
    }
  })(exampleJson);
  for (const oldId of oldIds) text = text.split(oldId).join(nanoid());

  const campaign = JSON.parse(text) as unknown as Campaign;

  // The export stores root-absolute public/ paths, which 404 under a subpath
  // deployment (asset-urls.md): route them through assetUrl().
  const fix = (p: string): string => (p.startsWith('/') ? assetUrl(p) : p);
  if (campaign.coverPage?.illustrationDataUrl) {
    campaign.coverPage.illustrationDataUrl = fix(campaign.coverPage.illustrationDataUrl);
  }
  for (const mission of campaign.missions) {
    for (const art of mission.artworks ?? []) art.source = fix(art.source);
  }
  return campaign;
}
