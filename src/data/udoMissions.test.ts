import { describe, expect, it } from 'vitest';
import { TILE_NAMES, tileExpansion } from './assetManifest';
import { MISSION_LIBRARY } from './missionLibrary.generated';
import { libraryMissionToMission } from '../generator/librarySelector';
import { DEFAULT_GENERATOR_SETTINGS } from '../generator/campaignGenerator';
import { migrateSettings } from '../generator/settingsStorage';
import en from '../locales/en.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';

const udo = MISSION_LIBRARY.filter((m) => m.source === 'udo');
const GRID = 128;

describe('adapted Udo Hall-of-Fame missions (source "udo")', () => {
  it('has the adapted set with sequential ids and versioned codes', () => {
    expect(udo.length).toBeGreaterThanOrEqual(8);
    udo.forEach((m, i) => {
      expect(m.id).toBe(`udo-${String(i + 1).padStart(2, '0')}`);
      expect(m.code).toMatch(/^UDO-\d{2} v\d+$/);
      expect(m.tags).toContain('adapted');
    });
  });

  it('carries a reference to the original sheet and credits it', () => {
    for (const m of udo) {
      expect(m.reference?.url, m.id).toMatch(/^https:\/\/udos3dworld\.com\/ZombicideMissionGenerator\/HallOfFame\/.+\.jpg$/);
      expect(m.reference?.version, m.id).toMatch(/^v\d+$/);
      expect(m.author, m.id).toContain("Udo's 3D World");
      const mission = libraryMissionToMission(m, undefined, { includeTokens: true });
      expect(mission.description, m.id).not.toContain('Source:');
      expect(mission.description, m.id).not.toContain('https://');
      expect(mission.source, m.id).toEqual({ libraryId: m.id, code: m.code, author: m.author, reference: m.reference });
    }
  });

  it('is map-ready with valid tiles, one box per physical tile and no shared cell', () => {
    const names = new Set(TILE_NAMES);
    for (const m of udo) {
      expect(m.mapReady, m.id).toBe(true);
      const nums = m.tiles.map((t) => t.tileName.replace(/[RV]$/, ''));
      expect(new Set(nums).size, `${m.id} repeated physical tile`).toBe(nums.length);
      const cells = m.tiles.map((t) => `${t.gridX},${t.gridY}`);
      expect(new Set(cells).size, `${m.id} shared cell`).toBe(cells.length);
      for (const t of m.tiles) {
        expect(names.has(t.tileName), `${m.id} ${t.tileName}`).toBe(true);
        expect([0, 90, 180, 270]).toContain(t.rotation);
        expect(Number.isInteger(t.gridX) && Number.isInteger(t.gridY), m.id).toBe(true);
      }
    }
  });

  it('derives materials from the tiles', () => {
    for (const m of udo) {
      const expected = new Set(m.tiles.map((t) => tileExpansion(t.tileName)));
      expect(new Set(m.materials), m.id).toEqual(expected);
    }
    expect(MISSION_LIBRARY.find((m) => m.id === 'udo-01')!.materials).toEqual(['base']);
    expect(MISSION_LIBRARY.find((m) => m.id === 'udo-02')!.materials).toEqual(['base', 'fh', 'rio']);
    expect(MISSION_LIBRARY.find((m) => m.id === 'udo-07')!.materials).toEqual(['base', 'fh']);
  });

  it('has a start zone, a starting spawn and spawn tokens, all on a tile', () => {
    for (const m of udo) {
      const names = (m.tokens ?? []).map((t) => t.tokenName);
      expect(names, m.id).toContain('Survivor Starting Zone');
      expect(names, m.id).toContain('Spawn-StartingSpawn');
      expect(names.filter((n) => n.startsWith('Spawn-')).length, m.id).toBeGreaterThanOrEqual(1);
      for (const t of m.tokens ?? []) {
        const on = m.tiles.some((u) => t.x >= u.gridX * GRID && t.x < (u.gridX + 1) * GRID && t.y >= u.gridY * GRID && t.y < (u.gridY + 1) * GRID);
        expect(on, `${m.id} ${t.tokenName} (${t.x}, ${t.y})`).toBe(true);
      }
    }
  });

  it('has complete text', () => {
    for (const m of udo) {
      expect(m.intro.length, m.id).toBeGreaterThan(80);
      expect(m.objectives.length, m.id).toBeGreaterThanOrEqual(2);
      expect(m.specialRules.length, m.id).toBeGreaterThanOrEqual(4);
      expect(m.survivors, m.id).not.toBeNull();
      expect(m.durationMin, m.id).toBeLessThanOrEqual(m.durationMax);
    }
  });

  it('is an offered source in every locale and enabled for stored settings from before it existed', () => {
    for (const l of [en, es, fr]) expect((l as { generator: { source: Record<string, string> } }).generator.source.udo).toBeTruthy();
    expect(DEFAULT_GENERATOR_SETTINGS.sources).toContain('udo');
    const old = migrateSettings({ sources: ['wm', 'kvm'], settingsVersion: 6 }, DEFAULT_GENERATOR_SETTINGS);
    expect(old.sources).toEqual(['wm', 'kvm', 'udo']);
    const kept = migrateSettings({ sources: ['wm'], settingsVersion: 7 }, DEFAULT_GENERATOR_SETTINGS);
    expect(kept.sources).toEqual(['wm']);
  });
});
