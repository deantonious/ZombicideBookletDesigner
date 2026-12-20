import { createCampaign } from '../data/factories';
import type { Campaign } from '../data/types';
import type { CampaignMeta } from './campaignLibrary';
import { useCampaignStore } from './campaignStore';
import { flushAutosave, getPersistenceLibrary, withAutosaveSuppressed } from './persistence';

const beforeSwitchListeners = new Set<() => void>();

/**
 * Register a callback invoked immediately before switching the active campaign
 * (e.g. AppShell closes mission/map edit modals whose missionId belongs to the
 * old campaign).
 */
export function onBeforeCampaignSwitch(fn: () => void): () => void {
  beforeSwitchListeners.add(fn);
  return () => {
    beforeSwitchListeners.delete(fn);
  };
}

function notifyBeforeSwitch(): void {
  for (const fn of beforeSwitchListeners) fn();
}

async function applySwitch(next: Campaign): Promise<void> {
  notifyBeforeSwitch();
  const lib = getPersistenceLibrary();
  await lib.setActiveId(next.id);
  withAutosaveSuppressed(() => {
    useCampaignStore.getState().loadCampaign(next);
  });
}

export async function switchCampaign(id: string): Promise<boolean> {
  await flushAutosave();
  const lib = getPersistenceLibrary();
  const next = await lib.loadCampaignById(id);
  if (!next) return false;
  await applySwitch(next);
  return true;
}

export async function createAndSwitchCampaign(campaign?: Campaign): Promise<Campaign> {
  await flushAutosave();
  const next = campaign ?? createCampaign();
  const lib = getPersistenceLibrary();
  await lib.saveCampaign(next);
  await applySwitch(next);
  return next;
}

export async function importAndSwitchCampaigns(
  campaigns: Campaign[],
): Promise<{ saved: Campaign[]; metas: CampaignMeta[] }> {
  await flushAutosave();
  const lib = getPersistenceLibrary();
  const result = await lib.importCampaigns(campaigns);
  if (result.saved.length > 0) {
    await applySwitch(result.saved[0]);
  }
  return result;
}

export async function deleteCampaignFromLibrary(
  id: string,
): Promise<{ switchedTo?: Campaign }> {
  // Critical: flush any pending debounced autosave BEFORE deleting so the old
  // timer cannot write the deleted active campaign back afterward.
  await flushAutosave();
  const lib = getPersistenceLibrary();
  await lib.deleteCampaign(id);

  if (useCampaignStore.getState().campaign.id !== id) {
    return {};
  }

  const remaining = await lib.listCampaigns();
  for (const meta of remaining) {
    const next = await lib.loadCampaignById(meta.id);
    if (next) {
      await applySwitch(next);
      return { switchedTo: next };
    }
  }

  const blank = createCampaign();
  await lib.saveCampaign(blank);
  await applySwitch(blank);
  return { switchedTo: blank };
}

export async function renameCampaignInLibrary(
  id: string,
  title: string,
): Promise<CampaignMeta | null> {
  const lib = getPersistenceLibrary();
  if (useCampaignStore.getState().campaign.id === id) {
    useCampaignStore.getState().updateCampaignMeta({ title });
    await flushAutosave();
    const list = await lib.listCampaigns();
    return list.find((m) => m.id === id) ?? null;
  }
  return lib.renameCampaign(id, title);
}
