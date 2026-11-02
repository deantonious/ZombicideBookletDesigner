import { DEFAULT_GENERATOR_SETTINGS, type GeneratorSettings } from './campaignGenerator';

/**
 * Wizard presets ("train the generator"): a bundle of settings applied in one click. They only set fields; the user can
 * keep tweaking afterwards. Every preset starts from `BASE` (the "Classic run" values of the gameplay-shaping fields), so
 * choosing one preset after another never leaves leftovers of the previous one. Collection, group size, length, seed,
 * title, sources and tag filters are never touched.
 */
export type PresetId = 'classic' | 'rescue' | 'supply' | 'fort' | 'escape' | 'siege' | 'houseRules';

export type PresetPatch = Partial<
  Pick<
    GeneratorSettings,
    | 'mode'
    | 'mixedProceduralRatio'
    | 'difficultyCurve'
    | 'mapMinCols'
    | 'mapMinRows'
    | 'mapMaxCols'
    | 'mapMaxRows'
    | 'irregularShare'
    | 'splitShare'
    | 'doors'
    | 'cars'
    | 'openDoors'
    | 'abominations'
    | 'specialTokens'
    | 'houseRules'
    | 'focus'
  >
>;

const D = DEFAULT_GENERATOR_SETTINGS;

/** Values every preset starts from: the defaults of the fields presets may change. */
const BASE: Required<PresetPatch> = {
  mode: D.mode,
  mixedProceduralRatio: D.mixedProceduralRatio,
  difficultyCurve: D.difficultyCurve,
  mapMinCols: D.mapMinCols,
  mapMinRows: D.mapMinRows,
  mapMaxCols: D.mapMaxCols,
  mapMaxRows: D.mapMaxRows,
  irregularShare: D.irregularShare,
  splitShare: D.splitShare,
  doors: D.doors,
  cars: D.cars,
  openDoors: D.openDoors,
  abominations: D.abominations,
  specialTokens: D.specialTokens,
  houseRules: D.houseRules,
  focus: [],
};

/** What each preset changes relative to `BASE`. Themed presets use procedural missions only (curated ones ignore the focus). */
export const PRESET_PATCHES: Record<PresetId, PresetPatch> = {
  classic: {},
  rescue: { mode: 'procedural', difficultyCurve: 'medium', doors: true, focus: ['rescue'] },
  supply: { mode: 'procedural', cars: true, focus: ['collect', 'stash', 'fuel', 'supplies'] },
  fort: { mode: 'procedural', difficultyCurve: 'ramp', abominations: true, focus: ['barricade', 'hold', 'seal'] },
  escape: { mode: 'procedural', focus: ['exit', 'timed'] },
  siege: {
    mode: 'procedural',
    difficultyCurve: 'hard',
    mapMinCols: 4,
    mapMinRows: 4,
    mapMaxCols: 5,
    mapMaxRows: 5,
    abominations: true,
    focus: ['budget', 'spawn'],
  },
  houseRules: { mode: 'procedural', difficultyCurve: 'random', houseRules: true },
};

export const PRESET_IDS = Object.keys(PRESET_PATCHES) as PresetId[];

/** The complete set of fields a preset assigns (`BASE` + its patch). */
export function presetValues(id: PresetId): Required<PresetPatch> {
  return { ...BASE, ...PRESET_PATCHES[id], focus: [...(PRESET_PATCHES[id].focus ?? BASE.focus)] };
}

/** Apply a preset over the current settings (everything it does not own is kept). */
export function applyPreset(settings: GeneratorSettings, id: PresetId): GeneratorSettings {
  return { ...settings, ...presetValues(id) };
}

/** The preset whose values all match the settings, if any (the first one when several do). */
export function activePreset(settings: GeneratorSettings): PresetId | null {
  for (const id of PRESET_IDS) {
    const v = presetValues(id) as Record<string, unknown>;
    const s = settings as unknown as Record<string, unknown>;
    if (Object.keys(v).every((k) => JSON.stringify(v[k]) === JSON.stringify(s[k]))) return id;
  }
  return null;
}
