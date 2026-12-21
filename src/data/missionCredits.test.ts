import { describe, expect, it } from 'vitest';
import { MISSION_DESIGNERS } from './missionCredits.generated';
import { MISSION_LIBRARY } from './missionLibrary.generated';

describe('mission credits', () => {
  it('credits DD missions to Doug Dinneen', () => {
    expect(MISSION_DESIGNERS.dd).toEqual(['Doug Dinneen']);
  });
  it('lists no designer of a removed source', () => {
    expect(Object.keys(MISSION_DESIGNERS).sort()).toEqual(['dd', 'wm']);
    for (const m of MISSION_LIBRARY) {
      expect(['wm', 'dd', 'original'], m.id).toContain(m.source);
      expect(m.author ?? '', m.id).not.toMatch(/kristov/i);
    }
  });
});
