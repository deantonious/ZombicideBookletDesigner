import { describe, expect, it } from 'vitest';
import { measureTextWidthMm } from './fitText';
import { layoutObjectiveFront, OBJECTIVE_LAYOUT_CONSTANTS } from './objectiveLayout';

describe('layoutObjectiveFront', () => {
  it('keeps short story and effect compact with default font sizes', () => {
    const l = layoutObjectiveFront('A locked door.', 'Draw 1 card.');
    expect(l.storyFontMm).toBe(OBJECTIVE_LAYOUT_CONSTANTS.startStoryFont);
    expect(l.effectFontMm).toBe(OBJECTIVE_LAYOUT_CONSTANTS.startEffectFont);
    expect(l.storyBottomY).toBe(OBJECTIVE_LAYOUT_CONSTANTS.storyMinBottomY);
    expect(l.effectBottomY).not.toBeNull();
    expect(l.effectBottomY!).toBeGreaterThan(l.effectTopY);
    expect(l.effectBottomY!).toBeLessThan(OBJECTIVE_LAYOUT_CONSTANTS.maxContentBottomY);
  });

  it('expands white story box for long story and pushes gray effect box down', () => {
    const shortL = layoutObjectiveFront('Short.', 'Effect.');
    const longStory = Array(6).fill('The hallway smells of smoke and wet ash beyond the shattered glass.').join(' ');
    const longL = layoutObjectiveFront(longStory, 'Effect.');
    expect(longL.storyBottomY).toBeGreaterThan(shortL.storyBottomY);
    expect(longL.effectTopY).toBeGreaterThan(shortL.effectTopY);
    expect(longL.effectBottomY!).toBeLessThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.maxContentBottomY);
  });

  it('expands gray effect box for long effect text', () => {
    const shortL = layoutObjectiveFront('Story.', 'Short effect.');
    const longEffect = Array(5).fill('Spawn 2 Walkers in the nearest Building Zone and make 1 Noise token.').join(' ');
    const longL = layoutObjectiveFront('Story.', longEffect);
    expect(longL.effectBottomY!).toBeGreaterThan(shortL.effectBottomY!);
    expect(longL.effectBottomY!).toBeLessThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.maxContentBottomY);
  });

  it('shrinks fonts cleanly when combined story and effect exceed card height', () => {
    const hugeStory = Array(14).fill('Survivors found a battered journal tucked under the counter.').join(' ');
    const hugeEffect = Array(10).fill('Search the room immediately and reveal one objective token per survivor.').join(' ');
    const l = layoutObjectiveFront(hugeStory, hugeEffect);
    expect(l.storyFontMm).toBeLessThan(OBJECTIVE_LAYOUT_CONSTANTS.startStoryFont);
    expect(l.effectFontMm).toBeLessThan(OBJECTIVE_LAYOUT_CONSTANTS.startEffectFont);
    expect(l.storyFontMm).toBeGreaterThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.minFont);
    expect(l.effectBottomY!).toBeLessThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.maxContentBottomY);
  });

  it('hides gray effect box when effect text is empty', () => {
    const l = layoutObjectiveFront('Just narrative text here.', '');
    expect(l.effectLines).toHaveLength(0);
    expect(l.effectBottomY).toBeNull();
  });

  it('breaks long unbroken words to fit storyMaxW and effectMaxW', () => {
    const hugeWord = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const l = layoutObjectiveFront(hugeWord, hugeWord);
    expect(l.storyLines.length).toBeGreaterThan(1);
    expect(l.effectLines.length).toBeGreaterThan(1);
    for (const line of l.storyLines) {
      const w = measureTextWidthMm(line, l.storyFontMm, 'GorriSans, Overpass, Arial, sans-serif', 400, 'normal', 0);
      expect(w).toBeLessThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.storyMaxW);
    }
    for (const line of l.effectLines) {
      const w = measureTextWidthMm(line, l.effectFontMm, 'CardCondensed, Interstate, Arial, sans-serif', 500, 'normal', 0);
      expect(w).toBeLessThanOrEqual(OBJECTIVE_LAYOUT_CONSTANTS.effectMaxW);
    }
  });

  it('uses the full storyMaxW on the first two lines (no corner badge narrowing)', () => {
    const C = OBJECTIVE_LAYOUT_CONSTANTS;
    const text = 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen';
    const l = layoutObjectiveFront(text, '');
    expect(l.storyLines.length).toBeGreaterThan(1);
    // Adding the next word from line 2 onto line 1 must actually exceed storyMaxW,
    // not an artificially narrowed top-right badge width.
    const nextWord = l.storyLines[1].split(' ')[0];
    const wCombined = measureTextWidthMm(
      `${l.storyLines[0]} ${nextWord}`,
      l.storyFontMm,
      'GorriSans, Overpass, Arial, sans-serif',
      400,
      'normal',
      0,
    );
    expect(wCombined).toBeGreaterThan(C.storyMaxW);
  });
});
