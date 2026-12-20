import type { Campaign } from '../data/types';
import { translate } from '../i18n/LocaleContext';
import { defaultCampaignLibrary, type CampaignLibrary } from './campaignLibrary';
import { useCampaignStore } from './campaignStore';
import { useDialogStore } from './dialogStore';

const AUTOSAVE_DEBOUNCE_MS = 500;

let activeLibrary: CampaignLibrary = defaultCampaignLibrary;
let persistRequested = false;
let autosaveUnsubscribe: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let pendingCampaign: Campaign | null = null;
let inFlightSave: Promise<void> = Promise.resolve();
let suppressAutosave = false;
let quotaAlertShown = false;
let prevCampaign: Campaign | null = null;

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function handleSaveError(err: unknown): void {
  console.error('Failed to autosave campaign to IndexedDB', err);
  if (isQuotaError(err) && !quotaAlertShown) {
    quotaAlertShown = true;
    void useDialogStore.getState().alert({
      title: translate('campaignLibrary.quotaTitle'),
      message: translate('campaignLibrary.quotaMessage'),
    });
  }
}

function requestPersistentStorageOnce(): void {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // storage.persist may throw in restricted contexts
  }
}

export function getPersistenceLibrary(): CampaignLibrary {
  return activeLibrary;
}

export function configurePersistenceLibrary(lib: CampaignLibrary): void {
  activeLibrary = lib;
}

export function resetPersistenceStateForTests(): void {
  stopAutosave();
  activeLibrary = defaultCampaignLibrary;
  persistRequested = false;
  inFlightSave = Promise.resolve();
  suppressAutosave = false;
  quotaAlertShown = false;
  prevCampaign = null;
}

export async function loadPersistedCampaign(): Promise<Campaign | null> {
  requestPersistentStorageOnce();
  try {
    return await activeLibrary.migrateLegacyCampaign();
  } catch (err) {
    console.error('Failed to load campaign from IndexedDB', err);
    return null;
  }
}

function runPendingSave(): Promise<void> {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const toSave = pendingCampaign;
  pendingCampaign = null;
  if (!toSave) return inFlightSave;

  const lib = activeLibrary;
  inFlightSave = inFlightSave
    .then(async () => {
      await lib.saveCampaign(toSave);
    })
    .catch((err) => {
      handleSaveError(err);
    });
  return inFlightSave;
}

/**
 * Starts debounced autosave. Must be called only after the initial load has
 * already been applied to the store, otherwise the default empty campaign
 * would briefly overwrite a previously saved one.
 */
export function startAutosave(debounceMs = AUTOSAVE_DEBOUNCE_MS): void {
  if (autosaveUnsubscribe) return;

  prevCampaign = useCampaignStore.getState().campaign;

  autosaveUnsubscribe = useCampaignStore.subscribe((state) => {
    if (suppressAutosave || state.campaign === prevCampaign) {
      prevCampaign = state.campaign;
      return;
    }
    prevCampaign = state.campaign;
    pendingCampaign = state.campaign;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void runPendingSave();
    }, debounceMs);
  });
}

/**
 * Immediately runs any pending debounced autosave and waits for all in-flight
 * saves to finish. Always await this before switching or deleting a campaign.
 */
export async function flushAutosave(): Promise<void> {
  await runPendingSave();
  // Drain any edit that queued while the previous save was in flight.
  while (pendingCampaign !== null || timer !== null) {
    await runPendingSave();
  }
}

/**
 * Runs a state update (such as loading an existing campaign on switch) without
 * queueing an autosave or bumping its updatedAt timestamp.
 */
export function withAutosaveSuppressed<T>(fn: () => T): T {
  const prev = suppressAutosave;
  suppressAutosave = true;
  try {
    return fn();
  } finally {
    suppressAutosave = prev;
    prevCampaign = useCampaignStore.getState().campaign;
  }
}

export function stopAutosave(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  pendingCampaign = null;
  autosaveUnsubscribe?.();
  autosaveUnsubscribe = null;
  prevCampaign = null;
}
