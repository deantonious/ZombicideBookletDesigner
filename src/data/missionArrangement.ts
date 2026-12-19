import type { ArrangementEntry, InfoBox, InfoBoxRef, MapSlot, Mission, MissionArrangement, MissionSectionId } from './types';

/**
 * Mission layout ("arrangement"): which of the four text sections and optional info boxes sits in which column
 * (or full-width `below` band) of the mission page or of the optional extra page, plus the map slot.
 * Pure helpers shared by the booklet, the editor and the store.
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

export function infoBoxRef(id: string): InfoBoxRef {
  return `info:${id}`;
}

export function isInfoBoxRef(v: unknown): v is InfoBoxRef {
  return typeof v === 'string' && v.startsWith('info:') && v.length > 5;
}

export function infoBoxIdOf(ref: InfoBoxRef): string {
  return ref.slice(5);
}

const isSection = (v: unknown): v is MissionSectionId => SECTION_IDS.includes(v as MissionSectionId);
const isEntry = (v: unknown): v is ArrangementEntry => isSection(v) || isInfoBoxRef(v);
const isSlot = (v: unknown): v is MapSlot => MAP_SLOTS.includes(v as MapSlot);

export function cloneArrangement(a: MissionArrangement): MissionArrangement {
  return {
    mission: {
      left: [...a.mission.left],
      right: [...a.mission.right],
      ...(a.mission.below && a.mission.below.length > 0 ? { below: [...a.mission.below] } : {}),
    },
    extra: {
      left: [...a.extra.left],
      right: [...a.extra.right],
      ...(a.extra.below && a.extra.below.length > 0 ? { below: [...a.extra.below] } : {}),
    },
    map: a.map,
  };
}

/**
 * Repairs a stored arrangement:
 * - Every built-in section appears exactly once (first occurrence wins, unknown ids dropped, missing ones appended
 *   to their default column of the mission page).
 * - Info box refs whose box no longer exists are dropped and deduped globally.
 * - Wide (`width === 2`) info refs found in a column move to the end of that page's `below` band; narrow (`width === 1`)
 *   info refs found in `below` move to the end of that page's right column.
 * - Missing info boxes are appended: narrow ones to `mission.right`, wide ones to `mission.below`.
 * - Empty `below` keys are omitted so legacy missions without wide boxes are byte-identical.
 * - A bad map slot becomes 'auto'.
 */
export function normalizeArrangement(raw: unknown, infoBoxes: readonly InfoBox[] = []): MissionArrangement {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<string, unknown>>;
  const boxById = new Map(infoBoxes.map((b) => [b.id, b]));
  const entryList = (v: unknown): ArrangementEntry[] => (Array.isArray(v) ? v.filter(isEntry) : []);
  const belowList = (v: unknown): InfoBoxRef[] => (Array.isArray(v) ? v.filter(isInfoBoxRef) : []);
  const pageInput = (v: unknown) => {
    const o = (v && typeof v === 'object' ? v : {}) as { left?: unknown; right?: unknown; below?: unknown };
    return { left: entryList(o.left), right: entryList(o.right), below: belowList(o.below) };
  };

  const missionIn = pageInput(src.mission);
  const extraIn = pageInput(src.extra);

  const seen = new Set<ArrangementEntry>();
  const takeFirst = (id: ArrangementEntry): boolean => {
    if (seen.has(id)) return false;
    if (isInfoBoxRef(id) && !boxById.has(infoBoxIdOf(id))) return false;
    seen.add(id);
    return true;
  };

  const processPage = (input: { left: ArrangementEntry[]; right: ArrangementEntry[]; below: InfoBoxRef[] }) => {
    const left: ArrangementEntry[] = [];
    const right: ArrangementEntry[] = [];
    const below: InfoBoxRef[] = [];

    for (const id of input.left) {
      if (!takeFirst(id)) continue;
      if (isInfoBoxRef(id) && boxById.get(infoBoxIdOf(id))?.width === 2) below.push(id);
      else left.push(id);
    }
    for (const id of input.right) {
      if (!takeFirst(id)) continue;
      if (isInfoBoxRef(id) && boxById.get(infoBoxIdOf(id))?.width === 2) below.push(id);
      else right.push(id);
    }
    for (const id of input.below) {
      if (!takeFirst(id)) continue;
      if (boxById.get(infoBoxIdOf(id))?.width === 2) below.push(id);
      else right.push(id);
    }

    return { left, right, below };
  };

  const mPage = processPage(missionIn);
  const ePage = processPage(extraIn);

  for (const id of SECTION_IDS) {
    if (!seen.has(id)) {
      if (DEFAULT_COLUMN[id] === 'left') mPage.left.push(id);
      else mPage.right.push(id);
    }
  }
  for (const box of infoBoxes) {
    const ref = infoBoxRef(box.id);
    if (seen.has(ref)) continue;
    if (box.width === 2) mPage.below.push(ref);
    else mPage.right.push(ref);
  }

  return {
    mission: {
      left: mPage.left,
      right: mPage.right,
      ...(mPage.below.length > 0 ? { below: mPage.below } : {}),
    },
    extra: {
      left: ePage.left,
      right: ePage.right,
      ...(ePage.below.length > 0 ? { below: ePage.below } : {}),
    },
    map: isSlot(src.map) ? src.map : 'auto',
  };
}

type LegacySource = Partial<Pick<Mission, 'rulesLayout' | 'cardsLayout' | 'layout' | 'arrangement' | 'infoBoxes'>>;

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
  return m.infoBoxes && m.infoBoxes.length > 0 ? normalizeArrangement(a, m.infoBoxes) : a;
}

