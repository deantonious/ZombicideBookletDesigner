import { describe, expect, it } from 'vitest';
import { createExampleCampaign } from './exampleCampaign';
import { rotatedRoadEdges } from './tileMetadata';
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
  it('has no mismatched road edges between adjacent tiles in any mission', () => {
    const campaign = createExampleCampaign();
    for (const mission of campaign.missions) {
      expect(findRoadMismatches(mission.map.tiles), mission.name).toEqual([]);
    }
  });
});
