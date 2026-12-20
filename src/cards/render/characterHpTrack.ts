import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';

const HP_TRACK = CARD_TEMPLATES.character.hpTrack;
export const HP_MIN_TOP_MM = 18.0;

export interface HpTrackLayout {
  totalBoxes: number;
  scale: number;
  step: number;
  boxW: number;
  boxH: number;
  drawX: number;
  startY: number;
}

/**
 * Computes continuous HP-box track geometry pinned to the bottom of the official
 * skull slot so adding lives never causes a sudden size or position jump.
 */
export function computeHpTrackLayout(lives: number): HpTrackLayout {
  const totalBoxes = lives + 1;
  const maxBottom = HP_TRACK.skullY + HP_TRACK.boxH;
  const unscaledHeight = (totalBoxes - 1) * HP_TRACK.stepY + HP_TRACK.boxH;
  const scale = Math.min(1, (maxBottom - HP_MIN_TOP_MM) / unscaledHeight);
  const step = HP_TRACK.stepY * scale;
  const boxH = HP_TRACK.boxH * scale;
  const boxW = HP_TRACK.boxW * scale;
  // Right-align so the tick edge stays anchored to the official column
  const drawX = HP_TRACK.x + (HP_TRACK.boxW - boxW);
  // Anchor bottom of the skull box to maxBottom
  const startY = maxBottom - ((totalBoxes - 1) * step + boxH);

  return {
    totalBoxes,
    scale,
    step,
    boxW,
    boxH,
    drawX,
    startY,
  };
}
