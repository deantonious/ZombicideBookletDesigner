import { describe, expect, it } from 'vitest';
import { createExampleCampaign } from './exampleCampaign';
import exampleJson from './exampleCampaign.json';
import { assetUrl } from './assetManifest';
import { rotatedRoadEdges } from './tileMetadata';
import { missionMaps } from './extraMaps';
import { TEXT_SYMBOLS } from '../components/booklet/richText';
import { extraPageKey } from './decorationPages';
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

  it('showcases every inline text symbol and at least one mission with extra maps', () => {
    const campaign = createExampleCampaign();
    const text = campaign.missions
      .flatMap((m) => [m.name, m.description, ...m.objectives.map((o) => o.text), ...m.specialRules.flatMap((r) => [r.title, r.description])])
      .join(' ');
    const missing = TEXT_SYMBOLS.filter((s) => !text.includes(`[${s.token}]`)).map((s) => s.token);
    expect(missing).toEqual([]);
    expect(campaign.missions.some((m) => (m.extraMaps?.length ?? 0) > 0)).toBe(true);
  });

  function collectIds(value: unknown, out: string[] = []): string[] {
    if (Array.isArray(value)) value.forEach((v) => collectIds(v, out));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (k === 'id' && typeof v === 'string') out.push(v);
        else collectIds(v, out);
      }
    }
    return out;
  }

  it('regenerates every id and shares no references between calls', () => {
    const a = createExampleCampaign();
    const b = createExampleCampaign();
    const idsA = collectIds(a);
    const idsB = collectIds(b);
    expect(new Set(idsA).size).toBe(idsA.length);
    expect(idsA.filter((id) => idsB.includes(id))).toEqual([]);
    expect(idsA.filter((id) => collectIds(exampleJson).includes(id))).toEqual([]);

    a.missions[0].name = 'MUTATED';
    a.missions[0].map.tiles[0].rotation = 45 as never;
    a.missions[0].objectives.pop();
    const c = createExampleCampaign();
    expect(b.missions[0].name).not.toBe('MUTATED');
    expect(c.missions[0].name).not.toBe('MUTATED');
    expect(c.missions[0].map.tiles[0].rotation).not.toBe(45);
    expect(c.missions[0].objectives.length).toBe(b.missions[0].objectives.length);
  });

  it('keeps extra-map page keys pointing at the regenerated extra map ids', () => {
    const campaign = createExampleCampaign();
    let checked = 0;
    for (const mission of campaign.missions) {
      const extraKeys = new Set((mission.extraMaps ?? []).map((m) => extraPageKey(m.id)));
      const decorated = [...(mission.bloodStains ?? []), ...(mission.artworks ?? [])];
      for (const d of decorated) {
        if (d.page?.startsWith('extra-')) {
          checked++;
          expect(extraKeys.has(d.page), `${mission.name}: ${d.page}`).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('routes the cover and artwork paths through assetUrl (subpath-safe)', () => {
    const campaign = createExampleCampaign();
    const original = exampleJson as unknown as {
      coverPage: { illustrationDataUrl: string };
      missions: { artworks: { source: string }[] }[];
    };
    expect(campaign.coverPage.illustrationDataUrl).toBe(assetUrl(original.coverPage.illustrationDataUrl));
    let count = 0;
    campaign.missions.forEach((m, i) =>
      m.artworks.forEach((art, j) => {
        count++;
        expect(art.source).toBe(assetUrl(original.missions[i].artworks[j].source));
      }),
    );
    expect(count).toBeGreaterThan(0);
    // Under a real subpath base none of them may be a bare root-absolute path.
    const base = import.meta.env.BASE_URL;
    if (base !== '/') {
      for (const p of [campaign.coverPage.illustrationDataUrl ?? '', ...campaign.missions.flatMap((m) => m.artworks.map((a) => a.source))]) {
        expect(p.startsWith('/images')).toBe(false);
      }
    }
  });

  it('keeps mission 2 laid out with the map beside the objectives', () => {
    expect(createExampleCampaign().missions[1].rulesLayout).toBe('followObjectivesMapBeside');
  });
});
