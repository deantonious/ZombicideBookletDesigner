import { clampShare, clampUnit, DEFAULT_GENERATOR_SETTINGS, normalizeMapRange, type GeneratorSettings } from './campaignGenerator';
import { randomSeed } from './rng';

export const SETTINGS_STORAGE_KEY = 'zcb.generatorSettings';
/** Seed of the last campaign generated in a previous wizard session (for the "Previous seed" button). */
export const LAST_SEED_STORAGE_KEY = 'zcb.generatorLastSeed';
/**
 * Bumped when a default changes. v2: minutes window 30-60 -> 30-120, the
 * 'fanmade' source is gone. A blob below the current version that still holds
 * the old default window gets the new one; custom values are kept. v3: the
 * `mapShape` radio became the `irregularShare` slider ('rectangular' -> 0,
 * 'irregular' -> 1, 'any' / missing -> the 0.7 default, which is old 'any').
 * v4 (floors, `floorsShare` / `maxFloors`) was removed in v6: those keys are no longer known, so a stored blob that still has
 * them has them dropped by the known-keys filter below.
 * v5: `splitShare` (default 0 = off) and `splitMaps` (2 | 3, default 2) for missions on separate maps; older blobs get the defaults.
 * v8: the 'original' library source was added; a stored `sources` list from an older version gets it appended (default ON) - a
 * user who unticks it afterwards keeps it off because the blob is then saved at v8. The removed sources ('kvm', 'kvmgn', 'udo',
 * 'classic') are stripped from a stored list whatever its version; a list that held nothing else falls back to the default.
 * `houseRules` (default off) and `focus` (theme tags, default empty) were added without a version bump: older blobs simply lack
 * the keys and get the defaults; `focus` is reduced to its string entries.
 */
export const SETTINGS_VERSION = 8;
const REMOVED_SOURCES: unknown[] = ['kvm', 'kvmgn', 'udo', 'classic'];

/**
 * Merge a stored (untrusted) settings blob over `base`. Only known keys with
 * the same primitive/array type as the default are accepted. Legacy
 * `mapCols`/`mapRows` become both the min and max of the size range and are
 * dropped. Legacy `mapShape` becomes `irregularShare` (see SETTINGS_VERSION);
 * a missing / invalid value becomes the default, and numbers are clamped to 0..1. The map range is normalised afterwards.
 */
export function migrateSettings(parsed: unknown, base: GeneratorSettings): GeneratorSettings {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;
  const src = { ...(parsed as Record<string, unknown>) };
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (isNum(src.mapCols)) {
    if (!('mapMinCols' in src)) src.mapMinCols = src.mapCols;
    if (!('mapMaxCols' in src)) src.mapMaxCols = src.mapCols;
  }
  if (isNum(src.mapRows)) {
    if (!('mapMinRows' in src)) src.mapMinRows = src.mapRows;
    if (!('mapMaxRows' in src)) src.mapMaxRows = src.mapRows;
  }
  delete src.mapCols;
  delete src.mapRows;
  const version = isNum(src.settingsVersion) ? src.settingsVersion : 1;
  delete src.settingsVersion;
  if (version < 2 && src.minMinutes === 30 && src.maxMinutes === 60) {
    delete src.minMinutes;
    delete src.maxMinutes;
  }
  if (!('irregularShare' in src)) {
    if (src.mapShape === 'rectangular') src.irregularShare = 0;
    else if (src.mapShape === 'irregular') src.irregularShare = 1;
  }
  delete src.mapShape;
  if (Array.isArray(src.sources)) {
    const sources = src.sources.filter((x) => x !== 'fanmade');
    const offered = sources.filter((x) => !REMOVED_SOURCES.includes(x));
    // Only removed sources were ticked: use the default ones instead of leaving the pool empty.
    if (sources.length > 0 && offered.length === 0) delete src.sources;
    else src.sources = offered;
  }
  if (version < 8 && Array.isArray(src.sources) && !src.sources.includes('original')) src.sources = [...src.sources, 'original'];

  const merged: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(src)) {
    if (!(k in DEFAULT_GENERATOR_SETTINGS) && k !== 'title') continue;
    const def = (DEFAULT_GENERATOR_SETTINGS as unknown as Record<string, unknown>)[k];
    if (k === 'title' ? typeof v === 'string' : Array.isArray(def) ? Array.isArray(v) : typeof v === typeof def) {
      merged[k] = v;
    }
  }
  const out = merged as unknown as GeneratorSettings;
  out.irregularShare = clampShare(out.irregularShare);
  out.splitShare = clampUnit(out.splitShare);
  out.splitMaps = out.splitMaps === 3 ? 3 : 2;
  out.focus = Array.isArray(out.focus) ? [...new Set(out.focus.filter((x): x is string => typeof x === 'string'))] : [];
  const r = normalizeMapRange(out);
  return { ...out, mapMinCols: r.minCols, mapMinRows: r.minRows, mapMaxCols: r.maxCols, mapMaxRows: r.maxRows };
}

/** Load settings from localStorage; corrupt/missing data falls back to `base`. */
export function loadStoredSettings(base: GeneratorSettings): GeneratorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) return migrateSettings(JSON.parse(raw), base);
  } catch {
    // corrupt JSON / storage unavailable - fall back to defaults.
  }
  return base;
}

export function saveStoredSettings(s: GeneratorSettings) {
  try {
    // The seed is deliberately not remembered: every wizard session starts fresh.
    const blob: Record<string, unknown> = { ...s, settingsVersion: SETTINGS_VERSION };
    delete blob.seed;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(blob));
  } catch {
    // ignore write failures
  }
}

/** Remembered settings with a brand-new random seed (never the stored one). */
export function loadInitialSettings(makeSeed: () => string = randomSeed): GeneratorSettings {
  const seed = makeSeed();
  return { ...loadStoredSettings({ ...DEFAULT_GENERATOR_SETTINGS, seed }), seed };
}

export function loadLastSeed(): string | null {
  try {
    return localStorage.getItem(LAST_SEED_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveLastSeed(seed: string) {
  try {
    localStorage.setItem(LAST_SEED_STORAGE_KEY, seed);
  } catch {
    // ignore write failures
  }
}
