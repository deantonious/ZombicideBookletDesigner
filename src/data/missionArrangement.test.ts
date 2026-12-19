import { describe, expect, it } from 'vitest';
import {
  ARRANGEMENT_PRESETS,
  SECTION_IDS,
  deriveLegacyArrangement,
  matchPreset,
  moveSection,
  normalizeArrangement,
  resolveArrangement,
} from './missionArrangement';
import type { MissionArrangement } from './types';

const empty = { extra: { left: [] as never[], right: [] as never[] } };

describe('resolveArrangement - legacy derivation', () => {
  it('defaults to the classic layout', () => {
    expect(resolveArrangement({})).toEqual({
      mission: { left: ['objectives'], right: ['rules', 'cards', 'notes'] },
      ...empty,
      map: 'auto',
    });
  });

  it('maps layout.mapOwnPage', () => {
    expect(resolveArrangement({ layout: { mapOwnPage: 'on' } }).map).toBe('ownPage');
    expect(resolveArrangement({ layout: { mapOwnPage: 'off' } }).map).toBe('missionBelow');
    expect(resolveArrangement({ layout: { mapOwnPage: 'auto' } }).map).toBe('auto');
  });

  it('derives the beside layout: everything in the left stream, map at the end of the right column', () => {
    expect(resolveArrangement({ rulesLayout: 'followObjectivesMapBeside', layout: { mapOwnPage: 'off' } })).toEqual({
      mission: { left: ['objectives', 'rules', 'cards', 'notes'], right: [] },
      ...empty,
      map: 'missionColumn',
    });
    expect(resolveArrangement({ rulesLayout: 'followObjectivesMapBeside', layout: { mapOwnPage: 'on' } }).map).toBe('ownPage');
  });

  it('moves cards and notes to the extra page for cardsLayout afterMap', () => {
    expect(resolveArrangement({ cardsLayout: 'afterMap' })).toEqual({
      mission: { left: ['objectives'], right: ['rules'] },
      extra: { left: ['cards', 'notes'], right: [] },
      map: 'auto',
    });
    expect(resolveArrangement({ rulesLayout: 'followObjectivesMapBeside', cardsLayout: 'afterMap' }).mission.left).toEqual([
      'objectives',
      'rules',
    ]);
  });

  it('ignores legacy fields once an arrangement exists', () => {
    const arrangement: MissionArrangement = { mission: { left: ['rules'], right: ['objectives', 'cards', 'notes'] }, ...empty, map: 'extraBelow' };
    expect(resolveArrangement({ arrangement, rulesLayout: 'followObjectivesMapBeside', cardsLayout: 'afterMap' })).toEqual(arrangement);
  });

  it('unknown legacy strings behave as the defaults', () => {
    expect(deriveLegacyArrangement({ rulesLayout: 'followObjectives' as never, cardsLayout: 'x' as never })).toEqual(resolveArrangement({}));
  });
});

describe('normalizeArrangement', () => {
  it('drops unknown ids and duplicates and appends missing sections to their default column', () => {
    const a = normalizeArrangement({
      mission: { left: ['notes', 'bogus', 'notes'], right: ['notes', 'rules'] },
      extra: { left: ['rules', 'cards'], right: 'nope' },
      map: 'elsewhere',
    });
    expect(a.map).toBe('auto');
    expect(a.mission.left).toEqual(['notes', 'objectives']);
    expect(a.mission.right).toEqual(['rules']);
    expect(a.extra).toEqual({ left: ['cards'], right: [] });
    const all = [...a.mission.left, ...a.mission.right, ...a.extra.left, ...a.extra.right];
    expect([...all].sort()).toEqual([...SECTION_IDS].sort());
  });

  it('survives garbage', () => {
    for (const junk of [null, 5, 'x', [], {}]) {
      const a = normalizeArrangement(junk);
      expect([...a.mission.left, ...a.mission.right].sort()).toEqual([...SECTION_IDS].sort());
    }
  });
});

describe('presets and moves', () => {
  it('every preset is already normal and matches itself', () => {
    for (const p of ARRANGEMENT_PRESETS) {
      expect(normalizeArrangement(p.arrangement)).toEqual(p.arrangement);
      expect(matchPreset(p.arrangement)?.id).toBe(p.id);
    }
    expect(ARRANGEMENT_PRESETS.map((p) => p.id)).toEqual(['classic', 'besideRules', 'extraCards', 'mapWithCards', 'ownPage']);
  });

  it('the classic preset equals the default derivation; custom arrangements match no preset', () => {
    expect(resolveArrangement({})).toEqual(ARRANGEMENT_PRESETS[0].arrangement);
    expect(matchPreset(moveSection(ARRANGEMENT_PRESETS[0].arrangement, 'notes', 'extraRight'))).toBeNull();
  });

  it('moveSection removes from the old place and inserts at the index', () => {
    const base = ARRANGEMENT_PRESETS[0].arrangement;
    const moved = moveSection(base, 'cards', 'missionRight', 0);
    expect(moved.mission.right).toEqual(['cards', 'rules', 'notes']);
    const toExtra = moveSection(base, 'rules', 'extraLeft');
    expect(toExtra.mission.right).toEqual(['cards', 'notes']);
    expect(toExtra.extra.left).toEqual(['rules']);
    expect(base.mission.right).toEqual(['rules', 'cards', 'notes']); // input untouched
  });
});
