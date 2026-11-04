import { describe, expect, it } from 'vitest';
import {
  FIRST_PAGE,
  MAP_PAGE_KEY,
  existingDecorationPages,
  extraPageKey,
  resolveDecorationPage,
  textPageKey,
} from './decorationPages';

describe('decorationPages', () => {
  it('builds keys', () => {
    expect(textPageKey(2)).toBe('text-2');
    expect(extraPageKey('abc')).toBe('extra-abc');
  });

  it('lists the pages that currently exist', () => {
    const keys = existingDecorationPages({ textPages: 3, ownPage: true, extraMapIds: ['a'] });
    expect([...keys].sort()).toEqual([FIRST_PAGE, MAP_PAGE_KEY, 'extra-a', 'text-1', 'text-2'].sort());
    expect([...existingDecorationPages({ textPages: 1, ownPage: false, extraMapIds: [] })]).toEqual([FIRST_PAGE]);
  });

  it('resolves undefined to the first page and missing pages to the first page', () => {
    const keys = existingDecorationPages({ textPages: 2, ownPage: false, extraMapIds: ['a'] });
    expect(resolveDecorationPage(undefined, keys)).toBe(FIRST_PAGE);
    expect(resolveDecorationPage('text-1', keys)).toBe('text-1');
    expect(resolveDecorationPage('extra-a', keys)).toBe('extra-a');
    expect(resolveDecorationPage('map', keys)).toBe(FIRST_PAGE);
    expect(resolveDecorationPage('text-5', keys)).toBe(FIRST_PAGE);
    expect(resolveDecorationPage('extra-gone', keys)).toBe(FIRST_PAGE);
  });
});
