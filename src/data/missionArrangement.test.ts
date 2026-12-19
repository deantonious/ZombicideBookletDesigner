import { describe, expect, it } from 'vitest';
import {
  ARRANGEMENT_PRESETS,
  SECTION_IDS,
  applyArrangementPreset,
  arrangementsEqual,
  deriveLegacyArrangement,
  findSection,
  matchPreset,
  moveSection,
  normalizeArrangement,
  resolveArrangement,
} from './missionArrangement';
import type { InfoBox, MissionArrangement } from './types';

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

describe('info boxes in arrangement', () => {
  const narrow: InfoBox = { id: 'b1', title: 'Tip', color: '#ffcb05', icon: 'alert', content: '', width: 1 };
  const wide: InfoBox = { id: 'b2', title: 'Credits', color: '#ffcb05', icon: 'none', content: '', width: 2 };

  it('keeps legacy missions without infoBoxes byte-identical (no below keys)', () => {
    const resolved = resolveArrangement({});
    expect('below' in resolved.mission).toBe(false);
    expect('below' in resolved.extra).toBe(false);
    expect(JSON.stringify(resolved)).toBe(JSON.stringify(ARRANGEMENT_PRESETS[0].arrangement));
  });

  it('appends missing boxes, drops deleted refs, dedupes, and fixes wrong-width zones', () => {
    const normalized = normalizeArrangement(
      {
        mission: {
          left: ['objectives', 'info:b2', 'info:deleted'],
          right: ['rules', 'cards', 'notes', 'info:b1'],
          below: ['info:b1', 'info:b2'],
        },
        extra: { left: [], right: [], below: ['info:deleted'] },
        map: 'auto',
      },
      [narrow, wide],
    );
    // b2 was wide in mission.left -> moved to mission.below; b1 was already seen in mission.right -> kept there
    expect(normalized.mission.left).toEqual(['objectives']);
    expect(normalized.mission.right).toEqual(['rules', 'cards', 'notes', 'info:b1']);
    expect(normalized.mission.below).toEqual(['info:b2']);
    expect('below' in normalized.extra).toBe(false);

    // Narrow box in extra.below moves to extra.right; wide missing box appends to mission.below
    const fixed = normalizeArrangement(
      {
        mission: { left: ['objectives'], right: ['rules', 'cards', 'notes'] },
        extra: { left: [], right: [], below: ['info:b1'] },
        map: 'auto',
      },
      [narrow, wide],
    );
    expect(fixed.extra.right).toEqual(['info:b1']);
    expect('below' in fixed.extra).toBe(false);
    expect(fixed.mission.below).toEqual(['info:b2']);
  });

  it('moves info refs into and out of below and finds them', () => {
    const start = normalizeArrangement(ARRANGEMENT_PRESETS[0].arrangement, [narrow, wide]);
    expect(findSection(start, 'info:b2')).toEqual({ zone: 'missionBelow', index: 0 });
    const moved = moveSection(start, 'info:b2', 'extraBelow');
    expect('below' in moved.mission).toBe(false);
    expect(moved.extra.below).toEqual(['info:b2']);
    expect(findSection(moved, 'info:b2')).toEqual({ zone: 'extraBelow', index: 0 });
  });

  it('presets ignore info refs for matching and preserve them when applied', () => {
    const start = normalizeArrangement(ARRANGEMENT_PRESETS[0].arrangement, [narrow, wide]);
    expect(arrangementsEqual(start, ARRANGEMENT_PRESETS[0].arrangement)).toBe(true);
    expect(matchPreset(start)?.id).toBe('classic');

    const withExtra = moveSection(moveSection(start, 'info:b1', 'missionLeft'), 'info:b2', 'extraBelow');
    const applied = applyArrangementPreset(withExtra, ARRANGEMENT_PRESETS[2].arrangement); // extraCards
    expect(applied.mission.left).toEqual(['objectives', 'info:b1']);
    expect(applied.mission.right).toEqual(['rules']);
    expect(applied.extra.left).toEqual(['cards']);
    expect(applied.extra.right).toEqual(['notes']);
    expect(applied.extra.below).toEqual(['info:b2']);
    expect(matchPreset(applied)?.id).toBe('extraCards');
  });
});
