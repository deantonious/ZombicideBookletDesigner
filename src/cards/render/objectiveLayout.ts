import { richLinePlainText, wrapRichSvgText, type RichLine } from './cardRichText';

const FONT_HAND = 'GorriSans, Overpass, Arial, sans-serif';
const FONT_EFFECT = 'CardCondensed, Interstate, Arial, sans-serif';

export interface StoryEffectLayoutConstants {
  storyLeftX: number;
  storyMaxW: number;
  storyCenterX: number;
  storyTopY: number;
  storyMinBottomY: number;
  storyEmptyBottomY: number;
  effectLeftX: number;
  effectMaxW: number;
  effectGapBelowStory: number;
  maxContentBottomY: number;
  startStoryFont: number;
  startEffectFont: number;
  minFont: number;
  fontStep: number;
}

export const NOTE_LAYOUT: StoryEffectLayoutConstants = {
  storyLeftX: 6.5,
  storyMaxW: 52.6,
  storyCenterX: 32.8,
  storyTopY: 6.8,
  storyMinBottomY: 18.0,
  storyEmptyBottomY: 14.5,
  effectLeftX: 8.4,
  effectMaxW: 54.0,
  effectGapBelowStory: 3.0,
  maxContentBottomY: 87.5,
  startStoryFont: 3.35,
  startEffectFont: 3.05,
  minFont: 1.8,
  fontStep: 0.15,
};

/**
 * Narrower box geometry for the tile-art Objective Card front so story & effect
 * sit inside the hazard-stripe window (`x ≈ 7 → 62`, `y ≈ 7 → 87`).
 */
export const OBJECTIVE_TILE_LAYOUT: StoryEffectLayoutConstants = {
  storyLeftX: 9.0,
  storyMaxW: 48.0,
  storyCenterX: 33.0,
  storyTopY: 8.6,
  storyMinBottomY: 19.5,
  storyEmptyBottomY: 15.5,
  effectLeftX: 9.2,
  effectMaxW: 49.0,
  effectGapBelowStory: 2.6,
  maxContentBottomY: 79.0,
  startStoryFont: 3.1,
  startEffectFont: 2.75,
  minFont: 1.7,
  fontStep: 0.15,
};

export const OBJECTIVE_LAYOUT_CONSTANTS = NOTE_LAYOUT;

export interface ObjectiveFrontLayout {
  storyLines: string[];
  storyRichLines: RichLine[];
  storyFontMm: number;
  storyLineHMm: number;
  storyBottomY: number;
  effectLines: string[];
  effectRichLines: RichLine[];
  effectFontMm: number;
  effectLineHMm: number;
  effectTopY: number;
  effectBottomY: number | null;
}

/**
 * Computes auto-expanding white story & gray effect box heights for Note / Objective fronts.
 * Supports rich formatting (bold/italic/underline, bullet lists, and inline game symbols).
 */
export function layoutStoryEffectFront(
  story: string,
  effect: string,
  C: StoryEffectLayoutConstants = NOTE_LAYOUT,
): ObjectiveFrontLayout {
  const hasStory = story.trim().length > 0;
  const hasEffect = effect.trim().length > 0;

  let storyFont: number = C.startStoryFont;
  let effectFont: number = C.startEffectFont;

  while (true) {
    const storyLineH = storyFont * 1.2;
    const effectLineH = effectFont * 1.22;

    const storyRichLines = hasStory
      ? wrapRichSvgText({
          text: story,
          maxWidthMm: C.storyMaxW,
          fontSizeMm: storyFont,
          fontFamily: FONT_HAND,
          baseWeight: 400,
          boldWeight: 700,
        })
      : [];
    const storyBottomY = hasStory
      ? Math.max(C.storyMinBottomY, C.storyTopY + storyRichLines.length * storyLineH + 4.4)
      : C.storyEmptyBottomY;

    const effectTopY = storyBottomY + C.effectGapBelowStory;
    const effectRichLines = hasEffect
      ? wrapRichSvgText({
          text: effect,
          maxWidthMm: C.effectMaxW,
          fontSizeMm: effectFont,
          fontFamily: FONT_EFFECT,
          baseWeight: 400,
          boldWeight: 700,
        })
      : [];
    const effectBottomY = hasEffect ? effectTopY + effectRichLines.length * effectLineH + 4.8 : null;

    const totalBottom = effectBottomY ?? storyBottomY;
    if (totalBottom <= C.maxContentBottomY || (storyFont <= C.minFont && effectFont <= C.minFont)) {
      return {
        storyLines: storyRichLines.map(richLinePlainText),
        storyRichLines,
        storyFontMm: Math.round(storyFont * 100) / 100,
        storyLineHMm: Math.round(storyLineH * 100) / 100,
        storyBottomY: Math.round(storyBottomY * 100) / 100,
        effectLines: effectRichLines.map(richLinePlainText),
        effectRichLines,
        effectFontMm: Math.round(effectFont * 100) / 100,
        effectLineHMm: Math.round(effectLineH * 100) / 100,
        effectTopY: Math.round(effectTopY * 100) / 100,
        effectBottomY: effectBottomY !== null ? Math.round(effectBottomY * 100) / 100 : null,
      };
    }

    storyFont = Math.max(C.minFont, storyFont - C.fontStep);
    effectFont = Math.max(C.minFont, effectFont - C.fontStep);
  }
}

export const layoutObjectiveFront = layoutStoryEffectFront;
