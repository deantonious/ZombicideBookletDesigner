import { describe, expect, it } from 'vitest';
import en from '../../locales/en.json';
import es from '../../locales/es.json';
import fr from '../../locales/fr.json';
import { HOW_IT_WORKS_SECTIONS } from './howItWorks';

describe('How it works modal content', () => {
  it.each([
    ['en', en],
    ['es', es],
    ['fr', fr],
  ])('%s has every section, intro and bullet', (_n, locale) => {
    const howto = (locale as unknown as { generator: { howto: Record<string, unknown> } }).generator.howto;
    const sections = howto.sections as Record<string, Record<string, string>>;
    for (const key of ['button', 'buttonTitle', 'title', 'lead']) expect(typeof howto[key]).toBe('string');
    for (const s of HOW_IT_WORKS_SECTIONS) {
      const loc = sections[s.id];
      expect(loc.title, s.id).toBeTruthy();
      if (s.intro) expect(loc.intro, `${s.id}.intro`).toBeTruthy();
      for (let n = 1; n <= s.bullets; n++) expect(loc[`b${n}`], `${s.id}.b${n}`).toBeTruthy();
      expect(loc[`b${s.bullets + 1}`], `${s.id} has an unlisted extra bullet`).toBeUndefined();
    }
    expect(Object.keys(sections).sort()).toEqual(HOW_IT_WORKS_SECTIONS.map((s) => s.id).sort());
  });
});
