import { describe, expect, it } from 'vitest';
import { clearCardImageId, collectCardImageIds } from './imageRefs';
import {
  createCharacterCard,
  createItemCard,
  createNoteCard,
  createObjectiveCard,
  createSpawnCard,
  emptyImageRef,
} from './types';

describe('collectCardImageIds & clearCardImageId', () => {
  const SHARED = 'idb:sharedhash';
  const OTHER = 'idb:otherhash';

  it('collects and clears all matching CharacterCard slots while keeping unrelated ones', () => {
    const card = createCharacterCard({
      portrait: emptyImageRef(SHARED),
      back: {
        kind: 'skills',
        portrait: emptyImageRef(SHARED),
        customImage: emptyImageRef(SHARED),
      },
    });
    expect(collectCardImageIds([card])).toEqual([SHARED]);

    const cleared = clearCardImageId(card, SHARED);
    expect(cleared.type).toBe('character');
    if (cleared.type === 'character') {
      expect(cleared.portrait.imageId).toBe('');
      expect(cleared.back.portrait?.imageId).toBe('');
      expect(cleared.back.customImage).toBeUndefined();
    }

    const withOther = createCharacterCard({
      portrait: emptyImageRef(SHARED),
      back: {
        kind: 'skills',
        portrait: emptyImageRef(OTHER),
        customImage: emptyImageRef(OTHER),
      },
    });
    const partiallyCleared = clearCardImageId(withOther, SHARED);
    if (partiallyCleared.type === 'character') {
      expect(partiallyCleared.portrait.imageId).toBe('');
      expect(partiallyCleared.back.portrait?.imageId).toBe(OTHER);
      expect(partiallyCleared.back.customImage?.imageId).toBe(OTHER);
    }
  });

  it('collects and clears matching ItemCard and SpawnCard slots and resets back to default', () => {
    const item = createItemCard({
      art: emptyImageRef(SHARED),
      back: { customImage: emptyImageRef(SHARED) },
    });
    const spawn = createSpawnCard({
      art: emptyImageRef(SHARED),
      back: { customImage: emptyImageRef(SHARED) },
    });
    expect(collectCardImageIds([item, spawn])).toEqual([SHARED]);

    const clearedItem = clearCardImageId(item, SHARED);
    if (clearedItem.type === 'item') {
      expect(clearedItem.art.imageId).toBe('');
      expect(clearedItem.back).toBe('default');
    }

    const clearedSpawn = clearCardImageId(spawn, SHARED);
    if (clearedSpawn.type === 'spawn') {
      expect(clearedSpawn.art.imageId).toBe('');
      expect(clearedSpawn.back).toBe('default');
    }
  });

  it('collects and clears NoteCard frontBg to undefined', () => {
    const note = createNoteCard({ frontBg: emptyImageRef(SHARED) });
    expect(collectCardImageIds([note])).toEqual([SHARED]);

    const cleared = clearCardImageId(note, SHARED);
    if (cleared.type === 'note') {
      expect(cleared.frontBg).toBeUndefined();
      expect('frontBg' in cleared).toBe(false);
    }
  });

  it('ignores ObjectiveCard tile: refs on collect and clear', () => {
    const obj = createObjectiveCard({ tileName: '7R', tileColour: 'vivid' });
    expect(collectCardImageIds([obj])).toEqual([]);
    expect(clearCardImageId(obj, 'tile:vivid/7R')).toBe(obj);
  });
});
