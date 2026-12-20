import { get as idbGet, set as idbSet } from 'idb-keyval';
import { normalizeStoredCards } from '../data/cards/importExport';
import type { StudioCard } from '../data/cards/types';
import { useCardLibraryStore } from './cardLibraryStore';

const STORAGE_KEY = 'zombicide-card-library';
const AUTOSAVE_DEBOUNCE_MS = 500;

export async function loadPersistedCards(): Promise<StudioCard[]> {
  try {
    const stored = await idbGet<unknown>(STORAGE_KEY);
    return normalizeStoredCards(stored);
  } catch (err) {
    console.error('Failed to load card library from IndexedDB', err);
    return [];
  }
}

let autosaveUnsubscribe: (() => void) | null = null;

/**
 * Starts debounced autosave for the global card library.
 * Must only be called after loadPersistedCards() has hydrated the store.
 */
export function startCardAutosave(): void {
  if (autosaveUnsubscribe) return;
  let timer: ReturnType<typeof setTimeout> | null = null;

  autosaveUnsubscribe = useCardLibraryStore.subscribe((state) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      idbSet(STORAGE_KEY, state.cards).catch((err) => {
        console.error('Failed to autosave card library to IndexedDB', err);
      });
    }, AUTOSAVE_DEBOUNCE_MS);
  });
}

export function stopCardAutosave(): void {
  autosaveUnsubscribe?.();
  autosaveUnsubscribe = null;
}
