import type { MapSlot, Mission, MissionArrangement, MissionSectionId } from './types';

/**
 * Mission layout ("arrangement"): which of the four text sections sits in which column of the mission page or of the
 * optional extra page, plus the map slot. Pure helpers shared by the booklet, the editor and the store.
 * See docs/architecture/objectives-and-rules.md "Mission layout (arrangement)".
 */

export const SECTION_IDS: readonly MissionSectionId[] = ['objectives', 'rules', 'cards', 'notes'];
export const MAP_SLOTS: readonly MapSlot[] = ['auto', 'missionBelow', 'missionColumn', 'ownPage', 'extraBelow', 'extraColumn'];

/** Where each section lives when nothing says otherwise (the classic layout): objectives left, the rest right. */
const DEFAULT_COLUMN: Record<MissionSectionId, 'left' | 'right'> = {
  objectives: 'left',
  rules: 'right',
  cards: 'right',
  notes: 'right',
};

type ColumnPair = { left: MissionSectionId[]; right: MissionSectionId[] };

export function cloneArrangement(a: MissionArrangement): MissionArrangement {
  return {
    mission: { left: [...a.mission.left], right: [...a.mission.right] },
    extra: { left: [...a.extra.left], right: [...a.extra.right] },
    map: a.map,
  };
}

const isSection = (v: unknown): v is MissionSectionId => SECTION_IDS.includes(v as MissionSectionId);
const isSlot = (v: unknown): v is MapSlot => MAP_SLOTS.includes(v as MapSlot);

/**
 * Repairs a stored arrangement: every section exactly once (first occurrence wins, unknown ids dropped, missing ones
 * appended to their default column of the mission page), a bad map slot becomes 'auto'.
 */
export function normalizeArrangement(raw: unknown): MissionArrangement {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<string, unknown>>;
  const list = (v: unknown): MissionSectionId[] => (Array.isArray(v) ? v.filter(isSection) : []);
  const pair = (v: unknown): ColumnPair => {
    const o = (v && typeof v === 'object' ? v : {}) as { left?: unknown; right?: unknown };
    return { left: list(o.left), right: list(o.right) };
  };
  const mission = pair(src.mission);
  const extra = pair(src.extra);
  const seen = new Set<MissionSectionId>();
  const dedupe = (ids: MissionSectionId[]) =>
    ids.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  const result: MissionArrangement = {
    mission: { left: dedupe(mission.left), right: dedupe(mission.right) },
    extra: { left: dedupe(extra.left), right: dedupe(extra.right) },
    map: isSlot(src.map) ? src.map : 'auto',
  };
  for (const id of SECTION_IDS) if (!seen.has(id)) result.mission[DEFAULT_COLUMN[id]].push(id);
  return result;
}

type LegacySource = Partial<Pick<Mission, 'rulesLayout' | 'cardsLayout' | 'layout' | 'arrangement'>>;

/** The arrangement a mission WITHOUT `arrangement` had through the legacy fields (rulesLayout, cardsLayout, layout.mapOwnPage). */
export function deriveLegacyArrangement(m: Omit<LegacySource, 'arrangement'>): MissionArrangement {
  const beside = m.rulesLayout === 'followObjectivesMapBeside';
  const cardsAfter = m.cardsLayout === 'afterMap';
  const ownPage = m.layout?.mapOwnPage;
  const a: MissionArrangement = beside
    ? { mission: { left: ['objectives', 'rules', 'cards', 'notes'], right: [] }, extra: { left: [], right: [] }, map: 'missionColumn' }
    : { mission: { left: ['objectives'], right: ['rules', 'cards', 'notes'] }, extra: { left: [], right: [] }, map: 'auto' };
  if (cardsAfter) {
    a.mission.left = a.mission.left.filter((id) => id !== 'cards' && id !== 'notes');
    a.mission.right = a.mission.right.filter((id) => id !== 'cards' && id !== 'notes');
    a.extra.left = ['cards', 'notes'];
  }
  if (ownPage === 'on') a.map = 'ownPage';
  else if (!beside && ownPage === 'off') a.map = 'missionBelow';
  return a;
}

/** The effective arrangement of a mission: its stored `arrangement` (normalised) or the one derived from the legacy fields. */
export function resolveArrangement(m: LegacySource): MissionArrangement {
  return m.arrangement ? normalizeArrangement(m.arrangement) : deriveLegacyArrangement(m);
}

