import type { Campaign, InfoBox, Mission, NumberedCard } from './types';

const FFFD = '\uFFFD';
const isLetter = (c: string | undefined): boolean => !!c && /\p{L}/u.test(c);
const isSpace = (c: string | undefined): boolean => !!c && /\s/u.test(c);
const isPunct = (c: string | undefined): boolean => !!c && /[\p{P}\p{S}]/u.test(c);

/**
 * Repairs U+FFFD replacement characters (lost apostrophes / curly quotes from
 * a bad encoding round trip). Returns the same string if there is nothing to fix.
 */
export function repairReplacementChars(s: string): string {
  if (!s.includes(FFFD)) return s;
  let out = '';
  let open = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== FFFD) {
      out += c;
      continue;
    }
    const prev = s[i - 1];
    const next = s[i + 1];
    if (isLetter(prev) && isLetter(next)) {
      out += '\u2019';
    } else if (open && prev !== undefined && !isSpace(prev) && (next === undefined || isSpace(next) || isPunct(next))) {
      out += '\u201D';
      open = false;
    } else if ((prev === undefined || isSpace(prev) || prev === '(') && next !== undefined && !isSpace(next)) {
      out += '\u201C';
      open = true;
    } else if (isLetter(prev)) {
      out += '\u2019';
    }
    // otherwise dropped
  }
  return out;
}

function repairMission(m: Mission): Mission {
  let changed = false;
  const fix = (s: string): string => {
    if (typeof s !== 'string') return s;
    const r = repairReplacementChars(s);
    if (r !== s) changed = true;
    return r;
  };
  const name = fix(m.name);
  const description = fix(m.description);
  const objectives = (m.objectives ?? []).map((o) => {
    const text = fix(o.text);
    return text === o.text ? o : { ...o, text };
  });
  const specialRules = (m.specialRules ?? []).map((r) => {
    const title = fix(r.title);
    const d = fix(r.description);
    return title === r.title && d === r.description ? r : { ...r, title, description: d };
  });
  const fixCards = (list: NumberedCard[] | undefined): NumberedCard[] | undefined =>
    Array.isArray(list)
      ? list.map((c) => {
          const story = fix(c.story);
          const text = fix(c.text);
          return story === c.story && text === c.text ? c : { ...c, story, text };
        })
      : list;
  const objectiveCards = fixCards(m.objectiveCards);
  const notes = fixCards(m.notes);
  const infoBoxes: InfoBox[] | undefined = Array.isArray(m.infoBoxes)
    ? m.infoBoxes.map((b) => {
        const title = fix(b.title);
        const content = fix(b.content);
        return title === b.title && content === b.content ? b : { ...b, title, content };
      })
    : m.infoBoxes;
  if (!changed) return m;
  const out: Mission = { ...m, name, description, objectives, specialRules };
  if (objectiveCards) out.objectiveCards = objectiveCards;
  if (notes) out.notes = notes;
  if (infoBoxes) out.infoBoxes = infoBoxes;
  return out;
}

/** Applies repairReplacementChars to all mission text. Returns the same object if nothing changed. */
export function repairCampaignText(c: Campaign): Campaign {
  if (!Array.isArray(c.missions)) return c;
  const missions = c.missions.map(repairMission);
  return missions.every((m, i) => m === c.missions[i]) ? c : { ...c, missions };
}
