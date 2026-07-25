import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { Campaign } from '../data/types';
import { useCampaignStore } from './campaignStore';

const STORAGE_KEY = 'zombicide-campaign';
const AUTOSAVE_DEBOUNCE_MS = 500;

export async function loadPersistedCampaign(): Promise<Campaign | null> {
  try {
    const stored = await idbGet<Campaign>(STORAGE_KEY);
    return stored ?? null;
  } catch (err) {
    console.error('Failed to load campaign from IndexedDB', err);
    return null;
  }
}

let autosaveUnsubscribe: (() => void) | null = null;

/**
 * Starts debounced autosave. Must be called only after any initial load has
 * already been applied to the store, otherwise the default empty campaign
 * would briefly overwrite a previously saved one.
 */
export function startAutosave(): void {
  if (autosaveUnsubscribe) return;

  let timer: ReturnType<typeof setTimeout> | null = null;

  autosaveUnsubscribe = useCampaignStore.subscribe((state) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      idbSet(STORAGE_KEY, state.campaign).catch((err) => {
        console.error('Failed to autosave campaign to IndexedDB', err);
      });
    }, AUTOSAVE_DEBOUNCE_MS);
  });
}

export function stopAutosave(): void {
  autosaveUnsubscribe?.();
  autosaveUnsubscribe = null;
}