export function sectionHasContent(m: Pick<Mission, 'objectives' | 'specialRules' | 'objectiveCards' | 'notes'>, id: MissionSectionId): boolean {
  switch (id) {
    case 'objectives':
      return m.objectives.length > 0;
    case 'rules':
      return m.specialRules.length > 0;
    case 'cards':
      return (m.objectiveCards ?? []).length > 0;
    case 'notes':
      return (m.notes ?? []).length > 0;
  }
}

export type ArrangementZone = 'missionLeft' | 'missionRight' | 'extraLeft' | 'extraRight';

export function zoneList(a: MissionArrangement, zone: ArrangementZone): MissionSectionId[] {
  switch (zone) {
    case 'missionLeft':
      return a.mission.left;
    case 'missionRight':
      return a.mission.right;
    case 'extraLeft':
      return a.extra.left;
    case 'extraRight':
      return a.extra.right;
  }
}

/** Where a section currently is. */
export function findSection(a: MissionArrangement, id: MissionSectionId): { zone: ArrangementZone; index: number } {
  for (const zone of ['missionLeft', 'missionRight', 'extraLeft', 'extraRight'] as const) {
    const index = zoneList(a, zone).indexOf(id);
    if (index >= 0) return { zone, index };
  }
  return { zone: 'missionLeft', index: 0 };
}

/** Moves a section to `zone` at `index` (default: the end); `index` refers to the target list WITHOUT the moved section. */
export function moveSection(a: MissionArrangement, id: MissionSectionId, zone: ArrangementZone, index?: number): MissionArrangement {
  const next = cloneArrangement(a);
  for (const z of ['missionLeft', 'missionRight', 'extraLeft', 'extraRight'] as const) {
    const list = zoneList(next, z);
    const at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
  }
  const target = zoneList(next, zone);
  target.splice(index === undefined ? target.length : Math.max(0, Math.min(index, target.length)), 0, id);
  return next;
}

export interface ArrangementPreset {
  id: string;
  /** i18n key of the preset's name. */
  labelKey: string;
  arrangement: MissionArrangement;
}

const make = (
  missionLeft: MissionSectionId[],
  missionRight: MissionSectionId[],
  extraLeft: MissionSectionId[],
  extraRight: MissionSectionId[],
  map: MapSlot,
): MissionArrangement => ({
  mission: { left: missionLeft, right: missionRight },
  extra: { left: extraLeft, right: extraRight },
  map,
});

export const ARRANGEMENT_PRESETS: readonly ArrangementPreset[] = [
  { id: 'classic', labelKey: 'missionLayout.presetClassic', arrangement: make(['objectives'], ['rules', 'cards', 'notes'], [], [], 'auto') },
  {
    id: 'besideRules',
    labelKey: 'missionLayout.presetBesideRules',
    arrangement: make(['objectives', 'rules', 'cards', 'notes'], [], [], [], 'missionColumn'),
  },
  {
    id: 'extraCards',
    labelKey: 'missionLayout.presetExtraCards',
    arrangement: make(['objectives'], ['rules'], ['cards'], ['notes'], 'auto'),
  },
  {
    id: 'mapWithCards',
    labelKey: 'missionLayout.presetMapWithCards',
    arrangement: make(['objectives'], ['rules'], ['cards'], ['notes'], 'extraBelow'),
  },
  { id: 'ownPage', labelKey: 'missionLayout.presetOwnPage', arrangement: make(['objectives'], ['rules', 'cards', 'notes'], [], [], 'ownPage') },
];

const sameList = (a: MissionSectionId[], b: MissionSectionId[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function arrangementsEqual(a: MissionArrangement, b: MissionArrangement): boolean {
  return (
    a.map === b.map &&
    sameList(a.mission.left, b.mission.left) &&
    sameList(a.mission.right, b.mission.right) &&
    sameList(a.extra.left, b.extra.left) &&
    sameList(a.extra.right, b.extra.right)
  );
}

/** The preset an arrangement equals exactly, or null ("Custom"). */
export function matchPreset(a: MissionArrangement): ArrangementPreset | null {
  return ARRANGEMENT_PRESETS.find((p) => arrangementsEqual(p.arrangement, a)) ?? null;
}
