import { describe, expect, it } from 'vitest';
import { OBJECTIVE_CARD_TOKEN_MAX, objectiveCardTokenUrl } from './assetManifest';
import en from '../locales/en.json';

describe('objectiveCardTokenUrl', () => {
  it('returns the token image for cards 1-21', () => {
    expect(objectiveCardTokenUrl(1)).toMatch(/ObjectiveCard1\.png$/);
    expect(objectiveCardTokenUrl(OBJECTIVE_CARD_TOKEN_MAX)).toMatch(/ObjectiveCard21\.png$/);
  });
  it('falls back (null) beyond the shipped range or for invalid numbers', () => {
    expect(objectiveCardTokenUrl(22)).toBeNull();
    expect(objectiveCardTokenUrl(0)).toBeNull();
    expect(objectiveCardTokenUrl(1.5)).toBeNull();
  });
});

describe('notes.label', () => {
  it('carries the {n} placeholder', () => {
    expect(en.notes.label).toBe('Note #{n}');
  });
});
