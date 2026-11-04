import { describe, expect, it } from 'vitest';
import { createExampleCampaign } from './exampleCampaign';
import { rotatedRoadEdges } from './tileMetadata';
import { missionMaps } from './extraMaps';
import { TEXT_SYMBOLS } from '../components/booklet/richText';
import type { PlacedTile } from './types';

/**
 * Every adjacent tile pair must agree on whether a road crosses their shared
 * edge - a road edge facing a neighbor with no matching road edge would
 * render as a street connecting to a solid wall.
 */
function findRoadMismatches(tiles: PlacedTile[]): string[] {
  const byPos = new Map<string, PlacedTile>();
  for (const t of tiles) byPos.set(`${t.gridX},${t.gridY}`, t);

  const problems: string[] = [];
  for (const t of tiles) {
    const edges = new Set(rotatedRoadEdges(t.tileName, t.rotation));
    const right = byPos.get(`${t.gridX + 1},${t.gridY}`);
    const bottom = byPos.get(`${t.gridX},${t.gridY + 1}`);

    if (right) {
      const rightHasLeft = new Set(rotatedRoadEdges(right.tileName, right.rotation)).has('left');
      if (edges.has('right') !== rightHasLeft) {
        problems.push(`${t.tileName}@(${t.gridX},${t.gridY}) <-> ${right.tileName}@(${right.gridX},${right.gridY})`);
      }
    }
    if (bottom) {
      const bottomHasTop = new Set(rotatedRoadEdges(bottom.tileName, bottom.rotation)).has('top');
      if (edges.has('bottom') !== bottomHasTop) {
        problems.push(`${t.tileName}@(${t.gridX},${t.gridY}) <-> ${bottom.tileName}@(${bottom.gridX},${bottom.gridY})`);
      }
    }
  }
  return problems;
}

describe('example campaign', () => {
  it('has no mismatched road edges between adjacent tiles on any map of any mission', () => {
    const campaign = createExampleCampaign();
    for (const mission of campaign.missions) {
      for (const ref of missionMaps(mission)) {
        expect(findRoadMismatches(ref.map.tiles), `${mission.name} / ${ref.label}`).toEqual([]);
      }
    }
  });

  it('uses each physical tile number at most once per mission, across all maps', () => {
    const campaign = createExampleCampaign();
    for (const mission of campaign.missions) {
      const numbers = missionMaps(mission).flatMap((ref) => ref.map.tiles.map((t) => parseInt(t.tileName, 10)));
      expect(new Set(numbers).size, mission.name).toBe(numbers.length);
    }
  });

  it('showcases every inline text symbol and at least one mission with extra maps', () => {
    const campaign = createExampleCampaign();
    const text = campaign.missions
      .flatMap((m) => [m.name, m.description, ...m.objectives.map((o) => o.text), ...m.specialRules.flatMap((r) => [r.title, r.description])])
      .join(' ');
    const missing = TEXT_SYMBOLS.filter((s) => !text.includes(`[${s.token}]`)).map((s) => s.token);
    expect(missing).toEqual([]);
    expect(campaign.missions.some((m) => (m.extraMaps?.length ?? 0) > 0)).toBe(true);
  });
});
