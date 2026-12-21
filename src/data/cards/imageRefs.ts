import { emptyImageRef, type ImageRef, type StudioCard } from './types';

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

/** Clears every slot on `card` that references `imageId`, leaving unrelated slots intact. */
export function clearCardImageId(card: StudioCard, imageId: string): StudioCard {
  if (!imageId) return card;

  if (card.type === 'character') {
    const clearPortrait = card.portrait.imageId === imageId;
    const clearBackPortrait = card.back.portrait?.imageId === imageId;
    const clearCustomBack = card.back.customImage?.imageId === imageId;
    if (!clearPortrait && !clearBackPortrait && !clearCustomBack) return card;
    const nextBack = { ...card.back };
    if (clearBackPortrait) nextBack.portrait = emptyImageRef('');
    if (clearCustomBack) delete nextBack.customImage;
    return {
      ...card,
      ...(clearPortrait ? { portrait: emptyImageRef('') } : {}),
      back: nextBack,
    };
  }

  if (card.type === 'item' || card.type === 'spawn') {
    const clearArt = card.art.imageId === imageId;
    const clearBack = typeof card.back === 'object' && card.back.customImage.imageId === imageId;
    if (!clearArt && !clearBack) return card;
    return {
      ...card,
      ...(clearArt ? { art: emptyImageRef('') } : {}),
      ...(clearBack ? { back: 'default' as const } : {}),
    };
  }

  if (card.type === 'note') {
    if (card.frontBg?.imageId !== imageId) return card;
    const next = { ...card };
    delete next.frontBg;
    return next;
  }

  // Objective cards use `tile:` refs only.
  return card;
}
