// @ts-nocheck - calibration helper, prints the raw/score table (ZCB_ANALYSIS=1)
import { describe, it } from 'vitest';
import { eligibleProceduralTiles } from './mapGenerator';
import { composeProceduralMissionDetailed } from './missionComposer';
import { rawDifficulty } from './difficulty';
import { createRng } from './rng';
import { rectangleShape } from './mapGenerator';

describe.skipIf(!process.env.ZCB_ANALYSIS)('score calibration', () => {
  it('prints means per difficulty (no re-roll)', () => {
    const allowed = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
    for (const surv of [2, 4, 6]) {
      for (const d of ['easy', 'medium', 'hard']) {
        const sc = [];
        for (let i = 0; i < 150; i++) {
          const r = composeProceduralMissionDetailed({ difficulty: d, survivors: surv, durationTarget: 60, shape: rectangleShape(3, 3), allowedTiles: allowed, doors: true, cars: true, openDoors: true, abominations: true, specialTokens: true, scoreAttempts: 1, rng: createRng(`cal-${d}-${surv}-${i}`) });
          sc.push(r.score);
        }
        const m = sc.reduce((a, b) => a + b, 0) / sc.length;
        const sd = Math.sqrt(sc.reduce((a, b) => a + (b - m) ** 2, 0) / sc.length);
        console.log(`CAL surv=${surv} ${d}: mean score ${m.toFixed(1)} sd ${sd.toFixed(1)}`);
      }
    }
  });
});
