import type { ImageRef, StudioCard } from './types';

const IDB_PREFIX = 'idb:';

/** Collects all unique `idb:` image IDs referenced by the given cards (cycle-free helper). */
export function collectCardImageIds(cards: StudioCard[]): string[] {
  const ids = new Set<string>();
  const add = (ref?: ImageRef) => {
    if (ref?.imageId && ref.imageId.startsWith(IDB_PREFIX)) ids.add(ref.imageId);
  };
  for (const card of cards) {
    if (card.type === 'character') {
      add(card.portrait);
      add(card.back.portrait);
      add(card.back.customImage);
    } else if (card.type === 'item' || card.type === 'spawn') {
      add(card.art);
      if (typeof card.back === 'object') add(card.back.customImage);
    } else if (card.type === 'note') {
      add(card.frontBg);
    }
    // Objective cards use `tile:` refs only, never `idb:` blobs.
  }
  return Array.from(ids);
}
