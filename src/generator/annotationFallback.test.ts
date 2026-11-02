import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setAnnotationSource } from './annotations';
import fixture from './__fixtures__/annotation-fallback.json';
import { eligibleProceduralTiles, generateMap, rectangleShape } from './mapGenerator';
import { createRng } from './rng';
import { shapesInRange } from './shapes';
import { placeTokensDetailed, type TokenPlan } from './tokenPlacer';

/**
 * With an empty annotation set (forced via `setAnnotationSource({})`) the generator must behave exactly as it did when the fixture was
 * recorded. Re-record only on purpose: `ZCB_RECORD=1 npx vitest run src/generator/annotationFallback.test.ts`
 * (writes `__fixtures__/annotation-fallback.json`). History: recorded before the annotation adapter existed;
 * re-recorded in Phase 5 (cars on any board with >= 5 tiles and enough straight street, doors keep 30 px from
 * cars, plus the new open-door / Noise / Trapdoor / Exploration / Abomination placements); re-recorded again for the
 * exterior/interior door rule (neutral Closed tokens only on interior doorways, Open tokens only on exterior ones, key doors
 * mostly exterior) and the stricter edge-join building rule (a room side never faces a street/open side, `connections.ts`).
 */
const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
const PLAN: TokenPlan = {
  spawns: 3,
  objectives: [{ color: 'Red', count: 2 }, { color: 'Blue', count: 1 }],
  exit: true,
  crates: 2,
  cars: 2,
  doors: true,
  // Phase 5 tokens.
  openDoors: 1,
  noise: 1,
  trapdoors: 1,
  explorations: 1,
  abominations: 1,
};

function snapshot(): string[] {
  const shapes = [
    rectangleShape(2, 2),
    rectangleShape(3, 3),
    ...shapesInRange({ minCols: 2, minRows: 2, maxCols: 4, maxRows: 4, kind: 'irregular' }).filter((_, i) => i % 9 === 0),
  ];
  const out: string[] = [];
  shapes.forEach((shape, si) => {
    for (let seed = 0; seed < 3; seed++) {
      const rng = createRng(`fallback-${si}-${seed}`);
      const tiles = generateMap({ shape, allowedTiles: ALLOWED, rng: rng.fork('map'), minMouths: 3 });
      if (!tiles) {
        out.push('no-map');
        continue;
      }
      const { tokens, shortfalls } = placeTokensDetailed(tiles, PLAN, rng.fork('tokens'));
      const t = tiles.map((x) => `${x.tileName}@${x.rotation}:${x.gridX},${x.gridY}`).join(' ');
      const k = tokens.map((x) => `${x.tokenName}:${Math.round(x.x * 100) / 100},${Math.round(x.y * 100) / 100},${x.rotation}`).join(' ');
      out.push(`${t} | ${k} | ${shortfalls.join(',')}`);
    }
  });
  return out;
}

describe('annotation adapter fallback', () => {
  // The fallback is forced: an empty annotation set, whatever faces the committed generated module has approved by now.
  beforeAll(() => setAnnotationSource({}));
  afterAll(() => setAnnotationSource(null));
  it('generates identical maps and tokens with no annotation set (forced legacy 3x3 path)', async () => {
    const now = snapshot();
    // @ts-ignore - Node-only recorder; the app tsconfig has no node types
    if (process.env.ZCB_RECORD) {
      // @ts-ignore
      const fs = await import('node:fs');
      fs.writeFileSync(new URL('./__fixtures__/annotation-fallback.json', import.meta.url), JSON.stringify(now, null, 1) + '\n');
    }
    const before = fixture as string[];
    expect(now.length).toBeGreaterThan(20);
    expect(now).toEqual(before);
  });
});
