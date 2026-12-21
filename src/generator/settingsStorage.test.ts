import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GENERATOR_SETTINGS } from './campaignGenerator';
import { LAST_SEED_STORAGE_KEY, loadInitialSettings, loadLastSeed, migrateSettings, saveLastSeed, saveStoredSettings, SETTINGS_STORAGE_KEY, SETTINGS_VERSION } from './settingsStorage';

const base = { ...DEFAULT_GENERATOR_SETTINGS, seed: 'x' };

describe('migrateSettings', () => {
  it('turns legacy mapCols/mapRows into min and max and drops the old keys', () => {
    const out = migrateSettings({ mapCols: 4, mapRows: 2, survivors: 3 }, base) as unknown as Record<string, unknown>;
    expect(out.mapMinCols).toBe(4);
    expect(out.mapMaxCols).toBe(4);
    expect(out.mapMinRows).toBe(2);
    expect(out.mapMaxRows).toBe(2);
    expect(out.survivors).toBe(3);
    expect('mapCols' in out).toBe(false);
    expect('mapRows' in out).toBe(false);
  });

  it('keeps new keys, ignores junk and normalises the range', () => {
    const out = migrateSettings(
      { mapMinCols: 1, mapMinRows: 1, mapMaxCols: 1, mapMaxRows: 1, bogus: 1, survivors: 'x' },
      base,
    );
    
    expect(out.mapMaxCols * out.mapMaxRows).toBeGreaterThanOrEqual(2);
    expect(out.survivors).toBe(base.survivors);
    expect('bogus' in out).toBe(false);
  });

  it('migrates the old mapShape radio to irregularShare and clamps', () => {
    expect(migrateSettings({ survivors: 3 }, base).irregularShare).toBe(0.7);
    expect(migrateSettings({ mapShape: 'rectangular' }, base).irregularShare).toBe(0);
    expect(migrateSettings({ mapShape: 'irregular' }, base).irregularShare).toBe(1);
    expect(migrateSettings({ mapShape: 'any' }, base).irregularShare).toBe(0.7);
    expect(migrateSettings({ mapShape: 'hexagon' }, base).irregularShare).toBe(0.7);
    expect(migrateSettings({ irregularShare: 0.3 }, base).irregularShare).toBe(0.3);
    expect(migrateSettings({ irregularShare: 5 }, base).irregularShare).toBe(1);
    expect(migrateSettings({ irregularShare: -1 }, base).irregularShare).toBe(0);
    expect(migrateSettings({ irregularShare: 'x' }, base).irregularShare).toBe(0.7);
    expect('mapShape' in migrateSettings({ mapShape: 'irregular' }, base)).toBe(false);
  });

  it('defaults libraryTokens to true for old blobs and keeps a saved false', () => {
    expect(migrateSettings({ survivors: 3 }, base).libraryTokens).toBe(true);
    expect(migrateSettings({ libraryTokens: false }, base).libraryTokens).toBe(false);
  });

  it('falls back to base for non-objects', () => {
    expect(migrateSettings(null, base)).toBe(base);
    expect(migrateSettings([1], base)).toBe(base);
  });

  it('moves the old default 30-60 window to 30-120 but keeps custom windows', () => {
    const old = migrateSettings({ minMinutes: 30, maxMinutes: 60 }, base);
    expect([old.minMinutes, old.maxMinutes]).toEqual([30, 120]);
    const custom = migrateSettings({ minMinutes: 45, maxMinutes: 90 }, base);
    expect([custom.minMinutes, custom.maxMinutes]).toEqual([45, 90]);
    const partial = migrateSettings({ minMinutes: 30, maxMinutes: 75 }, base);
    expect([partial.minMinutes, partial.maxMinutes]).toEqual([30, 75]);
    // A blob already written by the new version is left alone.
    const current = migrateSettings({ minMinutes: 30, maxMinutes: 60, settingsVersion: 2 }, base);
    expect([current.minMinutes, current.maxMinutes]).toEqual([30, 60]);
  });

  it("drops the 'fanmade' source", () => {
    expect(migrateSettings({ sources: ['wm', 'fanmade', 'dd'] }, base).sources).toEqual(['wm', 'dd', 'original']); // v1 blob: 'original' is appended by the v8 migration
  });

  it('strips the removed sources, whatever the version of the blob', () => {
    for (const settingsVersion of [1, 7]) {
      expect(migrateSettings({ settingsVersion, sources: ['kvm', 'kvmgn', 'udo', 'classic', 'wm'] }, base).sources).toEqual(['wm', 'original']);
    }
    expect(migrateSettings({ settingsVersion: SETTINGS_VERSION, sources: ['wm', 'udo'] }, base).sources).toEqual(['wm']);
  });

  it('falls back to the default sources when only removed ones were ticked', () => {
    for (const settingsVersion of [1, 7, SETTINGS_VERSION]) {
      expect(migrateSettings({ settingsVersion, sources: ['kvm', 'udo', 'classic'] }, base).sources).toEqual(base.sources);
    }
  });

  it("appends 'original' once: unticking it later is remembered", () => {
    expect(migrateSettings({ settingsVersion: 7, sources: ['dd'] }, base).sources).toEqual(['dd', 'original']);
    expect(migrateSettings({ settingsVersion: SETTINGS_VERSION, sources: ['dd'] }, base).sources).toEqual(['dd']);
  });

  it('defaults: 30-120 minutes, no fanmade, partial maps allowed', () => {
    expect([DEFAULT_GENERATOR_SETTINGS.minMinutes, DEFAULT_GENERATOR_SETTINGS.maxMinutes]).toEqual([30, 120]);
    expect(DEFAULT_GENERATOR_SETTINGS.sources).not.toContain('fanmade');
    expect(DEFAULT_GENERATOR_SETTINGS.mapReadyOnly).toBe(false);
  });
});

describe('seed handling', () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', fake);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts every session with a fresh seed but keeps other settings', () => {
    saveStoredSettings({ ...base, seed: 'old-seed', survivors: 2 });
    expect(store.get(SETTINGS_STORAGE_KEY)).not.toContain('old-seed');
    let n = 0;
    const a = loadInitialSettings(() => `fresh${++n}`);
    const b = loadInitialSettings(() => `fresh${++n}`);
    expect(a.seed).not.toBe(b.seed);
    expect(a.seed).not.toBe('old-seed');
    expect(a.survivors).toBe(2);
  });

  it('remembers the last generated seed separately', () => {
    expect(loadLastSeed()).toBeNull();
    saveLastSeed('abc');
    expect(store.get(LAST_SEED_STORAGE_KEY)).toBe('abc');
    expect(loadLastSeed()).toBe('abc');
  });
});
