import { CARD_DIMENSIONS, type CardType, type StudioCard } from '../../data/cards/types';

export type PaperPresetId = 'a4' | 'letter' | 'a3' | 'legal' | 'custom';
export type SheetOrientation = 'auto' | 'portrait' | 'landscape';
export type CutMarkMode = 'none' | 'corners' | 'full';
export type BackLayoutMode = 'none' | 'duplex-long' | 'duplex-short' | 'fold';

export interface PaperSizeMm {
  widthMm: number;
  heightMm: number;
}

export const PAPER_PRESETS: Record<Exclude<PaperPresetId, 'custom'>, PaperSizeMm> = {
  a4: { widthMm: 210, heightMm: 297 },
  letter: { widthMm: 215.9, heightMm: 279.4 },
  a3: { widthMm: 297, heightMm: 420 },
  legal: { widthMm: 215.9, heightMm: 355.6 },
};

export interface RectMm {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface SheetSlot {
  col: number;
  row: number;
  /** Full printed rect including bleed. */
  bleedRect: RectMm;
  /** Trim rect (front trim rect for fold pairs). */
  trimRect: RectMm;
  /** When foldPair=true, the right-hand back trim rect. */
  backTrimRect?: RectMm;
}

export interface SheetLayoutInput {
  paper: PaperSizeMm;
  orientation: SheetOrientation;
  marginMm: number;
  cardTrim: { widthMm: number; heightMm: number };
  bleedMm: number;
  gapMm: number;
  /** When true, each slot pairs front (left) and back (right) sharing the center fold line. */
  foldPair?: boolean;
}

export interface SheetLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  orientationUsed: 'portrait' | 'landscape';
  cols: number;
  rows: number;
  perPage: number;
  slotWidthMm: number;
  slotHeightMm: number;
  gridRect: RectMm;
  slots: SheetSlot[];
}

function solveForOrientation(
  pageWidthMm: number,
  pageHeightMm: number,
  input: SheetLayoutInput,
): SheetLayout {
  const bleed = Math.max(0, input.bleedMm);
  const gap = Math.max(0, input.gapMm);
  const margin = Math.max(0, input.marginMm);
  const foldPair = Boolean(input.foldPair);

  const slotWidthMm = foldPair
    ? input.cardTrim.widthMm * 2 + 2 * bleed
    : input.cardTrim.widthMm + 2 * bleed;
  const slotHeightMm = input.cardTrim.heightMm + 2 * bleed;

  const usableW = Math.max(0, pageWidthMm - 2 * margin);
  const usableH = Math.max(0, pageHeightMm - 2 * margin);

  const cols = slotWidthMm > usableW ? 0 : Math.floor((usableW + gap) / (slotWidthMm + gap));
  const rows = slotHeightMm > usableH ? 0 : Math.floor((usableH + gap) / (slotHeightMm + gap));
  const perPage = cols * rows;

  const gridW = cols > 0 ? cols * slotWidthMm + (cols - 1) * gap : 0;
  const gridH = rows > 0 ? rows * slotHeightMm + (rows - 1) * gap : 0;
  const originX = (pageWidthMm - gridW) / 2;
  const originY = (pageHeightMm - gridH) / 2;

  const slots: SheetSlot[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const bx = originX + col * (slotWidthMm + gap);
      const by = originY + row * (slotHeightMm + gap);
      const bleedRect: RectMm = { xMm: bx, yMm: by, widthMm: slotWidthMm, heightMm: slotHeightMm };
      const trimRect: RectMm = {
        xMm: bx + bleed,
        yMm: by + bleed,
        widthMm: input.cardTrim.widthMm,
        heightMm: input.cardTrim.heightMm,
      };
      const slot: SheetSlot = { col, row, bleedRect, trimRect };
      if (foldPair) {
        slot.backTrimRect = {
          xMm: bx + bleed + input.cardTrim.widthMm,
          yMm: by + bleed,
          widthMm: input.cardTrim.widthMm,
          heightMm: input.cardTrim.heightMm,
        };
      }
      slots.push(slot);
    }
  }

  return {
    pageWidthMm,
    pageHeightMm,
    orientationUsed: pageWidthMm <= pageHeightMm ? 'portrait' : 'landscape',
    cols,
    rows,
    perPage,
    slotWidthMm,
    slotHeightMm,
    gridRect: { xMm: originX, yMm: originY, widthMm: gridW, heightMm: gridH },
    slots,
  };
}

