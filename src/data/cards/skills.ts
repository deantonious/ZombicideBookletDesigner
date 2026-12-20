export interface SkillDef {
  id: string;
  name: string;
  description: string;
  /** Whether the skill prints as a title+description entry on the AOTD-style Skills back. */
  onBack: boolean;
  /** Optional parameter choices for generic "+1 ..." templates. */
  params?: string[];
}

export interface SkillSlot {
  skillId?: string;
  text: string;
}

export interface CharacterSkills {
  blue: SkillSlot[];
  yellow: SkillSlot[];
  orange: SkillSlot[];
  red: SkillSlot[];
}

export interface SkillNote {
  title: string;
  text: string;
}

/**
 * Curated official Zombicide 2nd Edition skills (Core, Washington Z.C., Fort Hendrix,
 * Rio Z Janeiro, Pariz, and Army of the Dead). Seeded with scripts/cards/extract-skills.py.
 * Generic "+1 ..." skills and Slippery have onBack: false so the Skills back highlights
 * unique named abilities (matching the official AOTD character sheets).
 */
export const SKILLS_2E: SkillDef[] = [
  // ---- Generic "+1 ..." family (onBack: false) ----
  {
    id: 'plus-1-action',
    name: '+1 Action',
    description: 'The Survivor has 1 extra Action to use as they please.',
    onBack: false,
  },
  {
    id: 'plus-1-free-move-action',
    name: '+1 free Move Action',
    description: 'The Survivor has 1 extra free Move Action.',
    onBack: false,
  },
  {
    id: 'plus-1-free-combat-action',
    name: '+1 free Combat Action',
    description: 'The Survivor has 1 extra free Combat Action.',
    onBack: false,
  },
  {
    id: 'plus-1-free-melee-action',
    name: '+1 free Melee Action',
    description: 'The Survivor has 1 extra free Melee Action.',
    onBack: false,
  },
  {
    id: 'plus-1-free-ranged-action',
    name: '+1 free Ranged Action',
    description: 'The Survivor has 1 extra free Ranged Action.',
    onBack: false,
  },
  {
    id: 'plus-1-free-search-action',
    name: '+1 free Search Action',
    description: 'The Survivor has 1 extra free Search Action.',
    onBack: false,
  },
  {
    id: 'plus-1-free-all-out-action',
    name: '+1 free All-Out Action',
    description: 'The Survivor has 1 extra free Action of the specified type (Combat, Melee, or Ranged) to go All-Out with.',
    onBack: false,
    params: ['Combat', 'Melee', 'Ranged'],
  },
  {
    id: 'plus-1-die-combat',
    name: '+1 Die: Combat',
    description: 'The Survivor\'s weapons roll 1 extra die in Combat.',
    onBack: false,
  },
  {
    id: 'plus-1-die-melee',
    name: '+1 Die: Melee',
    description: 'The Survivor\'s Melee weapons roll 1 extra die in Combat.',
    onBack: false,
  },
  {
    id: 'plus-1-die-ranged',
    name: '+1 Die: Ranged',
    description: 'The Survivor\'s Ranged weapons roll 1 extra die in Combat.',
    onBack: false,
  },
  {
    id: 'plus-1-damage-combat',
    name: '+1 Damage: Combat',
    description: 'The Survivor gets a +1 Damage bonus with the specified type of Combat Action.',
    onBack: false,
  },
  {
    id: 'plus-1-damage-melee',
    name: '+1 Damage: Melee',
    description: 'The Survivor gets a +1 Damage bonus with Melee weapons.',
    onBack: false,
  },
  {
    id: 'plus-1-damage-ranged',
    name: '+1 Damage: Ranged',
    description: 'The Survivor gets a +1 Damage bonus with Ranged weapons.',
    onBack: false,
  },
  {
    id: 'plus-1-dice-roll-combat',
    name: '+1 to dice roll: Combat',
    description: 'The Survivor adds 1 to the result of each die rolled on Combat Actions.',
    onBack: false,
  },
  {
    id: 'plus-1-dice-roll-melee',
    name: '+1 to dice roll: Melee',
    description: 'The Survivor adds 1 to the result of each die rolled on Melee Actions.',
    onBack: false,
  },
  {
    id: 'plus-1-dice-roll-ranged',
    name: '+1 to dice roll: Ranged',
    description: 'The Survivor adds 1 to the result of each die rolled on Ranged Actions.',
    onBack: false,
  },
  {
    id: 'plus-1-max-range',
    name: '+1 max Range',
    description: 'The Survivor\'s Ranged weapons\' maximum Range is increased by 1.',
    onBack: false,
  },
  {
    id: 'plus-1-zone-per-move',
    name: '+1 Zone per Move',
    description: 'The Survivor can move through 1 extra Zone each time they perform a Move Action.',
    onBack: false,
  },
  {
    id: 'slippery',
    name: 'Slippery',
    description: 'The Survivor does not spend extra Actions when they perform a Move Action through a Zone where there are Zombies. Entering a Zone containing Zombies still ends the Survivor\'s Move Action.',
    onBack: false,
  },

  // ---- Named 2E skills (onBack: true) ----
  {
    id: 'tactician',
    name: 'Tactician',
    description: 'The Survivor\'s Turn can be resolved anytime during the Player Phase, before or after any other Survivor\'s Turn. If several Survivors benefit from this Skill, players choose their Turn order.',
    onBack: true,
  },
  {
    id: 'sidestep',
    name: 'Sidestep',
    description: 'Whenever any Zombies spawn within Range 0-1 (and before any Rushes), the Survivor may immediately perform a free Move Action. The Survivor does not spend extra Actions to perform this free Move Action if Zombies are standing in their Zone. The Survivor may use this Skill once per Zombie card drawn.',
    onBack: true,
  },
  {
    id: 'hit-and-run',
    name: 'Hit & run',
    description: 'The Survivor can use this Skill for free just after they resolve a Melee or Ranged Action resulting in at least 1 Zombie being eliminated. They can then make a free Move Action. The Survivor does not spend extra Actions to perform this free Move Action if Zombies are standing in their Zone.',
    onBack: true,
  },
  {
    id: 'lucky',
    name: 'Lucky',
    description: 'For each Action the Survivor takes, the player may choose to re-roll all the dice once. The new result replaces the previous one. This Skill stacks with the effects of Equipment that allows re-rolls.',
    onBack: true,
  },
  {
    id: 'zombie-link',
    name: 'Zombie link',
    description: 'The Survivor plays an extra Turn each time an Extra Activation card (NOT Rushes) is drawn from the Zombie pile. They play before the extra-activated Zombies. If several Survivors benefit from this Skill at the same time, players choose their Turn order.',
    onBack: true,
  },
  {
    id: 'charge',
    name: 'Charge',
    description: 'The Survivor can use this Skill once during each of their Turns, for free. They move up to 2 Zones to a Zone containing at least 1 Zombie. Normal Movement rules still apply. Entering a Zone containing Zombies still ends the Survivor\'s Move Action.',
    onBack: true,
  },
  {
    id: 'escalation-melee',
    name: 'Escalation: Melee',
    description: 'Each time the Survivor eliminates at least 1 Zombie with a Melee Action, they roll 1 extra die for their next Melee Action during the same Turn.',
    onBack: true,
  },
  {
    id: 'sprint',
    name: 'Sprint',
    description: 'The Survivor can use this Skill once during each of their Turns. Spend 1 Move Action with the Survivor: they may move 2 or 3 Zones instead of 1. Entering a Zone containing Zombies ends the Survivor\'s Move Action.',
    onBack: true,
  },
  {
    id: 'sniper',
    name: 'Sniper',
    description: 'The Survivor may freely choose the targets of all their Ranged Actions. Missed shots do not hit Survivors.',
    onBack: true,
  },
  {
    id: 'tough',
    name: 'Tough',
    description: 'The Survivor ignores the first Attack they receive from a single Zombie every Zombie Phase.',
    onBack: true,
  },
  {
    id: 'iron-hide',
    name: 'Iron Hide',
    description: 'The Survivor can make Armor rolls of 5+.',
    onBack: true,
  },
  {
    id: 'lifesaver',
    name: 'Lifesaver',
    description: 'The Survivor can use this Skill for free, once during each of their Turns. Select a Zone containing at least 1 Zombie at Range 1 from your Survivor. Choose Survivors in the selected Zone to be dragged to your Survivor\'s Zone without penalty.',
    onBack: true,
  },
  {
    id: 'born-leader',
    name: 'Born Leader',
    description: 'During the Survivor\'s Turn, they may give 1 free Action to another Survivor, to use as they please. This Action must be used during the recipient\'s next Turn.',
    onBack: true,
  },
  {
    id: 'medic',
    name: 'Medic',
    description: 'Once per Turn, the Survivor can freely remove 1 Wound from themselves or another Survivor in the same Zone.',
    onBack: true,
  },
  {
    id: 'shove',
    name: 'Shove',
    description: 'The Survivor can use this Skill for free, once during each of their Turns. Select a Zone at Range 1. All Zombies standing in the Survivor\'s Zone are pushed to the selected Zone.',
    onBack: true,
  },
  {
    id: 'taunt',
    name: 'Taunt',
    description: 'The Survivor can use this Skill for free, once during each of their Turns. Select a Zone the Survivor can see. All Zombies standing in the selected Zone immediately gain an extra Activation and try to reach the taunting Survivor.',
    onBack: true,
  },
  {
    id: 'point-blank',
    name: 'Point-Blank',
    description: 'The Survivor can perform Ranged Attacks in their own Zone, no matter the minimum Range. They freely choose the targets and missed shots do not hit Survivors.',
    onBack: true,
  },
  {
    id: 'steady-hand',
    name: 'Steady Hand',
    description: 'The Survivor can ignore other Survivors of their choosing when missing with a Ranged Action. The Skill does not apply to game effects killing everything in the targeted Zone.',
    onBack: true,
  },
  {
    id: 'marksman',
    name: 'Marksman',
    description: 'The Survivor may freely choose the targets of all their Ranged Actions. Missed shots do not hit Survivors.',
    onBack: true,
  },
  {
    id: 'frenzy-combat',
    name: 'Frenzy: Combat',
    description: 'All weapons the Survivor carries gain +1 die per Wound the Survivor has suffered.',
    onBack: true,
  },
  {
    id: 'reaper-combat',
    name: 'Reaper: Combat',
    description: 'Use this Skill when assigning hits while resolving a Combat Action. One of these hits can freely kill an additional identical Zombie in the same Zone. Only a single additional Zombie can be killed per Action.',
    onBack: true,
  },
  {
    id: 'reaper-melee',
    name: 'Reaper: Melee',
    description: 'Use this Skill when assigning hits while resolving a Melee Action. One of these hits can freely kill an additional identical Zombie in the same Zone.',
    onBack: true,
  },
  {
    id: 'super-strength',
    name: 'Super Strength',
    description: 'Consider the Damage value of Melee weapons used by the Survivor to be 3.',
    onBack: true,
  },
  {
    id: 'low-profile',
    name: 'Low Profile',
    description: 'The Survivor can\'t be targeted by Survivors\' Ranged Actions and can\'t be hit by missed shots.',
    onBack: true,
  },
  {
    id: 'break-in',
    name: 'Break-In',
    description: 'The Survivor doesn\'t need Equipment to open Doors. They don\'t make Noise while using this Skill, though other prerequisites still apply.',
    onBack: true,
  },
  {
    id: 'camouflage',
    name: 'Camouflage',
    description: 'If the Survivor is in a Zone with no other Survivors and does not perform an Attack Action, Zombies ignore them during their Activation.',
    onBack: true,
  },
  {
    id: 'collector',
    name: 'Collector',
    description: 'The Survivor gains double Adrenaline points each time they eliminate a Zombie of the specified type.',
    onBack: true,
  },
  {
    id: 'destiny',
    name: 'Destiny',
    description: 'The Survivor can use this Skill once per Turn when they reveal an Equipment card they drew. Discard that card and draw another Equipment card.',
    onBack: true,
  },
  {
    id: 'field-medic',
    name: 'Field Medic',
    description: 'Once per Turn, spend 1 Action to remove 1 Wound from any Survivor in the same Zone.',
    onBack: true,
  },
  {
    id: 'free-reload',
    name: 'Free Reload',
    description: 'The Survivor reloads rechargeable weapons for free.',
    onBack: true,
  },
  {
    id: 'gunslinger',
    name: 'Gunslinger',
    description: 'The Survivor treats all Ranged weapons as if they had the Dual symbol.',
    onBack: true,
  },
  {
    id: 'hoard',
    name: 'Hoard',
    description: 'The Survivor can carry 1 extra Equipment card in reserve.',
    onBack: true,
  },
  {
    id: 'hold-your-nose',
    name: 'Hold Your Nose',
    description: 'This Skill can be used once per Turn. The Survivor gets a free Search Action in the Zone if they have eliminated a Zombie there this Turn, even if there is a Zombie in the Zone.',
    onBack: true,
  },
  {
    id: 'jump',
    name: 'Jump',
    description: 'The Survivor can use this Skill once during each of their Turns. Spend 1 Action: move 2 Zones, ignoring everything in the intervening Zone.',
    onBack: true,
  },
  {
    id: 'lock-it-down',
    name: 'Lock It Down',
    description: 'At the cost of 1 Action, the Survivor can close an open Door in their Zone. Opening or destroying it again works normally.',
    onBack: true,
  },
  {
    id: 'matching-set',
    name: 'Matching Set',
    description: 'When a Survivor performs a Search Action and draws a weapon card with the Dual symbol, they can immediately take a second card of the same type from the deck or discard pile.',
    onBack: true,
  },
  {
    id: 'roll-6-plus-1-die',
    name: 'Roll 6: +1 Die',
    description: 'You may roll 1 additional die for each 6 rolled on any Attack.',
    onBack: true,
  },
  {
    id: 'search-plus-1-card',
    name: 'Search: +1 card',
    description: 'Draw 1 extra card when Searching with the Survivor.',
    onBack: true,
  },
  {
    id: 'double-strike',
    name: 'Double-Strike',
    description: 'After dealing hits with a Melee Attack, the Survivor may immediately perform 1 Ranged Action for free.',
    onBack: true,
  },
  {
    id: 'camaraderie',
    name: 'Camaraderie',
    description: 'Once per Player Phase, the Survivor may perform 1 free Action immediately before or after another Survivor in their Zone performs an Action.',
    onBack: true,
  },
  {
    id: 'hidden-stash',
    name: 'Hidden Stash',
    description: 'The Survivor may keep 2 Equipment cards instead of 1 at the end of each Mission.',
    onBack: true,
  },
  {
    id: 'ignore-1-break',
    name: 'Ignore 1 Break',
    description: 'This Skill may be used once per Game Round, right after a Combat Action roll. Ignore all Break results for this Action.',
    onBack: true,
  },
  {
    id: 'jack-of-all-trades',
    name: 'Jack of all trades',
    description: 'The Survivor begins each game with a Campaign Skill of their choosing that they don\'t already possess. Kept only until the end of the Mission.',
    onBack: true,
  },
  {
    id: 'night-fighter',
    name: 'Night fighter',
    description: 'The Survivor\'s Ranged Attacks performed during nighttime have Accuracy 5+. Game effects altering Accuracy and automatic successes still apply.',
    onBack: true,
  },
  {
    id: 'night-vision',
    name: 'Night vision',
    description: 'The Survivor ignores Night rules and Dark Zone rules.',
    onBack: true,
  },
  {
    id: 'parrying-blow',
    name: 'Parrying Blow',
    description: 'The Survivor ignores the first Wound they would receive during each Zombie Phase. If a Wound is ignored this way, they may eliminate 1 Walker or Runner in their Zone.',
    onBack: true,
  },
  {
    id: 'roll-6-2-damage',
    name: 'Roll 6: 2 Damage',
    description: 'If a 6 is rolled during a Combat Action, it is considered to have a Damage value of 2.',
    onBack: true,
  },
  {
    id: 'spare-parts',
    name: 'Spare parts',
    description: 'Each time the Survivor gets 1 or more Break results during a Melee or Ranged Attack, they may discard a weapon card of the corresponding type to ignore these Break results.',
    onBack: true,
  },
];

const SKILL_BY_ID = new Map(SKILLS_2E.map((s) => [s.id, s]));
const SKILL_BY_NAME = new Map(SKILLS_2E.map((s) => [s.name.trim().toLowerCase(), s]));

export function findSkill(slot: SkillSlot): SkillDef | undefined {
  if (slot.skillId && SKILL_BY_ID.has(slot.skillId)) return SKILL_BY_ID.get(slot.skillId);
  const key = slot.text.trim().toLowerCase();
  return key ? SKILL_BY_NAME.get(key) : undefined;
}

/**
 * Returns the unique `onBack` skills on a character card in danger order
 * (blue -> yellow -> orange -> red), skipping generic "+1 ..." skills and Slippery.
 */
export function deriveCharacterSkillNotes(skills: CharacterSkills): SkillNote[] {
  const ordered: SkillSlot[] = [
    ...skills.blue,
    ...skills.yellow,
    ...skills.orange,
    ...skills.red,
  ];
  const seen = new Set<string>();
  const notes: SkillNote[] = [];
  for (const slot of ordered) {
    const def = findSkill(slot);
    if (!def || !def.onBack) continue;
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    notes.push({ title: def.name, text: def.description });
  }
  return notes;
}
