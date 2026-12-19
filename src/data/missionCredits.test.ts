import { describe, expect, it } from 'vitest';
import { MISSION_DESIGNERS } from './missionCredits.generated';

describe('mission credits', () => {
  it('credits DD missions to Doug Dinneen and kvm to KristovM', () => {
    expect(MISSION_DESIGNERS.dd).toEqual(['Doug Dinneen']);
    expect(MISSION_DESIGNERS.kvm).toEqual(['KristovM']);
  });
  it('splits classic co-designers and has no truncated names', () => {
    expect(MISSION_DESIGNERS.classic).toContain('Jean Le Bail');
    expect(MISSION_DESIGNERS.classic).toContain('Jean-Philippe Guillemain');
    expect(MISSION_DESIGNERS.classic.filter((n) => / Le$/.test(n))).toEqual([]);
  });
});
