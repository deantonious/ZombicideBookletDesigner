import { describe, expect, it } from 'vitest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import { MAX_LIVES, MIN_LIVES } from '../../data/cards/types';
import { computeHpTrackLayout, HP_MIN_TOP_MM } from './characterHpTrack';

const HP_TRACK = CARD_TEMPLATES.character.hpTrack;
const MAX_BOTTOM = HP_TRACK.skullY + HP_TRACK.boxH;

describe('computeHpTrackLayout', () => {
  it('keeps exact official size and position for all supported lives (1..6) with no jump at 3 -> 4', () => {
    const baseline = computeHpTrackLayout(MIN_LIVES);
    for (let lives = MIN_LIVES; lives <= MAX_LIVES; lives++) {
      const layout = computeHpTrackLayout(lives);
      expect(layout.totalBoxes).toBe(lives + 1);
      expect(layout.scale).toBe(1);
      expect(layout.boxW).toBeCloseTo(HP_TRACK.boxW, 6);
      expect(layout.boxH).toBeCloseTo(HP_TRACK.boxH, 6);
      expect(layout.step).toBeCloseTo(HP_TRACK.stepY, 6);
      expect(layout.drawX).toBeCloseTo(HP_TRACK.x, 6);
      expect(layout.boxW).toBe(baseline.boxW);
      expect(layout.boxH).toBe(baseline.boxH);
      expect(layout.step).toBe(baseline.step);
      expect(layout.drawX).toBe(baseline.drawX);

      const skullY = layout.startY + (layout.totalBoxes - 1) * layout.step;
      expect(skullY).toBeCloseTo(HP_TRACK.skullY, 6);
      expect(layout.startY).toBeGreaterThanOrEqual(HP_MIN_TOP_MM);
    }
  });

  it('scales continuously and preserves aspect ratio for overflow life counts', () => {
    const six = computeHpTrackLayout(6);
    const eight = computeHpTrackLayout(8);
    const ten = computeHpTrackLayout(10);
    const officialAspect = HP_TRACK.boxW / HP_TRACK.boxH;

    expect(eight.scale).toBeLessThan(six.scale);
    expect(ten.scale).toBeLessThan(eight.scale);

    for (const layout of [eight, ten]) {
      expect(layout.startY).toBeCloseTo(HP_MIN_TOP_MM, 6);
      const bottom = layout.startY + (layout.totalBoxes - 1) * layout.step + layout.boxH;
      expect(bottom).toBeCloseTo(MAX_BOTTOM, 6);
      expect(layout.boxW / layout.boxH).toBeCloseTo(officialAspect, 6);
      expect(layout.drawX + layout.boxW).toBeCloseTo(HP_TRACK.x + HP_TRACK.boxW, 6);
    }
  });
});
