import { describe, expect, it } from 'vitest';
import { mergeLocaleGames } from './import-tiles.mjs';

const generated = {
  classic: {
    label: 'Classic Zombicide',
    expansions: {
      base: 'Base Game',
      'prison-outbreak': 'Prison Outbreak',
    },
  },
  fantasy: {
    label: 'Fantasy Zombicide',
    expansions: {
      'black-plague': 'Black Plague',
      extras: 'Extras',
    },
  },
  zombicide2e: {
    label: 'Modern Zombicide',
  },
};

describe('mergeLocaleGames', () => {
  it('overwrites with generated English labels for en', () => {
    const existing = {
      classic: { label: 'Old Label', expansions: { base: 'Old Base', 'prison-outbreak': 'PO' } },
      zombicide2e: { label: 'Old 2E' },
    };
    const merged = mergeLocaleGames(existing, generated, 'en');
    expect(merged).toEqual(generated);
    expect(merged.classic).not.toBe(generated.classic);
  });

  it('preserves existing translations for non-en locales and fills missing keys with English', () => {
    const existingEs = {
      classic: {
        label: 'Zombicide Clásico',
        expansions: {
          base: 'Juego base',
          // prison-outbreak missing -> falls back to English
        },
      },
      fantasy: {
        label: '', // empty string -> falls back to English
        expansions: {
          'black-plague': 'Black Plague',
        },
      },
      zombicide2e: {
        label: 'Zombicide Moderno',
      },
    };
    const merged = mergeLocaleGames(existingEs, generated, 'es');
    expect(merged).toEqual({
      classic: {
        label: 'Zombicide Clásico',
        expansions: {
          base: 'Juego base',
          'prison-outbreak': 'Prison Outbreak',
        },
      },
      fantasy: {
        label: 'Fantasy Zombicide',
        expansions: {
          'black-plague': 'Black Plague',
          extras: 'Extras',
        },
      },
      zombicide2e: {
        label: 'Zombicide Moderno',
      },
    });
  });

  it('handles missing or invalid existingGames for non-en locales', () => {
    expect(mergeLocaleGames(undefined, generated, 'fr')).toEqual(generated);
    expect(mergeLocaleGames(null, generated, 'fr')).toEqual(generated);
  });
});