/** The effective arrangement of a mission: its stored `arrangement` (normalised) or the one derived from the legacy fields. */
export function resolveArrangement(m: LegacySource): MissionArrangement {
  return m.arrangement ? normalizeArrangement(m.arrangement, m.infoBoxes ?? []) : deriveLegacyArrangement(m);
}

export function sectionHasContent(
  m: Pick<Mission, 'objectives' | 'specialRules' | 'objectiveCards' | 'notes' | 'infoBoxes'>,
  id: ArrangementEntry,
): boolean {
  if (isInfoBoxRef(id)) {
    const boxId = infoBoxIdOf(id);
    return (m.infoBoxes ?? []).some((b) => b.id === boxId);
  }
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

export type ArrangementZone = 'missionLeft' | 'missionRight' | 'extraLeft' | 'extraRight' | 'missionBelow' | 'extraBelow';

const ALL_ZONES: readonly ArrangementZone[] = [
  'missionLeft',
  'missionRight',
  'extraLeft',
  'extraRight',
  'missionBelow',
  'extraBelow',
];

export function zoneList(a: MissionArrangement, zone: ArrangementZone): ArrangementEntry[] {
  switch (zone) {
    case 'missionLeft':
      return a.mission.left;
    case 'missionRight':
      return a.mission.right;
    case 'extraLeft':
      return a.extra.left;
    case 'extraRight':
      return a.extra.right;
    case 'missionBelow':
      return a.mission.below ?? [];
    case 'extraBelow':
      return a.extra.below ?? [];
  }
}

/** Where a section or info box currently is. */
export function findSection(a: MissionArrangement, id: ArrangementEntry): { zone: ArrangementZone; index: number } {
  for (const zone of ALL_ZONES) {
    const index = zoneList(a, zone).indexOf(id);
    if (index >= 0) return { zone, index };
  }
  return { zone: 'missionLeft', index: 0 };
}

/** Moves a section or info box to `zone` at `index` (default: the end); `index` refers to the target list WITHOUT the moved entry. */
export function moveSection(a: MissionArrangement, id: ArrangementEntry, zone: ArrangementZone, index?: number): MissionArrangement {
  const next = cloneArrangement(a);
  const removeFrom = (list: ArrangementEntry[] | undefined): boolean => {
    if (!list) return false;
    const at = list.indexOf(id);
    if (at >= 0) {
      list.splice(at, 1);
      return true;
    }
    return false;
  };
  removeFrom(next.mission.left);
  removeFrom(next.mission.right);
  removeFrom(next.extra.left);
  removeFrom(next.extra.right);
  if (next.mission.below) {
    removeFrom(next.mission.below);
    if (next.mission.below.length === 0) delete next.mission.below;
  }
  if (next.extra.below) {
    removeFrom(next.extra.below);
    if (next.extra.below.length === 0) delete next.extra.below;
  }

  let target: ArrangementEntry[];
  switch (zone) {
    case 'missionLeft':
      target = next.mission.left;
      break;
    case 'missionRight':
      target = next.mission.right;
      break;
    case 'extraLeft':
      target = next.extra.left;
      break;
    case 'extraRight':
      target = next.extra.right;
      break;
    case 'missionBelow':
      target = (next.mission.below ??= []);
      break;
    case 'extraBelow':
      target = (next.extra.below ??= []);
      break;
  }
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

const onlySections = (list: ArrangementEntry[]): MissionSectionId[] => list.filter(isSection);
const sameList = (a: MissionSectionId[], b: MissionSectionId[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Compares only the four built-in sections and the map slot (info box refs are ignored). */
export function arrangementsEqual(a: MissionArrangement, b: MissionArrangement): boolean {
  return (
    a.map === b.map &&
    sameList(onlySections(a.mission.left), onlySections(b.mission.left)) &&
    sameList(onlySections(a.mission.right), onlySections(b.mission.right)) &&
    sameList(onlySections(a.extra.left), onlySections(b.extra.left)) &&
    sameList(onlySections(a.extra.right), onlySections(b.extra.right))
  );
}

/** The preset an arrangement equals (ignoring info box refs), or null ("Custom"). */
export function matchPreset(a: MissionArrangement): ArrangementPreset | null {
  return ARRANGEMENT_PRESETS.find((p) => arrangementsEqual(p.arrangement, a)) ?? null;
}

/** Applies a preset's built-in sections and map slot while keeping every info box ref in its current zone. */
export function applyArrangementPreset(current: MissionArrangement, preset: MissionArrangement): MissionArrangement {
  const onlyInfo = (list: ArrangementEntry[]): InfoBoxRef[] => list.filter(isInfoBoxRef);
  const missionBelow = current.mission.below ? [...current.mission.below] : [];
  const extraBelow = current.extra.below ? [...current.extra.below] : [];
  return {
    mission: {
      left: [...onlySections(preset.mission.left), ...onlyInfo(current.mission.left)],
      right: [...onlySections(preset.mission.right), ...onlyInfo(current.mission.right)],
      ...(missionBelow.length > 0 ? { below: missionBelow } : {}),
    },
    extra: {
      left: [...onlySections(preset.extra.left), ...onlyInfo(current.extra.left)],
      right: [...onlySections(preset.extra.right), ...onlyInfo(current.extra.right)],
      ...(extraBelow.length > 0 ? { below: extraBelow } : {}),
    },
    map: preset.map,
  };
}
