import { describe, expect, it } from 'vitest';
import {
  FIRST_PAGE,
  MAP_PAGE_KEY,
  existingDecorationPages,
  extraPageKey,
  cardsPageKey,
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

  it('adds trailing cards pages and falls back when they disappear', () => {
    expect(cardsPageKey(1)).toBe('cards-1');
    const keys = existingDecorationPages({ textPages: 1, ownPage: false, extraMapIds: [], cardsPages: 2 });
    expect([...keys].sort()).toEqual([FIRST_PAGE, 'cards-0', 'cards-1'].sort());
    expect(resolveDecorationPage('cards-1', keys)).toBe('cards-1');
    const fewer = existingDecorationPages({ textPages: 1, ownPage: false, extraMapIds: [], cardsPages: 1 });
    expect(resolveDecorationPage('cards-1', fewer)).toBe(FIRST_PAGE);
    const none = existingDecorationPages({ textPages: 1, ownPage: false, extraMapIds: [] });
    expect(resolveDecorationPage('cards-0', none)).toBe(FIRST_PAGE);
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