/** Computes how many cards fit on a sheet and their exact mm rects (top-left origin). */
export function computeSheetLayout(input: SheetLayoutInput): SheetLayout {
  const shortSide = Math.min(input.paper.widthMm, input.paper.heightMm);
  const longSide = Math.max(input.paper.widthMm, input.paper.heightMm);

  if (input.orientation === 'portrait') {
    return solveForOrientation(shortSide, longSide, input);
  }
  if (input.orientation === 'landscape') {
    return solveForOrientation(longSide, shortSide, input);
  }

  const portrait = solveForOrientation(shortSide, longSide, input);
  const landscape = solveForOrientation(longSide, shortSide, input);
  return landscape.perPage > portrait.perPage ? landscape : portrait;
}

/** Returns the single outer trim rect to draw cut marks around for a slot.
 * In side-by-side fold mode, returns the combined front+back rect so no cut
 * mark or crop tick is placed on the center fold seam. */
export function cutRectForSlot(slot: SheetSlot, foldPair: boolean): RectMm {
  if (foldPair && slot.backTrimRect) {
    return {
      xMm: slot.trimRect.xMm,
      yMm: slot.trimRect.yMm,
      widthMm: slot.trimRect.widthMm + slot.backTrimRect.widthMm,
      heightMm: slot.trimRect.heightMm,
    };
  }
  return slot.trimRect;
}

/** Resolves a single shared orientation for mixed-size duplex jobs when set to 'auto'.
 * Picks whichever orientation minimizes total single-side pages (ties favour portrait). */
export function resolveDuplexOrientation(
  groups: CardSizeGroup[],
  opts: {
    paper: PaperSizeMm;
    orientation: SheetOrientation;
    marginMm: number;
    bleedMm: number;
    gapMm: number;
    foldPair: boolean;
  },
): SheetOrientation {
  if (opts.orientation !== 'auto' || groups.length <= 1) return opts.orientation;

  const totalPages = (orientation: 'portrait' | 'landscape'): number => {
    let sum = 0;
    for (const g of groups) {
      const layout = computeSheetLayout({
        paper: opts.paper,
        orientation,
        marginMm: opts.marginMm,
        cardTrim: { widthMm: g.trimWidthMm, heightMm: g.trimHeightMm },
        bleedMm: opts.bleedMm,
        gapMm: opts.gapMm,
        foldPair: opts.foldPair,
      });
      if (layout.perPage <= 0) return Infinity;
      sum += Math.ceil(g.cards.length / layout.perPage);
    }
    return sum;
  };

  const portraitPages = totalPages('portrait');
  const landscapePages = totalPages('landscape');
  return landscapePages < portraitPages ? 'landscape' : 'portrait';
}

/** Mirrors a slot's grid coordinate for duplex printing back pages.
 * On landscape sheets, flipping on the long edge flips rows (horizontal axis)
 * and flipping on the short edge flips columns (vertical axis). */
export function mirrorDuplexSlot(
  col: number,
  row: number,
  cols: number,
  rows: number,
  mode: 'duplex-long' | 'duplex-short',
  orientationUsed: 'portrait' | 'landscape' = 'portrait',
): { col: number; row: number } {
  const mirrorCols =
    orientationUsed === 'landscape' ? mode === 'duplex-short' : mode === 'duplex-long';
  if (mirrorCols) {
    return { col: cols - 1 - col, row };
  }
  return { col, row: rows - 1 - row };
}

export interface CardSizeGroup {
  key: string;
  trimWidthMm: number;
  trimHeightMm: number;
  types: CardType[];
  /** Expanded by each card's printQty, ordered by type. */
  cards: StudioCard[];
}

const TYPE_ORDER: Record<CardType, number> = {
  character: 0,
  item: 1,
  spawn: 2,
  objective: 3,
  note: 4,
};

/** Groups cards by trim size (expanding printQty) so mixed sizes get separate sheets. */
export function groupCardsBySize(cards: StudioCard[]): CardSizeGroup[] {
  const sorted = [...cards].sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);
  const map = new Map<string, CardSizeGroup>();

  for (const card of sorted) {
    const dim = CARD_DIMENSIONS[card.type];
    const key = `${dim.trimWidthMm}x${dim.trimHeightMm}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        trimWidthMm: dim.trimWidthMm,
        trimHeightMm: dim.trimHeightMm,
        types: [],
        cards: [],
      };
      map.set(key, group);
    }
    if (!group.types.includes(card.type)) {
      group.types.push(card.type);
    }
    const qty = Math.max(1, Math.round(card.printQty || 1));
    for (let i = 0; i < qty; i++) {
      group.cards.push(card);
    }
  }

  return Array.from(map.values());
}
