import { describe, expect, it } from 'vitest';
import { CARD_TEMPLATES } from './cardTemplates.generated';
import {
  getAvailableItemFeatures,
  getItemTemplateFeatures,
  getItemTemplateTextBox,
  ITEM_TEMPLATE_FEATURES,
  selectItemFeature,
} from './itemTemplates';

describe('itemTemplates', () => {
  it('covers all 23 official templates 1:1 with unique feature tuples and matching colors', () => {
    const generated = CARD_TEMPLATES.item.templates;
    expect(ITEM_TEMPLATE_FEATURES).toHaveLength(23);
    expect(ITEM_TEMPLATE_FEATURES).toHaveLength(generated.length);

    const genById = new Map<string, (typeof generated)[number]>(generated.map((t) => [t.id, t]));
    const seenTuples = new Set<string>();

    for (const feat of ITEM_TEMPLATE_FEATURES) {
      const gen = genById.get(feat.id);
      expect(gen, `Missing generated template for ${feat.id}`).toBeDefined();
      expect(feat.color).toBe(gen!.color);
      const tupleKey = [feat.color, feat.kind, feat.door, feat.dual, feat.ammo, feat.attack, feat.rulesBox].join('|');
      expect(seenTuples.has(tupleKey), `Duplicate feature tuple for ${feat.id}: ${tupleKey}`).toBe(false);
      seenTuples.add(tupleKey);
    }
  });

  it('reaches every one of the 23 official templates via valid UI transitions (BFS)', () => {
    const visited = new Set<string>();
    const queue: string[] = ['p20'];
    visited.add('p20');

    while (queue.length > 0) {
      const curId = queue.shift()!;
      const avail = getAvailableItemFeatures(curId);

      const candidates: Array<ReturnType<typeof selectItemFeature>> = [];
      for (const color of ['grey', 'red', 'blue'] as const) {
        candidates.push(selectItemFeature(curId, { color }));
      }
      for (const kind of avail.kinds) {
        candidates.push(selectItemFeature(curId, { kind }));
      }
      for (const door of avail.doors) {
        candidates.push(selectItemFeature(curId, { door }));
      }
      for (const dual of avail.dualOptions) {
        candidates.push(selectItemFeature(curId, { dual }));
      }
      for (const ammo of avail.ammos) {
        candidates.push(selectItemFeature(curId, { ammo }));
      }
      for (const attack of avail.attacks) {
        candidates.push(selectItemFeature(curId, { attack }));
      }
      for (const rulesBox of avail.rulesBoxes) {
        candidates.push(selectItemFeature(curId, { rulesBox }));
      }

      for (const next of candidates) {
        if (next && !visited.has(next.id)) {
          visited.add(next.id);
          queue.push(next.id);
        }
      }
    }

    const allIds = ITEM_TEMPLATE_FEATURES.map((t) => t.id).sort();
    expect(Array.from(visited).sort()).toEqual(allIds);
  });

  it('disallows feature combinations that have no official template', () => {
    // Grey weapon p01: no item, no shells, no dual-row, no rules box
    const greyAvail = getAvailableItemFeatures('p01');
    expect(greyAvail.kinds).toEqual(['weapon']);
    expect(greyAvail.ammos).not.toContain('shells');
    expect(greyAvail.attacks).not.toContain('dual-row');
    expect(greyAvail.rulesBoxes).toEqual(['none']);
    expect(selectItemFeature('p01', { kind: 'item' })).toBeNull();
    expect(selectItemFeature('p01', { ammo: 'shells' })).toBeNull();
    expect(selectItemFeature('p01', { attack: 'dual-row' })).toBeNull();
    expect(selectItemFeature('p01', { rulesBox: 'short' })).toBeNull();

    // Red weapon p07: no dual, no door, no tall rules box
    const redAvail = getAvailableItemFeatures('p07');
    expect(redAvail.dualOptions).not.toContain(true);
    expect(redAvail.doors).toEqual(['none']);
    expect(redAvail.rulesBoxes).not.toContain('tall');
    expect(selectItemFeature('p07', { dual: true })).toBeNull();
    expect(selectItemFeature('p07', { door: 'quiet' })).toBeNull();
    expect(selectItemFeature('p07', { rulesBox: 'tall' })).toBeNull();

    // Blue door weapon p14 (door=quiet): cannot combine with dual, ammo, noisy attack, or rules box
    const blueDoorQuiet = getAvailableItemFeatures('p14');
    expect(blueDoorQuiet.dualOptions).not.toContain(true);
    expect(blueDoorQuiet.ammos).toEqual(['none']);
    expect(blueDoorQuiet.attacks).toEqual(['quiet']);
    expect(blueDoorQuiet.rulesBoxes).toEqual(['none']);
    expect(selectItemFeature('p14', { dual: true })).toBeNull();
    expect(selectItemFeature('p14', { ammo: 'bullets' })).toBeNull();
    expect(selectItemFeature('p14', { attack: 'noisy' })).toBeNull();
    expect(selectItemFeature('p14', { rulesBox: 'short' })).toBeNull();

    // Blue door weapon p15 (door=noisy): cannot combine with dual, ammo, or rules box
    const blueDoorNoisy = getAvailableItemFeatures('p15');
    expect(blueDoorNoisy.dualOptions).not.toContain(true);
    expect(blueDoorNoisy.ammos).toEqual(['none']);
    expect(blueDoorNoisy.rulesBoxes).toEqual(['none']);
    expect(selectItemFeature('p15', { dual: true })).toBeNull();
    expect(selectItemFeature('p15', { ammo: 'shells' })).toBeNull();
    expect(selectItemFeature('p15', { rulesBox: 'short' })).toBeNull();
  });

  it('exits grey p04 cleanly when turning dual off or setting ammo to none (no deadlock)', () => {
    expect(getItemTemplateFeatures('p04').dual).toBe(true);
    expect(getItemTemplateFeatures('p04').ammo).toBe('bullets');
    const avail = getAvailableItemFeatures('p04');
    expect(avail.dualOptions).toContain(false);
    expect(avail.ammos).toContain('none');
    expect(selectItemFeature('p04', { dual: false })?.id).toBe('p01');
    expect(selectItemFeature('p04', { ammo: 'none' })?.id).toBe('p01');
  });

  it('preserves 2-row attack when switching ammo between bullets (p09) and shells (p10)', () => {
    expect(selectItemFeature('p09', { ammo: 'shells' })?.id).toBe('p10');
    expect(selectItemFeature('p10', { ammo: 'bullets' })?.id).toBe('p09');
  });

  it('supplies the missing bottom red rules text box for p10', () => {
    const p10 = CARD_TEMPLATES.item.templates.find((t) => t.id === 'p10')!;
    const tb = getItemTemplateTextBox(p10);
    expect(tb).toEqual({ x: 6.0, y: 58.6, w: 35.3, h: 5.9 });
  });
});
