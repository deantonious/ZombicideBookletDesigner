import { describe, expect, it } from 'vitest';
import { CardImportError, collectCardImageIds, parseCardJson } from './importExport';
import { createCharacterCard, createItemCard, createObjectiveCard, createSpawnCard } from './types';

describe('parseCardJson', () => {
  it('round-trips a single-card envelope', () => {
    const original = createItemCard({ title: 'Crowbar', name: 'Crowbar', printQty: 2 });
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: original,
      images: {},
    });
    expect(parsed.cards).toHaveLength(1);
    expect(parsed.cards[0].id).toBe(original.id);
    expect(parsed.cards[0].name).toBe('Crowbar');
    expect(parsed.cards[0].printQty).toBe(2);
  });

  it('regenerates IDs on collision with existing library or duplicates in file', () => {
    const c1 = createCharacterCard({ id: 'same-id', name: 'Burt' });
    const c2 = createSpawnCard({ id: 'same-id', name: 'Walkers' });
    const parsed = parseCardJson(
      {
        kind: 'zc-card-library',
        schemaVersion: 1,
        cards: [c1, c2],
        images: {},
      },
      new Set(['same-id']),
    );
    expect(parsed.cards).toHaveLength(2);
    expect(parsed.cards[0].id).not.toBe('same-id');
    expect(parsed.cards[1].id).not.toBe('same-id');
    expect(parsed.cards[0].id).not.toBe(parsed.cards[1].id);
  });

  it('tolerates missing optional fields and normalizes defaults', () => {
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: { type: 'objective', title: 'Secret File' },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('objective');
    if (card.type === 'objective') {
      expect(card.number).toBe(1);
      expect(card.title).toBe('Secret File');
      expect(card.printQty).toBe(1);
      expect(card.lang).toBe('en');
      expect(card.back.kind).toBe('note');
    }
  });

  it('preserves valid objective card fields', () => {
    const obj = createObjectiveCard({ number: 4, title: 'Exit Key', story: 'Found it.', effect: '+1 VP.' });
    const parsed = parseCardJson({ kind: 'zc-card', schemaVersion: 1, card: obj, images: {} });
    expect(parsed.cards[0]).toMatchObject({ number: 4, title: 'Exit Key', story: 'Found it.', effect: '+1 VP.' });
  });

  it('throws CardImportError on invalid payloads', () => {
    expect(() => parseCardJson(null)).toThrow(CardImportError);
    expect(() => parseCardJson({ hello: 'world' })).toThrow(CardImportError);
    expect(() => parseCardJson({ kind: 'zc-card', card: { type: 'unknown' } })).toThrow(CardImportError);
  });

  it('migrates legacy variant:"kid" to isKid:true + lives:2 and keeps variable skill counts', () => {
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: {
        type: 'character',
        name: 'Billy',
        variant: 'kid',
        skills: {
          blue: [],
          yellow: [{ text: '+1 Action' }, { text: 'Lucky' }, { text: 'Sprint' }],
          orange: [{ text: 'Charge' }],
          red: [{ text: 'Sniper' }, { text: 'Medic' }, { text: 'Shove' }, { text: 'Taunt' }],
        },
      },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('character');
    if (card.type === 'character') {
      expect(card.isKid).toBe(true);
      expect(card.lives).toBe(2);
      expect(card.skills.blue).toHaveLength(0);
      expect(card.skills.yellow).toHaveLength(3);
      expect(card.skills.orange).toHaveLength(1);
      expect(card.skills.red).toHaveLength(4);
    }
  });

  it('preserves custom lives clamped to 1..6', () => {
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: { type: 'character', name: 'Tank', isKid: false, lives: 5 },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('character');
    if (card.type === 'character') {
      expect(card.isKid).toBe(false);
      expect(card.lives).toBe(5);
    }

    const clamped = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: { type: 'character', name: 'Immortal', lives: 99 },
    });
    if (clamped.cards[0].type === 'character') {
      expect(clamped.cards[0].lives).toBe(6);
    }
  });

  it('preserves item templateId/weapon2 and maps legacy item cards to official templates', () => {
    const withTpl = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: {
        type: 'item',
        title: 'Dual Gun',
        color: 'red',
        kind: 'weapon',
        templateId: 'p09',
        weapon: { melee: false, ranged: true, rangeMin: 0, rangeMax: 1, dice: 2, accuracy: 4, damage: 2, noisyAttack: true },
        weapon2: { rangeMin: 0, rangeMax: 0, dice: 3, accuracy: 3, damage: 1 },
      },
    });
    const c = withTpl.cards[0];
    expect(c.type).toBe('item');
    if (c.type === 'item') {
      expect(c.templateId).toBe('p09');
      expect(c.weapon2).toEqual({ rangeMin: 0, rangeMax: 0, dice: 3, accuracy: 3, damage: 1 });
    }

    const legacy = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: {
        type: 'item',
        title: 'Crowbar',
        color: 'grey',
        kind: 'weapon',
        doors: { opens: true, noisy: false },
      },
    });
    if (legacy.cards[0].type === 'item') {
      expect(legacy.cards[0].templateId).toBe('p02');
    }
  });

  it('round-trips objective frontBg and bloodStains and collects frontBg image id', () => {
    const obj = createObjectiveCard({
      number: 7,
      title: 'Bloody Note',
      frontBg: { imageId: 'idb:deadbeef1234', x: 2.5, y: -1, scale: 1.2, rotate: 5, flipX: true },
      bloodStains: [
        { id: 's1', glyph: 'X', x: 10, y: 12, size: 30, rotation: -15, behindBoxes: true },
        { id: 's2', glyph: 'F', x: 58, y: 72, size: 24, rotation: 40, behindBoxes: false },
      ],
    });
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: obj,
      images: { 'idb:deadbeef1234': 'data:image/png;base64,AAAA' },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('objective');
    if (card.type === 'objective') {
      expect(card.frontBg).toEqual(obj.frontBg);
      expect(card.bloodStains).toEqual(obj.bloodStains);
      expect(collectCardImageIds([card])).toEqual(['idb:deadbeef1234']);
    }
  });
});
