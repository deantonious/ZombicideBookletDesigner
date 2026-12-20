import { describe, expect, it } from 'vitest';
import { deriveCharacterSkillNotes, type CharacterSkills } from './skills';

describe('deriveCharacterSkillNotes', () => {
  it('picks Tactician and Sidestep from Burt Cummings and skips "+1 ..." and Slippery', () => {
    const burtSkills: CharacterSkills = {
      blue: [{ skillId: 'tactician', text: 'Tactician' }],
      yellow: [{ skillId: 'plus-1-action', text: '+1 Action' }],
      orange: [
        { skillId: 'plus-1-free-move-action', text: '+1 free Move Action' },
        { skillId: 'sidestep', text: 'Sidestep' },
      ],
      red: [
        { skillId: 'plus-1-free-move-action', text: '+1 free Move Action' },
        { skillId: 'plus-1-free-ranged-action', text: '+1 free Ranged Action' },
        { skillId: 'slippery', text: 'Slippery' },
      ],
    };

    const notes = deriveCharacterSkillNotes(burtSkills);
    expect(notes.map((n) => n.title)).toEqual(['Tactician', 'Sidestep']);
    expect(notes[0].text).toContain('Player Phase');
    expect(notes[1].text).toContain('Range 0-1');
  });

  it('deduplicates repeated named skills and resolves by name without skillId', () => {
    const skills: CharacterSkills = {
      blue: [{ text: 'Lucky' }],
      yellow: [{ text: '+1 Action' }],
      orange: [{ text: 'lucky' }, { text: 'Charge' }],
      red: [{ text: 'Custom homebrew skill' }, { text: 'Charge' }, { text: '+1 Die: Combat' }],
    };

    const notes = deriveCharacterSkillNotes(skills);
    expect(notes.map((n) => n.title)).toEqual(['Lucky', 'Charge']);
  });
});
