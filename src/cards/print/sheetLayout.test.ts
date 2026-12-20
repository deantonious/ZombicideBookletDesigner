import { describe, expect, it } from 'vitest';
import {
  computeSheetLayout,
  cutRectForSlot,
  groupCardsBySize,
  mirrorDuplexSlot,
  PAPER_PRESETS,
  resolveDuplexOrientation,
} from './sheetLayout';
import {
  createCharacterCard,
  createItemCard,
  createObjectiveCard,
  createSpawnCard,
} from '../../data/cards/types';

describe('computeSheetLayout', () => {
  it('lays out mini cards on A4 portrait with 3mm bleed and 0 gap', () => {
    const layout = computeSheetLayout({
      paper: PAPER_PRESETS.a4,
      orientation: 'portrait',
      marginMm: 5,
      cardTrim: { widthMm: 41.3, heightMm: 63.5 },
      bleedMm: 3,
      gapMm: 0,
    });
    // usable: 200 x 287 mm; slot: 47.3 x 69.5 mm -> 4 cols x 4 rows = 16
    expect(layout.cols).toBe(4);
    expect(layout.rows).toBe(4);
    expect(layout.perPage).toBe(16);
    expect(layout.slots).toHaveLength(16);
    expect(layout.slots[0].trimRect.xMm).toBeCloseTo(layout.slots[0].bleedRect.xMm + 3, 4);
    expect(layout.slots[0].trimRect.yMm).toBeCloseTo(layout.slots[0].bleedRect.yMm + 3, 4);
  });

  it('lays out poker/objective cards on A4 portrait with 0mm bleed and 0 gap', () => {
    const layout = computeSheetLayout({
      paper: PAPER_PRESETS.a4,
      orientation: 'portrait',
      marginMm: 5,
      cardTrim: { widthMm: 63, heightMm: 88 },
      bleedMm: 0,
      gapMm: 0,
    });
    // usable: 200 x 287 mm; slot: 63 x 88 -> 3 cols x 3 rows = 9
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.perPage).toBe(9);
  });

  it('picks auto orientation maximizing cards per page', () => {
    const layout = computeSheetLayout({
      paper: PAPER_PRESETS.a4,
      orientation: 'auto',
      marginMm: 5,
      cardTrim: { widthMm: 88, heightMm: 76 },
      bleedMm: 3,
      gapMm: 0,
    });
    // Portrait: 200/94=2 x 287/82=3 => 6; Landscape: 287/94=3 x 200/82=2 => 6 (tie -> portrait)
    expect(layout.perPage).toBe(6);
    expect(layout.orientationUsed).toBe('portrait');
  });

  it('computes fold-pair slots with shared inner seam', () => {
    const layout = computeSheetLayout({
      paper: PAPER_PRESETS.letter,
      orientation: 'portrait',
      marginMm: 5,
      cardTrim: { widthMm: 88, heightMm: 76 },
      bleedMm: 3,
      gapMm: 2,
      foldPair: true,
    });
    // slotW = 2*88 + 6 = 182 mm; usable: 205.9 x 269.4 -> 1 col x 3 rows = 3 (like AOTD sheet!)
    expect(layout.cols).toBe(1);
    expect(layout.rows).toBe(3);
    expect(layout.perPage).toBe(3);
    const s = layout.slots[0];
    expect(s.backTrimRect).toBeDefined();
    expect(s.backTrimRect!.xMm).toBeCloseTo(s.trimRect.xMm + s.trimRect.widthMm, 4);
  });
});

describe('cutRectForSlot', () => {
  it('returns one combined outer rect in fold mode so no cut mark lands on the seam', () => {
    const layout = computeSheetLayout({
      paper: PAPER_PRESETS.letter,
      orientation: 'portrait',
      marginMm: 5,
      cardTrim: { widthMm: 88, heightMm: 76 },
      bleedMm: 3,
      gapMm: 2,
      foldPair: true,
    });
    const slot = layout.slots[0];
    const cut = cutRectForSlot(slot, true);
    expect(cut).toEqual({
      xMm: slot.trimRect.xMm,
      yMm: slot.trimRect.yMm,
      widthMm: 176,
      heightMm: 76,
    });
    expect(cutRectForSlot(slot, false)).toEqual(slot.trimRect);
  });
});

