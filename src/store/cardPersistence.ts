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
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingWrite: Promise<void> | null = null;

function writeCardsNow(cards: StudioCard[]): Promise<void> {
  const write = idbSet(STORAGE_KEY, cards)
    .catch((err) => {
      console.error('Failed to autosave card library to IndexedDB', err);
    })
    .finally(() => {
      if (pendingWrite === write) pendingWrite = null;
    });
  pendingWrite = write;
  return write;
}

/**
 * Starts debounced autosave for the global card library.
 * Must only be called after loadPersistedCards() has hydrated the store.
 */
export function startCardAutosave(): void {
  if (autosaveUnsubscribe) return;

  autosaveUnsubscribe = useCardLibraryStore.subscribe((state) => {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null;
      writeCardsNow(state.cards);
    }, AUTOSAVE_DEBOUNCE_MS);
  });
}

/** Immediately writes any pending debounced card-library edit and awaits in-flight saves. */
export async function flushCardAutosave(): Promise<void> {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    await writeCardsNow(useCardLibraryStore.getState().cards);
    return;
  }
  if (pendingWrite) {
    await pendingWrite;
  }
}

export function stopCardAutosave(): void {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  autosaveUnsubscribe?.();
  autosaveUnsubscribe = null;
}
