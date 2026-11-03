import { describe, expect, it } from 'vitest';
import { MISSION_LIBRARY } from '../data/missionLibrary.generated';
import { LIBRARY_ONLY_TILES } from '../data/tileZones';
import { buildAnnotations } from '../data/tileAnnotations/build';
import { rotatedConnectors } from '../data/tileAnnotations/rotate';
import type { FaceAnnotation } from '../data/tileAnnotations/types';
import { connectorsJoin, edgesCompatibleAnnotated } from './annotations';
import { tileAdjacencies } from './connections';

const files = import.meta.glob<FaceAnnotation>('../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
const proposals: Record<string, FaceAnnotation> = {};
for (const [path, ann] of Object.entries(files)) {
  const id = path.replace(/^.*\/(.+)\.json$/, '$1');
  if (!id.includes('-')) proposals[id] = ann; // 2E faces only (the other games' proposals are not joined by the generator)
}
// Same as `npm run tiles:build -- --include-proposed`.
const faces = buildAnnotations(proposals, {}, { includeProposed: true }).faces;

describe('connector join rule on the proposals (--include-proposed data)', () => {
  it('covers all 78 2E faces', () => {
    expect(Object.keys(faces)).toHaveLength(78);
  });

  it('rotates connectors consistently: four quarter turns are the identity, rotating a 3-span edge reverses it', () => {
    const f = faces['9V'];
    expect(rotatedConnectors(f, 360 % 360)).toEqual(f.edges);
    const r90 = rotatedConnectors(f, 90);
    expect(r90.right).toEqual(f.edges.top);
    expect(r90.top.map((s) => s.kind)).toEqual([...f.edges.left].reverse().map((s) => s.kind));
  });

  it('treats street/street and room/room as a join and street/room as a clash', () => {
    const S = [{ from: 0, to: 1, kind: 'street' as const }];
    const R = [{ from: 0, to: 1, kind: 'room' as const }];
    expect(connectorsJoin(S, S, 0)).toBe(true);
    expect(connectorsJoin(R, R, 0.5)).toBe(true);
    expect(connectorsJoin(S, R, 0)).toBe(false);
  });

  it('accepts the official joins (result is review feedback; see the logged failures)', () => {
    const bad: string[] = [];
    let count = 0;
    // Squid Game faces (library only) are indoor-to-indoor joins the street/building connector rule does not model.
    for (const m of MISSION_LIBRARY.filter((x) => x.mapReady && x.source !== 'classic' && !x.tiles.some((t) => LIBRARY_ONLY_TILES.has(t.tileName) || t.tileName.startsWith('classic-')))) {
      const t = m.tiles;
      for (const a of tileAdjacencies(t)) {
        count++;
        const A = t[a.a];
        const B = t[a.b];
        if (!edgesCompatibleAnnotated(A, a.aEdge, B, a.bEdge, a.offset, faces)) {
          // wm-46 (Rio open-field park, map-ready via the vision pass): printed seams are continuous, the Rio faces carry no street/room spans there
          if (m.id === 'wm-46') continue;
          // udo-*: adapted from randomly generated sheets that do not follow the street/building join rule (see connections.test.ts)
          if (m.source === 'udo') continue;
          bad.push(`${m.id} ${A.tileName}@${A.rotation} ${a.aEdge} / ${B.tileName}@${B.rotation}`);
        }
      }
    }
    console.log(`connector join rule: ${count - bad.length}/${count} official joins accepted; rejected:\n${bad.join('\n')}`);
    expect(count).toBeGreaterThan(400);
    // The seeds are unreviewed, so some joins may fail until the faces are reviewed; guard against regressions.
    expect(bad).toEqual([]); // 458/458 since the arc rule (closed round corners) and the refined seeds
  });
});