describe('mirrorDuplexSlot', () => {
  it('mirrors column order for long-edge flip on portrait', () => {
    expect(mirrorDuplexSlot(0, 1, 4, 3, 'duplex-long', 'portrait')).toEqual({ col: 3, row: 1 });
    expect(mirrorDuplexSlot(2, 0, 4, 3, 'duplex-long')).toEqual({ col: 1, row: 0 });
  });

  it('mirrors row order for short-edge flip on portrait', () => {
    expect(mirrorDuplexSlot(1, 0, 4, 3, 'duplex-short', 'portrait')).toEqual({ col: 1, row: 2 });
    expect(mirrorDuplexSlot(2, 2, 4, 3, 'duplex-short')).toEqual({ col: 2, row: 0 });
  });

  it('swaps mirroring axis on landscape sheets', () => {
    // Landscape long-edge flip turns the sheet around the horizontal axis -> mirror rows
    expect(mirrorDuplexSlot(1, 0, 4, 2, 'duplex-long', 'landscape')).toEqual({ col: 1, row: 1 });
    expect(mirrorDuplexSlot(0, 1, 4, 2, 'duplex-long', 'landscape')).toEqual({ col: 0, row: 0 });
    // Landscape short-edge flip turns the sheet around the vertical axis -> mirror cols
    expect(mirrorDuplexSlot(0, 1, 4, 2, 'duplex-short', 'landscape')).toEqual({ col: 3, row: 1 });
    expect(mirrorDuplexSlot(2, 0, 4, 2, 'duplex-short', 'landscape')).toEqual({ col: 1, row: 0 });
  });
});

describe('resolveDuplexOrientation', () => {
  it('keeps explicit orientation unchanged', () => {
    const groups = groupCardsBySize([createObjectiveCard(), createItemCard()]);
    expect(
      resolveDuplexOrientation(groups, {
        paper: PAPER_PRESETS.a4,
        orientation: 'portrait',
        marginMm: 5,
        bleedMm: 3,
        gapMm: 2,
        foldPair: false,
      }),
    ).toBe('portrait');
  });

  it('resolves mixed-size auto duplex jobs to the single orientation minimizing pages', () => {
    // 8 objective cards on A4 with 3mm bleed/2mm gap: portrait fits 6/sheet (2 pages), landscape fits 8/sheet (1 page)
    const objectives = Array.from({ length: 8 }, () => createObjectiveCard());
    const item = createItemCard();
    const groups = groupCardsBySize([...objectives, item]);
    expect(
      resolveDuplexOrientation(groups, {
        paper: PAPER_PRESETS.a4,
        orientation: 'auto',
        marginMm: 5,
        bleedMm: 3,
        gapMm: 2,
        foldPair: false,
      }),
    ).toBe('landscape');
  });
});

describe('groupCardsBySize', () => {
  it('groups mixed sizes, expands printQty, and merges item+spawn mini cards', () => {
    const char = createCharacterCard({ printQty: 2 });
    const item = createItemCard({ printQty: 1 });
    const spawn = createSpawnCard({ printQty: 3 });
    const obj = createObjectiveCard({ printQty: 1 });

    const groups = groupCardsBySize([obj, spawn, item, char]);
    expect(groups).toHaveLength(3);
    expect(groups[0].key).toBe('88x76');
    expect(groups[0].cards).toHaveLength(2);
    expect(groups[1].key).toBe('41.3x63.5');
    expect(groups[1].types).toEqual(['item', 'spawn']);
    expect(groups[1].cards).toHaveLength(4);
    expect(groups[2].key).toBe('63x88');
    expect(groups[2].cards).toHaveLength(1);
  });
});
