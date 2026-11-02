import type { Mission } from '../data/types';
import { createRng, type Rng } from './rng';
import { ARC_CONTACTS, ARC_GOALS, ARC_HAVENS, ARC_HORDES, ARC_OUTCOMES } from './templates';
import { pickFresh, titleNounOf } from './titles';

/**
 * A light story arc over a generated campaign (English text, like every generated text): a campaign
 * opening that names a recurring contact and base, and a bridge sentence at the start of each
 * *procedural* mission that looks back at the previous mission (its place and how it went).
 * Curated library missions keep their own intros untouched (they are official/fan text with their own
 * story); a curated mission only supplies the "previous mission" for the next procedural one.
 * No rules carry over between missions.
 *
 * Where the text goes: `Campaign` has no free-text intro field (the cover caption is a one-line stamp),
 * so the opening is prepended to the first mission's intro and the bridge to the others'. That needs no
 * schema change, survives export/import, is editable in the mission editor and prints with the mission.
 */
export interface ArcSlot {
  kind: 'curated' | 'procedural';
  mission: Pick<Mission, 'name' | 'difficulty' | 'description'>;
}

export interface Arc {
  contact: string;
  haven: string;
  horde: string;
  goal: string;
}

export function buildArc(seed: string): Arc {
  const rng = createRng(`${seed}/arc`);
  return {
    contact: rng.fork('contact').pick(ARC_CONTACTS),
    haven: rng.fork('haven').pick(ARC_HAVENS),
    horde: rng.fork('horde').pick(ARC_HORDES),
    goal: rng.fork('goal').pick(ARC_GOALS),
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How a mission is referred to later: "the Clinic" for a generated title, its own title for a curated one. */
export function placeOf(slot: ArcSlot): string {
  const noun = titleNounOf(slot.mission.name);
  return slot.kind === 'procedural' && noun ? `the ${noun}` : `"${slot.mission.name}"`;
}

/** Two short sentences that open the campaign. */
export function campaignOpening(arc: Arc, missionCount: number): string {
  const jobs = missionCount === 1 ? 'One job' : `${missionCount} jobs`;
  return `${cap(arc.haven)} is all the group has left, and ${arc.contact}'s radio is its last link to the rest of the city. ${jobs} stand between the survivors and ${arc.goal}, with ${arc.horde} always one street behind.`;
}

/** The sentence that opens the first mission: several wordings so a re-roll does not always start the same way. */
function firstLead(arc: Arc): string[] {
  return [
    `${arc.contact} calls at first light: there is a lead worth following, and ${arc.haven} cannot wait for a better one.`,
    `The radio wakes the group before dawn. It is ${arc.contact}, with a job that ${arc.haven} cannot afford to skip.`,
    `${arc.contact} has been scouting all night and found one place worth the risk. ${cap(arc.haven)} is counting on it.`,
  ];
}

/** Hand-off lines for the middle of the campaign (distinct wording, each mentioning a different part of the arc). */
function nextLeads(arc: Arc): string[] {
  return [
    `${arc.contact} radios in with the next lead, and it will not keep.`,
    `${arc.contact} has a new location; ${arc.haven} cannot hold out without it.`,
    `${cap(arc.horde)} has shifted again, so the group moves before it settles.`,
    `${cap(arc.haven)} is running low, and ${arc.contact} knows exactly where the shelves are still full.`,
    `${arc.contact} sends coordinates and a warning: be quick, because ${arc.horde} is not far behind.`,
    `A scribbled note from ${arc.contact} points to the next stop, three streets from anywhere safe.`,
    `Word from ${arc.contact}: the road toward ${arc.goal} runs straight through the next block.`,
    `The group packs in silence. ${arc.goal.charAt(0).toUpperCase() + arc.goal.slice(1)} is still out there, and so is the next job.`,
    `${arc.contact} is out of patience and out of time; the next lead has to be today.`,
  ];
}

const AFTERMATH = [
  (place: string) => `The aftermath of ${place} still hangs over the group.`,
  (place: string) => `Nobody has quite stopped talking about ${place}.`,
  (place: string) => `${place.charAt(0).toUpperCase() + place.slice(1)} is behind them now, for whatever that is worth.`,
  (place: string) => `The memory of ${place} follows the group like a smell.`,
];

/**
 * The sentence(s) that open mission `index`, looking back at the previous slot. `used` (shared across one campaign)
 * keeps the wording from repeating.
 */
export function missionBridge(arc: Arc, slots: ArcSlot[], index: number, rng: Rng, used?: Set<string>): string {
  const prev = slots[index - 1];
  const last = index === slots.length - 1;
  if (!prev) return pickFresh(rng.fork('first'), firstLead(arc), used);
  const place = placeOf(prev);
  const looking =
    prev.kind === 'procedural'
      ? `Behind them lies ${place}, ${pickFresh(rng.fork('outcome'), ARC_OUTCOMES[prev.mission.difficulty], used)}.`
      : pickFresh(rng.fork('after'), AFTERMATH.map((f) => f(place)), used);
  const next = last
    ? `${arc.contact} says this is the final job: after it, ${arc.haven} is either safe or it is not.`
    : pickFresh(rng.fork('next'), nextLeads(arc), used);
  return `${looking} ${next}`;
}

/**
 * Apply the arc to a list of slot missions: returns the new descriptions (same length as `slots`).
 * `withOpening` adds the campaign opening to slot 0 (only for a brand-new campaign).
 */
export function applyArc(slots: ArcSlot[], seed: string, withOpening: boolean): string[] {
  const arc = buildArc(seed);
  const used = new Set<string>();
  return slots.map((s, i) => {
    const parts: string[] = [];
    if (i === 0 && withOpening) parts.push(campaignOpening(arc, slots.length));
    if (s.kind === 'procedural') parts.push(missionBridge(arc, slots, i, createRng(`${seed}/arc/${i}/${s.mission.name}`), used));
    parts.push(s.mission.description);
    return parts.filter(Boolean).join(' ');
  });
}
