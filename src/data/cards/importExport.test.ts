import { describe, expect, it } from 'vitest';
import { CardImportError, collectCardImageIds, normalizeStoredCards, parseCardJson } from './importExport';
import {
  CARD_SCHEMA_VERSION,
  createCharacterCard,
  createItemCard,
  createNoteCard,
  createObjectiveCard,
  createSpawnCard,
} from './types';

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

  it('migrates legacy v1 objective cards to note cards and normalizes defaults', () => {
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: { type: 'objective', title: 'Secret File', back: { kind: 'default', text: 'Read aloud' } },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('note');
    expect(card.schemaVersion).toBe(CARD_SCHEMA_VERSION);
    if (card.type === 'note') {
      expect(card.number).toBe(1);
      expect(card.name).toBe('Secret File');
      expect(card.printQty).toBe(1);
      expect(card.lang).toBe('en');
      expect(card.back).toEqual({ kind: 'note', text: 'Read aloud' });
      expect('title' in card).toBe(false);
      expect('titleSize' in card).toBe(false);
    }
  });

  it('preserves valid note card fields and back.kind round-trip', () => {
    const note = createNoteCard({
      number: 4,
      name: 'Exit Key',
      story: 'Found it.',
      effect: '+1 VP.',
      back: { kind: 'note', text: 'Flip after Mission 3' },
    });
    const parsed = parseCardJson({ kind: 'zc-card', schemaVersion: 2, card: note, images: {} });
    expect(parsed.cards[0]).toMatchObject({
      type: 'note',
      number: 4,
      name: 'Exit Key',
      story: 'Found it.',
      effect: '+1 VP.',
      back: { kind: 'note', text: 'Flip after Mission 3' },
    });
  });

  it('clamps printQty to 1..99 and weapon/weapon2 numeric stats to valid finite ranges', () => {
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 1,
      card: {
        type: 'item',
        title: 'Glitched Blaster',
        color: 'red',
        kind: 'weapon',
        printQty: 250,
        weapon: {
          melee: false,
          ranged: true,
          rangeMin: -3,
          rangeMax: 99,
          dice: Number.NaN,
          accuracy: 10,
          damage: Number.POSITIVE_INFINITY,
          noisyAttack: true,
        },
        weapon2: {
          rangeMin: -1,
          rangeMax: 20,
          dice: 0,
          accuracy: 0,
          damage: 50,
        },
      },
    });
    const card = parsed.cards[0];
    expect(card.printQty).toBe(99);
    expect(card.type).toBe('item');
    if (card.type === 'item') {
      expect(card.weapon?.rangeMin).toBe(0);
      expect(card.weapon?.rangeMax).toBe(9);
      expect(card.weapon?.dice).toBe(1);
      expect(card.weapon?.accuracy).toBe(6);
      expect(card.weapon?.damage).toBe(1);
      expect(card.weapon2).toEqual({
        rangeMin: 0,
        rangeMax: 9,
        dice: 1,
        accuracy: 1,
        damage: 9,
      });
    }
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

  it('round-trips note frontBg and bloodStains and collects frontBg image id', () => {
    const note = createNoteCard({
      number: 7,
      name: 'Bloody Note',
      frontBg: { imageId: 'idb:deadbeef1234', x: 2.5, y: -1, scale: 1.2, rotate: 5, flipX: true },
      bloodStains: [
        { id: 's1', glyph: 'X', x: 10, y: 12, size: 30, rotation: -15, behindBoxes: true },
        { id: 's2', glyph: 'F', x: 58, y: 72, size: 24, rotation: 40, behindBoxes: false },
      ],
    });
    const parsed = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 2,
      card: note,
      images: { 'idb:deadbeef1234': 'data:image/png;base64,AAAA' },
    });
    const card = parsed.cards[0];
    expect(card.type).toBe('note');
    if (card.type === 'note') {
      expect(card.frontBg).toEqual(note.frontBg);
      expect(card.bloodStains).toEqual(note.bloodStains);
      expect(collectCardImageIds([card])).toEqual(['idb:deadbeef1234']);
    }
  });

  it('round-trips v2 objective cards, falls back unknown tileName to 1R, and strips idb: art refs', () => {
    const obj = createObjectiveCard({
      number: 9,
      name: 'Keys',
      tileName: '7R',
      tileColour: 'vivid',
      story: 'A ring of keys.',
      effect: '+5 AP.',
      back: { codeLabel: 'XM1 – 7', nameLabel: 'SECURITY OFFICE' },
      badges: { frontNumber: true, backNumber: false, backTileId: true },
    });
    const parsed = parseCardJson({ kind: 'zc-card', schemaVersion: 2, card: obj, images: {} });
    const roundTripped = parsed.cards[0];
    expect(roundTripped.type).toBe('objective');
    expect(collectCardImageIds([roundTripped])).toEqual([]);
    if (roundTripped.type === 'objective') {
      expect(roundTripped.tileName).toBe('7R');
      expect(roundTripped.tileColour).toBe('vivid');
      expect(roundTripped.art.imageId).toBe('tile:vivid/7R');
      expect(roundTripped.backArt.imageId).toBe('tile:vivid/7R');
      expect(roundTripped.back).toEqual({ codeLabel: 'XM1 – 7', nameLabel: 'SECURITY OFFICE' });
      expect(roundTripped.badges).toEqual({ frontNumber: true, backNumber: false, backTileId: true });
    }

    const tampered = parseCardJson({
      kind: 'zc-card',
      schemaVersion: 2,
      card: {
        ...obj,
        tileName: 'does-not-exist-tile',
        art: { imageId: 'idb:deadbeef', x: 5, y: 5, scale: 2, rotate: 15, flipX: true },
        backArt: { imageId: 'data:image/png;base64,AAAA', x: 3, y: 3, scale: 1.5, rotate: 0, flipX: false },
      },
    });
    const cleaned = tampered.cards[0];
    expect(cleaned.type).toBe('objective');
    if (cleaned.type === 'objective') {
      expect(cleaned.tileName).toBe('1R');
      expect(cleaned.art).toEqual({ imageId: 'tile:vivid/1R', x: 0, y: 0, scale: 1, rotate: 0, flipX: false });
      expect(cleaned.backArt).toEqual({ imageId: 'tile:vivid/1R', x: 0, y: 0, scale: 1, rotate: 0, flipX: false });
    }
  });

  it('round-trips a library containing both note and objective cards', () => {
    const note = createNoteCard({ number: 2, name: 'Note #2' });
    const obj = createObjectiveCard({ number: 5, name: 'Objective #5', tileName: '2R' });
    const parsed = parseCardJson({
      kind: 'zc-card-library',
      schemaVersion: 2,
      cards: [note, obj],
      images: {},
    });
    expect(parsed.cards.map((c) => c.type)).toEqual(['note', 'objective']);
  });
});

describe('normalizeStoredCards', () => {
  it('keeps valid IDs and drops corrupt persisted entries', () => {
    const valid = createCharacterCard({ id: 'keep-me', name: 'Vera' });
    const normalized = normalizeStoredCards([
      valid,
      null,
      { type: 'not-a-card' },
      { id: 'item-1', type: 'item', name: 'Axe', printQty: 500 },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].id).toBe('keep-me');
    expect(normalized[1].id).toBe('item-1');
    expect(normalized[1].printQty).toBe(99);
    expect(normalizeStoredCards('not-an-array')).toEqual([]);
  });
});
