import { describe, expect, it } from 'vitest';
import { repairCampaignText, repairReplacementChars } from './textRepair';
import type { Campaign } from './types';

const F = '\uFFFD';

describe('repairReplacementChars', () => {
  it('repairs apostrophes between letters', () => {
    expect(repairReplacementChars(`there${F}s`)).toBe('there’s');
  });
  it('repairs quoted names', () => {
    expect(repairReplacementChars(`the ${F}Drawing Attention${F} special rule.`)).toBe(
      'the “Drawing Attention” special rule.',
    );
    expect(repairReplacementChars(`(Note: ${F}Scavenger${F} skill`)).toBe('(Note: “Scavenger” skill');
  });
  it('repairs trailing possessive apostrophes', () => {
    expect(repairReplacementChars(`all Survivors${F} inventories`)).toBe('all Survivors’ inventories');
  });
  it('returns the same string when clean', () => {
    expect(repairReplacementChars('fine')).toBe('fine');
  });
});

describe('repairCampaignText', () => {
  const mission = (text: string) =>
    ({
      id: 'm',
      name: 'N',
      description: text,
      objectives: [{ id: 'o', text: 'x' }],
      specialRules: [{ id: 'r', title: 't', description: 'd' }],
    }) as unknown as Campaign['missions'][number];

  it('returns the same object for a clean campaign', () => {
    const c = { missions: [mission('ok')] } as unknown as Campaign;
    expect(repairCampaignText(c)).toBe(c);
  });
  it('returns a repaired copy without mutating the input', () => {
    const c = { missions: [mission(`it${F}s`)] } as unknown as Campaign;
    const r = repairCampaignText(c);
    expect(r).not.toBe(c);
    expect(r.missions[0].description).toBe('it’s');
    expect(c.missions[0].description).toBe(`it${F}s`);
  });
  it('repairs objective card and note text, keeping identity when clean', () => {
    const withCards = (story: string, text: string) =>
      ({
        ...mission('ok'),
        objectiveCards: [{ id: 'c', story, text }],
        notes: [{ id: 'n', story, text }],
      }) as unknown as Campaign['missions'][number];
    const clean = { missions: [withCards('s', 't')] } as unknown as Campaign;
    expect(repairCampaignText(clean)).toBe(clean);
    const dirty = { missions: [withCards(`it${F}s`, `don${F}t`)] } as unknown as Campaign;
    const r = repairCampaignText(dirty).missions[0];
    expect(r.objectiveCards![0]).toMatchObject({ id: 'c', story: 'it’s', text: 'don’t' });
    expect(r.notes![0]).toMatchObject({ id: 'n', story: 'it’s', text: 'don’t' });
  });
});
