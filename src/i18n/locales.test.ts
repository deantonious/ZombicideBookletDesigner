import { describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';

function collectKeyPaths(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'object' && value !== null ? collectKeyPaths(value, path) : [path];
  });
}

describe('locale key parity', () => {
  const enKeys = collectKeyPaths(en).sort();

  it.each([
    ['es', es],
    ['fr', fr],
  ])('%s has exactly the same keys as en', (_name, locale) => {
    expect(collectKeyPaths(locale).sort()).toEqual(enKeys);
  });
});
