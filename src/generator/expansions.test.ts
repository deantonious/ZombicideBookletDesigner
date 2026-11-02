import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { EXPANSION_TABS } from '../components/map/useGameSelector';
import { contributingExpansions } from './expansions';

const ids = EXPANSION_TABS.map((e) => e.id);

describe('contributingExpansions', () => {
  it('hides Comic Book Extras Vol. 2 (no tiles, no missions)', () => {
    // Squid Game has no procedural tiles but wm-50 needs it
    expect(contributingExpansions(ids, MISSION_LIBRARY)).toEqual(['base', 'zc', 'fh', 'rio', 'pariz', 'sg']);
    expect(contributingExpansions(ids, null)).not.toContain('sg');
    expect(contributingExpansions(ids, null)).not.toContain('cbe2');
  });

  it('keeps an expansion that only a library mission needs', () => {
    const fake = { ...MISSION_LIBRARY[0], materials: ['cbe2'] };
    expect(contributingExpansions(ids, [fake])).toContain('cbe2');
  });
});
