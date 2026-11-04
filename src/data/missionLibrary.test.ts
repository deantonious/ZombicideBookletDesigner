import { describe, expect, it } from 'vitest';
import { TILE_NAMES, tileExpansion } from './assetManifest';
import { GENERATED_TILES } from './gameManifest.generated';
import { MISSION_LIBRARY } from './missionLibrary.generated';

const ROTATIONS = [0, 90, 180, 270];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

describe('MISSION_LIBRARY', () => {
  it('is not empty and has unique ids', () => {
    expect(MISSION_LIBRARY.length).toBeGreaterThan(0);
    const ids = MISSION_LIBRARY.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has the required text fields on every mission', () => {
    for (const m of MISSION_LIBRARY) {
      expect(m.title.trim(), m.id).not.toBe('');
      expect(m.objectives.length, m.id).toBeGreaterThanOrEqual(1);
      expect(m.objectives.every((o) => o.trim() !== ''), m.id).toBe(true);
      expect(m.durationMin, m.id).toBeGreaterThan(0);
      expect(m.durationMin, m.id).toBeLessThanOrEqual(m.durationMax);
      expect(DIFFICULTIES, m.id).toContain(m.difficulty);
      expect(m.specialRules.every((r) => r.title.trim() !== '' || r.description.trim() !== ''), m.id).toBe(true);
      const texts = [m.title, m.intro, ...m.objectives, ...m.specialRules.flatMap((r) => [r.title, r.description])];
      for (const t of texts) expect(t, m.id).not.toContain('\uFFFD');
    }
  });

  it('only uses known tiles with valid rotations on map-ready missions', () => {
    // 2E faces plus the generated Classic ids (source 'classic', see classicMissions.test.ts)
    const names = new Set([...TILE_NAMES, ...GENERATED_TILES.map((t) => t.id)]);
    for (const m of MISSION_LIBRARY) {
      for (const t of m.tiles) {
        expect(names.has(t.tileName), `${m.id} ${t.tileName}`).toBe(true);
        expect(ROTATIONS, `${m.id} ${t.tileName}`).toContain(t.rotation);
      }
      if (m.mapReady) {
        expect(m.tiles.length, m.id).toBeGreaterThan(0);
        expect(m.tiles.every((t) => t.confidence >= 0.5), m.id).toBe(true);
      }
    }
  });

  it('keeps materials consistent with the tiles (tileExpansion)', () => {
    for (const m of MISSION_LIBRARY.filter((x) => x.source !== 'classic')) {
      expect(m.materials.length, m.id).toBeGreaterThan(0);
      for (const t of m.tiles) expect(m.materials, `${m.id} ${t.tileName}`).toContain(tileExpansion(t.tileName));
    }
  });

  it('has no two tiles on the same cell of a map-ready mission', () => {
    for (const m of MISSION_LIBRARY.filter((x) => x.mapReady)) {
      const cells = m.tiles.map((t) => `${t.gridX},${t.gridY}`);
      expect(new Set(cells).size, m.id).toBe(cells.length);
    }
  });

  it('has arcs with contiguous parts starting at 1', () => {
    const arcs = new Map<string, number[]>();
    for (const m of MISSION_LIBRARY) if (m.arc) arcs.set(m.arc.id, [...(arcs.get(m.arc.id) ?? []), m.arc.part]);
    expect(arcs.size).toBeGreaterThan(0);
    for (const [id, parts] of arcs) {
      const sorted = [...parts].sort((a, b) => a - b);
      expect(sorted, id).toEqual(sorted.map((_, i) => i + 1));
    }
  });
});
